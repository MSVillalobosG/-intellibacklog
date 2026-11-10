"""Extracción de datos de un correo de asignación de Helpeople. Funciones puras (sin Outlook), con pruebas en test_extractores.py."""
from __future__ import annotations

import json
import re
from pathlib import Path

CAMPOS = ("request_id", "order_number", "owner_name", "affected_user", "phone", "location", "description")
DESCRIPCION_MAX = 3000
ASUNTO_CASO_MAX = 200
SALUDO = re.compile(r"^(estimad[oa]s?\b|cordial saludo|buen[oa]s\b|hola\b|saludos)", re.IGNORECASE)


def cargar_patrones(ruta: Path) -> dict[str, list[re.Pattern[str]]]:
    datos = json.loads(ruta.read_text(encoding="utf8"))
    return {campo: [re.compile(p) for p in datos.get(campo, [])] for campo in CAMPOS}


def _limpiar(valor: str, conservar_saltos: bool = False) -> str:
    texto = valor.replace(" ", " ").replace("\r", "")
    if conservar_saltos:
        return re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", texto)).strip()
    return re.sub(r"\s+", " ", texto).strip(" \t:-")


def extraer_campo(patrones: list[re.Pattern[str]], asunto: str, cuerpo: str, conservar_saltos: bool = False) -> str | None:
    for texto in (asunto or "", cuerpo or ""):
        for patron in patrones:
            encontrado = patron.search(texto)
            if encontrado and encontrado.groups():
                valor = _limpiar(encontrado.group(1), conservar_saltos)
                if valor:
                    return valor
    return None


def usuario_de_correo(direccion: str | None) -> str | None:
    """Usuario de la plataforma a partir de un correo: la parte anterior a la @, en minúsculas."""
    if not direccion or "@" not in direccion:
        return None
    usuario = direccion.split("@", 1)[0].strip().lower()
    return usuario if re.fullmatch(r"[a-z0-9._-]{3,40}", usuario) else None


def asunto_del_caso(descripcion: str | None) -> str | None:
    """ASUNTO DEL CASO: la descripción sin las líneas de saludo, recortada. El analista puede editarlo después."""
    if not descripcion:
        return None
    lineas = [linea.strip() for linea in descripcion.splitlines() if linea.strip() and not SALUDO.match(linea.strip())]
    texto = " ".join(lineas)
    if not texto:
        return None
    return texto if len(texto) <= ASUNTO_CASO_MAX else texto[: ASUNTO_CASO_MAX - 3].rstrip() + "..."


def armar_mensaje(*, message_id: str, recibido_iso: str | None, asunto: str, cuerpo: str, destinatario: str | None,
                  patrones: dict[str, list[re.Pattern[str]]], dueno_fijo: str | None = None) -> dict:
    """Mensaje en el formato de la función ingest-email. Lo que no se encuentra queda en None (nunca se inventa)."""
    campo = lambda nombre, saltos=False: extraer_campo(patrones[nombre], asunto, cuerpo, saltos)  # noqa: E731
    descripcion = campo("description", True)
    if descripcion and len(descripcion) > DESCRIPCION_MAX:
        descripcion = descripcion[: DESCRIPCION_MAX - 3] + "..."
    return {
        "message_id": message_id,
        "received_at": recibido_iso,
        "subject": asunto,
        "request_id": campo("request_id"),
        "order_number": campo("order_number"),
        "owner_username": dueno_fijo or usuario_de_correo(destinatario),
        "owner_name": campo("owner_name"),
        "recipient": destinatario,
        "affected_user": campo("affected_user"),
        "phone": campo("phone"),
        "location": campo("location"),
        "description": descripcion,
        "case_subject": asunto_del_caso(descripcion),
    }
