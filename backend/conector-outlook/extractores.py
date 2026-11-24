"""Extracción de datos de un correo de asignación de Helpeople. Funciones puras (sin Outlook), con pruebas en test_extractores.py.

Identificadores (validados contra el Excel «Backlog Soporte Aplicaciones», hoja Base SN1):
- El número del ASUNTO («Asignación de Servicio No. N») es la solicitud → IDSOLICITUD. También se guarda tal cual como número de asignación.
- El número del CUERPO rotulado «orden de servicio No. M» es la orden → # ORDEN SERVICIO (order_number).
En Base SN1, IDSOLICITUD − # ORDEN SERVICIO cae entre +600 y +899 en 7.252 de 8.749 filas; 515752 − 514911 = +841. La confirmación
definitiva la hace el servidor al ingresar: busca la solicitud en la copia de Base SN1 y deja el correo en «revisión» si se contradicen.
"""
from __future__ import annotations

import html as html_lib
import json
import re
from pathlib import Path

CAMPOS = ("request_id", "order_number", "owner_name", "affected_user", "phone", "phone_extension", "location", "description",
          "description_end", "business_refs")
DESCRIPCION_MAX = 4000
ASUNTO_CASO_MAX = 200
SALUDO = re.compile(r"^(estimad[oa]s?\b|cordial(es)? saludos?\b|buen[oa]?s? (d[ií]as?|tardes|noches)\b|hola\b|saludos\b)[^\n]*$", re.IGNORECASE)
FIRMA = re.compile(r"^(--|atentamente\b|cordialmente\b|saludos cordiales\b|muchas gracias\b|gracias\b|quedo atent[oa]\b)", re.IGNORECASE)


def cargar_patrones(ruta: Path) -> dict[str, list[re.Pattern[str]]]:
    datos = json.loads(ruta.read_text(encoding="utf8"))
    return {campo: [re.compile(p) for p in datos.get(campo, [])] for campo in CAMPOS}


def html_a_texto(contenido: str) -> str:
    """Texto legible de un HTMLBody: saltos donde el HTML los pone (br, p, div, tr…), celdas en la misma línea y entidades decodificadas."""
    t = re.sub(r"(?is)<(script|style|head)\b.*?</\1\s*>", " ", contenido or "")
    t = re.sub(r"(?s)<!--.*?-->", " ", t)
    t = re.sub(r"(?i)<br\s*/?>", "\n", t)
    t = re.sub(r"(?i)</(p|div|tr|li|table|h[1-6])\s*>", "\n", t)
    t = re.sub(r"(?i)</t[dh]\s*>", " ", t)
    t = re.sub(r"(?s)<[^>]+>", "", t)
    t = html_lib.unescape(t).replace("\xa0", " ").replace("\r", "")
    lineas = [re.sub(r"[ \t\f\v]+", " ", linea).strip() for linea in t.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lineas)).strip()


def texto_del_correo(html_body: str | None, body: str | None, patrones: dict[str, list[re.Pattern[str]]]) -> tuple[str, str]:
    """HTMLBody convertido a texto si trae el formato esperado; si no, el Body de Outlook. Devuelve (texto, «html» | «body»)."""
    if html_body and html_body.strip():
        texto = html_a_texto(html_body)
        if any(p.search(texto) for p in patrones["order_number"] + patrones["description"]):
            return texto, "html"
    return (body or "").replace("\r", ""), "body"


# Encabezado que Outlook agrega al reenviar («RV:» / «FW:»): De / Enviado(s) / Para / [CC] / Asunto, en español o inglés.
ENCABEZADO_REENVIO = re.compile(
    r"(?im)^[ \t]*(?:De|From)[ \t]*:[^\n]*\n(?:[ \t]*(?:Enviados?|Fecha|Sent|Date|Para|To|CC|Cc)[ \t]*:[^\n]*\n)+[ \t]*(?:Asunto|Subject)[ \t]*:[^\n]*\n?")
SEPARADOR = re.compile(r"(?m)^[ \t]*[_\-=]{5,}[ \t]*$\n?")


def quitar_reenvio(texto: str) -> str:
    """Correo reenviado (una o varias veces): se lee solo el correo original de Helpeople, lo que viene después del ÚLTIMO
    encabezado De/Enviados/Para/Asunto. Así un comentario de quien reenvía no se toma por datos de la solicitud. También se quitan las
    líneas separadoras (_____) y los espacios en blanco del inicio. Un correo que no es reenviado se devuelve igual."""
    ultimo = None
    for encontrado in ENCABEZADO_REENVIO.finditer(texto or ""):
        ultimo = encontrado
    original = texto[ultimo.end():] if ultimo else (texto or "")
    return SEPARADOR.sub("", original).strip()


AVISO_TICKET = re.compile(r"(?i)\bel\s+ticket\s*(?:No\.?\s*)?(\d{5,})\s+ha\s+sido\s+asignado")
LINEA_ASUNTO = re.compile(r"(?im)^[ \t]*(?:Asunto|Subject)[ \t]*:[ \t]*([^\n]*)$")
ASUNTO_MAX = 300


def aviso_de_ticket(asunto: str, html: str | None, cuerpo: str | None) -> tuple[str, str] | None:
    """Correo de Helpdesk «El ticket N ha sido asignado a …» (responde al hilo original de la solicitud). Devuelve (N, asunto del hilo)
    o None si el correo no es ese aviso. El asunto es el del mensaje de Helpdesk tal como lo recibió el analista: si llegó reenviado,
    el «Asunto:» del encabezado más cercano antes del aviso (el reenvío agrega «RV:» y no forma parte del asunto del caso); si no, el
    asunto del correo. Un correo de «Asignación de Servicio No.» nunca es un aviso de ticket."""
    if re.search(r"(?i)Asignaci[oó]n de Servicio\s*No", asunto or ""):
        return None
    texto = html_a_texto(html) if html and html.strip() else (cuerpo or "").replace("\r", "")
    aviso = AVISO_TICKET.search(texto)
    if not aviso:
        return None
    previos = [e for e in ENCABEZADO_REENVIO.finditer(texto) if e.end() <= aviso.start()]
    asunto_hilo = None
    if previos:
        linea = LINEA_ASUNTO.search(previos[-1].group(0))
        asunto_hilo = linea.group(1).strip() if linea else None
    asunto_hilo = re.sub(r"\s+", " ", asunto_hilo or asunto or "").strip()
    if not asunto_hilo:
        return None
    return aviso.group(1), asunto_hilo[:ASUNTO_MAX]


def _limpiar(valor: str, conservar_saltos: bool = False) -> str:
    texto = valor.replace("\xa0", " ").replace("\r", "")
    if conservar_saltos:
        return re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", texto)).strip()
    return re.sub(r"\s+", " ", texto).strip(" \t:-")


_BORDE_NOMBRE = " \t\u00a0,.;:!¡?¿*_-–—\"'«»[]"


def limpiar_nombre(valor: str | None) -> str | None:
    """Nombre completo del saludo: espacios colapsados y sin signos de puntuación EXTERNOS (los internos, como en «M. Ángel», se conservan)."""
    if not valor:
        return None
    return re.sub(r"\s+", " ", valor).strip(_BORDE_NOMBRE) or None


def extraer_nombre_del_saludo(patrones: list[re.Pattern[str]], texto: str) -> str | None:
    """Nombre del analista tal como aparece en el saludo del CUERPO («Estimado(a), Nombre Apellido»). Solo se busca antes de
    «Descripción de la solicitud:» para que nada de la descripción (que puede traer otros saludos) se tome por el nombre; nunca se mira
    el asunto, el remitente ni el destinatario."""
    encabezado = re.split(r"(?i)Descripci[oó]n de la solicitud\s*:", texto or "", maxsplit=1)[0]
    return limpiar_nombre(extraer_campo(patrones, "", encabezado))


def extraer_campo(patrones: list[re.Pattern[str]], asunto: str, cuerpo: str, conservar_saltos: bool = False) -> str | None:
    for texto in (asunto or "", cuerpo or ""):
        for patron in patrones:
            encontrado = patron.search(texto)
            if encontrado and encontrado.groups():
                valor = _limpiar(encontrado.group(1), conservar_saltos)
                if valor:
                    return valor
    return None


def extraer_todos(patrones: list[re.Pattern[str]], texto: str) -> list[str]:
    """Todas las coincidencias (sin repetir, en orden) de los patrones: referencias de negocio citadas en el cuerpo."""
    vistos: list[str] = []
    for patron in patrones:
        for encontrado in patron.finditer(texto or ""):
            valor = _limpiar(encontrado.group(1) if encontrado.groups() else encontrado.group(0))
            if valor and valor not in vistos:
                vistos.append(valor)
    return vistos


def asunto_del_caso(descripcion: str | None) -> str | None:
    """ASUNTO DEL CASO: el primer párrafo útil de la descripción, sin saludos ni firma, recortado. Es distinto del asunto del correo
    («Asignación de Servicio No. N»), que se conserva aparte. Solo el primer párrafo: los detalles (cliente, valores) quedan en la
    descripción completa y no en una columna visible en todas las bandejas."""
    if not descripcion:
        return None
    parrafo: list[str] = []
    for linea in (l.strip() for l in descripcion.splitlines()):
        if FIRMA.match(linea):
            break
        if not linea:
            if parrafo:
                break
            continue
        if not parrafo and SALUDO.match(linea):
            continue
        parrafo.append(linea)
    texto = " ".join(parrafo)
    if not texto:
        return None
    return texto if len(texto) <= ASUNTO_CASO_MAX else texto[: ASUNTO_CASO_MAX - 3].rstrip() + "..."


def _telefono(valor: str | None) -> str | None:
    """«Teléfono: - EXT» o «Teléfono: 0 - EXT 0» (campo vacío en Helpeople): sin ningún dígito distinto de 0 no hay teléfono."""
    return valor if valor and any(c.isdigit() and c != "0" for c in valor) else None


def armar_mensaje(*, message_id: str, recibido_iso: str | None, asunto: str, cuerpo: str, destinatario: str | None,
                  patrones: dict[str, list[re.Pattern[str]]], dueno_fijo: str | None = None, html: str | None = None,
                  metadatos: dict | None = None) -> dict:
    """Mensaje en el formato de la función ingest-email. Lo que no se encuentra queda en None (nunca se inventa).

    `metadatos` (buzón, carpeta, EntryID, StoreID, remitente…) viajan en «metadata» y el servidor los guarda protegidos, junto con el
    cuerpo completo normalizado: la descripción del caso puede recortarse, el cuerpo original no se pierde."""
    texto_completo, fuente = texto_del_correo(html, cuerpo, patrones)
    texto = quitar_reenvio(texto_completo)
    campo = lambda nombre, saltos=False: extraer_campo(patrones[nombre], asunto, texto, saltos)  # noqa: E731
    descripcion = campo("description", True)
    revision = None
    if descripcion is not None and not any(p.search(texto) for p in patrones["description_end"]):
        # Sin el pie conocido de Helpeople no se sabe dónde termina la descripción (podría incluir una firma): se marca para revisión.
        revision = "No se encontró el final conocido de la descripción; puede incluir la firma. Revisar el cuerpo completo."
    if descripcion and len(descripcion) > DESCRIPCION_MAX:
        descripcion = descripcion[: DESCRIPCION_MAX - 3] + "..."
    solicitud = campo("request_id")
    meta = dict(metadatos or {})
    meta.update({
        "assignment_number": solicitud,             # el número del asunto, tal cual
        "phone_extension": campo("phone_extension"),
        "business_refs": extraer_todos(patrones["business_refs"], texto),
        "body_source": fuente,
        "body_text": texto_completo,                # cuerpo completo tal como llegó (incluido el encabezado del reenvío)
        "description_review": revision,
    })
    return {
        "message_id": message_id,
        "received_at": recibido_iso,
        "subject": asunto,
        "request_id": solicitud,
        "order_number": campo("order_number"),
        "owner_username": dueno_fijo,   # el destinatario NO identifica al analista; solo un usuario fijado a propósito (--dueno-fijo)
        "owner_name": extraer_nombre_del_saludo(patrones["owner_name"], texto),
        "recipient": destinatario,
        "affected_user": campo("affected_user"),
        "phone": _telefono(campo("phone")),
        "location": campo("location"),
        "description": descripcion,
        # «subject» es el asunto original del correo (queda en email_subject); «case_subject» es el ASUNTO DEL CASO, tomado del contenido.
        "case_subject": asunto_del_caso(descripcion),
        "metadata": {k: v for k, v in meta.items() if v not in (None, "", [])},
    }


# ----------------------------------------------------------------------------------------------- enmascarado para el diagnóstico
def enmascarar_digitos(valor: str | None, visibles: int = 2) -> str:
    """«1111 - EXT 1111» → «•••• - EXT ••11»: deja ver solo los últimos dígitos."""
    if not valor:
        return "—"
    total = sum(c.isdigit() for c in valor)
    vistos = 0
    salida = []
    for c in valor:
        if c.isdigit():
            vistos += 1
            salida.append(c if vistos > total - visibles else "•")
        else:
            salida.append(c)
    return "".join(salida)


def enmascarar_nombre(valor: str | None) -> str:
    """«Ana María Pérez Gómez» → «Ana M. P. G.»."""
    if not valor:
        return "—"
    partes = valor.split()
    return " ".join([partes[0]] + [p[0] + "." for p in partes[1:]])


def vista_previa(valor: str | None, largo: int = 90) -> str:
    """Comienzo del texto en una línea, con los dígitos enmascarados, y su longitud total."""
    if not valor:
        return "—"
    plano = re.sub(r"\s+", " ", valor).strip()
    corto = plano if len(plano) <= largo else plano[: largo - 1] + "…"
    return f"{re.sub(r'[0-9]', '•', corto)}  ({len(valor)} caracteres)"
