"""Conector de Outlook → Intellibacklog. Lee los correos de asignación de UNA carpeta de un buzón, extrae los datos y (con --enviar) los
manda a la función ingest-email. Solo lee Outlook: no marca como leído, no mueve ni borra mensajes y no toca reglas.

Uso (en el equipo Windows con Outlook clásico abierto):
  python conector.py                                  # diagnóstico del correo más reciente (no envía nada)
  python conector.py --base-sn1 "C:\\ruta\\Backlog.xlsx"   # diagnóstico + comparación local con Base SN1
  python conector.py --limite 3                       # diagnóstico de los 3 más recientes
  python conector.py --enviar                         # envía el correo más reciente (INGEST_URL e INGEST_TOKEN)
  python conector.py --vigilar                        # queda corriendo: al instante (aviso de Outlook) y cada 15 s lee la carpeta y envía los correos nuevos
  python conector.py --volcar 1                       # texto del cuerpo (enmascarado) para ajustar patrones.json
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # funciona igual desde la raíz del repositorio o desde esta carpeta

from vigilancia import cargar_estado, esta_pendiente, guardar_estado, marcar_msg, msg_pendiente, podar, registrar
from extractores import aviso_de_ticket, armar_mensaje, cargar_patrones, enmascarar_digitos, enmascarar_nombre, texto_del_correo, vista_previa

ZONA = "-05:00"  # hora de Bogotá: Outlook entrega la hora local del equipo
LOTE = 50
CUENTA = "mvillalobos@credicorp"   # comienzo del nombre del buzón tal como aparece en Outlook (no se asume el dominio completo)
CARPETA = "Prueba correos"


class ErrorEnvio(Exception):
    def __init__(self, codigo: int, detalle: str):
        super().__init__(f"La plataforma rechazó el envío ({codigo}): {detalle}")
        self.codigo = codigo


def enviar(mensajes: list[dict], url: str, token: str, como_excepcion: bool = False) -> list[dict]:
    resultados: list[dict] = []
    for desde in range(0, len(mensajes), LOTE):
        peticion = urllib.request.Request(
            url, data=json.dumps({"messages": mensajes[desde:desde + LOTE]}).encode("utf8"), method="POST",
            headers={"Content-Type": "application/json", "x-ingest-token": token})
        try:
            with urllib.request.urlopen(peticion, timeout=60) as respuesta:
                resultados.extend(json.loads(respuesta.read())["results"])
        except urllib.error.HTTPError as error:
            # Solo el código y el mensaje de la plataforma (que no contiene datos del correo); nunca el token.
            detalle = error.read().decode('utf8', 'replace')[:200]
            if como_excepcion:
                raise ErrorEnvio(error.code, detalle) from None
            raise SystemExit(f"La plataforma rechazó el envío ({error.code}): {detalle}")
    return resultados


def _post(url: str, token: str, cuerpo: dict) -> dict:
    peticion = urllib.request.Request(url, data=json.dumps(cuerpo).encode("utf8"), method="POST",
                                      headers={"Content-Type": "application/json", "x-ingest-token": token})
    try:
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            return json.loads(respuesta.read())
    except urllib.error.HTTPError as error:
        raise ErrorEnvio(error.code, error.read().decode("utf8", "replace")[:200]) from None


def subir_correo_original(correo, url: str, token: str) -> str:
    """Sube el .msg del correo al caso que creó o enlazó: permiso de subida de un solo uso → PUT del archivo → confirmación del servidor.
    Devuelve «subido», «omitido» u «error». Nunca muestra el contenido del correo ni el token."""
    from outlook_lector import guardar_msg
    if not correo.entry_id:
        return "omitido"
    permiso = _post(url, token, {"msg_upload": {"message_id": correo.message_id}})
    if permiso.get("status") != "ok":
        return "omitido"
    contenido = guardar_msg(correo.entry_id, correo.store_id)
    if contenido is None:
        return "omitido"
    subida = urllib.request.Request(permiso["signed_url"], data=contenido, method="PUT",
                                    headers={"Content-Type": "application/vnd.ms-outlook", "x-upsert": "true"})
    try:
        with urllib.request.urlopen(subida, timeout=120):
            pass
    except urllib.error.HTTPError:
        return "error"
    confirmacion = _post(url, token, {"msg_confirm": {"message_id": correo.message_id}})
    return "subido" if confirmacion.get("status") == "ok" else "error"


DEMO_LOCAL = Path(__file__).resolve().parents[2] / "frontend" / ".ingesta-local" / "correos.json"
# Solo lo que la ficha muestra; el cuerpo completo (body_text) no se copia a la carga local.
DEMO_META = ("mailbox", "folder", "sender", "internet_message_id", "assignment_number", "phone_extension", "business_refs", "description_review")


def guardar_demo_local(mensajes: list[dict], sn1: dict | None, ruta: Path = DEMO_LOCAL) -> list[tuple[str, str]]:
    """Carga local de demostración: agrega los mensajes al archivo que lee la plataforma en modo demostración (servidor de desarrollo).
    Mismas reglas que la ingesta real: un mensaje no se agrega dos veces, una solicitud ya cargada no se duplica y un correo cuya
    validación con Base SN1 quedó en «revision» no se carga. Devuelve (solicitud, resultado) por mensaje."""
    if not ruta.parent.parent.is_dir():
        raise RuntimeError(f"No se encontró la carpeta del frontend ({ruta.parent.parent}). La carga local solo funciona desde el repositorio.")
    ruta.parent.mkdir(exist_ok=True)
    try:
        actuales = json.loads(ruta.read_text(encoding="utf8")) if ruta.exists() else []
    except (OSError, ValueError):
        actuales = []
    resultados: list[tuple[str, str]] = []
    for m in mensajes:
        solicitud = m["request_id"] or "—"
        estado_sn1 = sn1[m["message_id"]].estado if sn1 and m["message_id"] in sn1 else None
        if not m["request_id"]:
            resultados.append((solicitud, "rechazado: el correo no trae número de solicitud"))
        elif estado_sn1 == "revision":
            resultados.append((solicitud, f"revisión: {sn1[m['message_id']].detalle}"))
        elif any(a.get("message_id") == m["message_id"] for a in actuales):
            resultados.append((solicitud, "duplicado: el mensaje ya estaba cargado"))
        elif any(a.get("request_id") == m["request_id"] for a in actuales):
            resultados.append((solicitud, "duplicado: la solicitud ya estaba cargada"))
        else:
            registro = {k: m[k] for k in ("message_id", "received_at", "subject", "request_id", "order_number", "owner_username", "recipient",
                                          "affected_user", "phone", "location", "description", "case_subject")}
            registro["metadata"] = {k: v for k, v in m["metadata"].items() if k in DEMO_META}
            registro["sn1"] = estado_sn1
            registro["loaded_at"] = datetime.now().strftime(f"%Y-%m-%dT%H:%M:%S{ZONA}")
            actuales.append(registro)
            resultados.append((solicitud, "cargado" + ("" if estado_sn1 == "coincide" else " (pendiente de validación con Base SN1)")))
    ruta.write_text(json.dumps(actuales, ensure_ascii=False, indent=2), encoding="utf8")
    return resultados


def _linea(campo: str, destino: str, valor: str) -> None:
    print(f"  {campo:<28} {valor:<58} → {destino}")


def diagnostico(origen, correos, mensajes: list[dict], sn1: dict | None) -> None:
    # La posición es el orden interno de COM, que no siempre coincide con el orden visual del panel: lo que garantiza el buzón correcto
    # es que su nombre sea el único que empieza por --cuenta.
    print(f"Buzón:    {origen.buzon}  (único que coincide; posición {origen.posicion} en el orden de Outlook, que puede no ser el del panel)")
    print(f"Carpeta:  {origen.carpeta}  ({origen.total} mensaje(s) en la carpeta; se revisan {len(mensajes)})\n")
    vistos: dict[str, int] = {}
    for indice, (correo, m) in enumerate(zip(correos, mensajes), start=1):
        meta = m["metadata"]
        print(f"=== Mensaje {indice}: recibido {correo.recibido:%Y-%m-%d %H:%M} (hora del equipo, se toma como Bogotá)")
        _linea("Asunto", "asunto original del correo", correo.asunto[:58])
        _linea("Identificador (idempotencia)", "processed_emails.message_id", (m["message_id"] or "—")[:58])
        _linea("EntryID / StoreID", "metadatos protegidos", f"{(correo.entry_id or '—')[:20]}… / {(correo.store_id or '—')[:20]}…")
        _linea("Remitente", "metadatos protegidos", correo.remitente or "—")
        _linea("Destinatario («Para»)", "assigned_recipient (no define al analista)", correo.destinatario or "—")
        _linea("Número de asignación", "metadatos (tal cual)", meta.get("assignment_number") or "—")
        _linea("Orden de servicio", "# ORDEN SERVICIO (order_number)", m["order_number"] or "—")
        _linea("IDSOLICITUD determinada", "IDSOLICITUD (request_id)", m["request_id"] or "— (sin número: el servidor lo rechaza)")
        if m["request_id"] and m["order_number"]:
            print(f"  {'':<28} regla: asunto = solicitud, cuerpo 'orden de servicio' = orden; diferencia {int(m['request_id']) - int(m['order_number']):+d} "
                  "(en Base SN1 la diferencia típica es +600 a +899)")
        _linea("Analista (saludo del cuerpo)", "owner_name → profiles.full_name", enmascarar_nombre(m["owner_name"]) + (f"  ({len(m['owner_name'].split())} palabras)" if m["owner_name"] else ""))
        _linea("Usuario", "usuario afectado", enmascarar_nombre(m["affected_user"]))
        _linea("Teléfono", "teléfono", enmascarar_digitos(m["phone"]))
        _linea("Extensión", "metadatos", enmascarar_digitos(meta.get("phone_extension")))
        _linea("Ubicación", "ubicación", m["location"] or "—")
        _linea("Descripción", "descripción original", vista_previa(m["description"], 40))
        _linea("Asunto del caso", "ASUNTO DEL CASO", vista_previa(m["case_subject"], 40))
        _linea("Referencias de negocio", "metadatos (no es ticket)", ", ".join(enmascarar_digitos(r, 3) for r in meta.get("business_refs", [])) or "—")
        _linea("Cuerpo leído de", "metadatos (body_source)", f"{meta.get('body_source')} · {len(meta.get('body_text', ''))} caracteres conservados")
        if meta.get("description_review"):
            print(f"  ⚠ Revisión: {meta['description_review']}")
        if sn1 is not None:
            r = sn1.get(m["message_id"])
            print(f"  Base SN1: {r.estado.upper()} — {r.detalle}")
            if r.fila:
                print(f"            aplicación={r.fila.application or '—'} · estado={r.fila.order_status or '—'} · vence={r.fila.due or '—'} · orden={r.fila.order_number or '—'}")
        else:
            print("  Base SN1: no consultada (usa --base-sn1 con el Excel). El servidor la valida al ingresar.")
        pendientes = [n for n, v in (("IDSOLICITUD", m["request_id"]), ("orden de servicio", m["order_number"]), ("usuario", m["affected_user"]),
                                     ("teléfono", m["phone"]), ("ubicación", m["location"]), ("descripción", m["description"]),
                                     ("analista (saludo del cuerpo)", m["owner_name"] or m["owner_username"])) if not v]
        print(f"  Campos pendientes: {', '.join(pendientes) or 'ninguno'} · Aplicación y vencimiento: vienen de Base SN1, no del correo.")
        clave = m["request_id"] or m["message_id"]
        if clave in vistos:
            print(f"  ⚠ Posible duplicado: misma solicitud que el mensaje {vistos[clave]} (el servidor no crea dos casos).")
        vistos.setdefault(clave, indice)
        print()


def armar(c, origen, patrones, dueno_fijo=None) -> dict:
    return armar_mensaje(
        message_id=c.message_id, recibido_iso=c.recibido.strftime(f"%Y-%m-%dT%H:%M:%S{ZONA}"), asunto=c.asunto, cuerpo=c.cuerpo, html=c.html,
        destinatario=c.destinatario, patrones=patrones, dueno_fijo=dueno_fijo,
        metadatos={"mailbox": origen.buzon, "folder": origen.carpeta, "entry_id": c.entry_id, "store_id": c.store_id,
                   "internet_message_id": c.internet_message_id, "sender": c.remitente, "sender_name": c.remitente_nombre})


def _hora() -> str:
    return datetime.now().strftime("%H:%M:%S")


def vigilar(args, patrones, url: str, token: str) -> int:
    """Queda corriendo: cada `--cada` segundos lee la carpeta y envía solo los correos que aún no se procesaron. Los errores de Outlook o de
    red no la detienen (se reintenta en el siguiente ciclo); un token rechazado sí, porque insistir no sirve. Ctrl+C la detiene."""
    import outlook_lector
    from outlook_lector import leer_carpeta
    outlook_lector.PERMITIR_LANZAR = False   # en segundo plano no se abre Outlook solo: se espera a que el usuario lo abra
    ruta = Path(args.estado)
    estado = cargar_estado(ruta)
    limite = args.limite if args.limite > 1 else 50
    print(f"[{_hora()}] Vigilando «{args.carpeta}» de {args.cuenta} cada {args.cada} s (ctrl+C para detener). Estado local: {ruta.name}")
    ultimo_error = None
    escucha = None
    aviso_escucha = False
    while True:
        if escucha is None:
            try:
                from outlook_lector import EscuchaCarpeta
                escucha = EscuchaCarpeta(cuenta=args.cuenta, carpeta=args.carpeta)
                print(f"[{_hora()}] Escuchando los avisos de Outlook: un correo nuevo se procesa al instante (además se revisa cada {args.cada} s).")
                aviso_escucha = False
            except Exception as error:  # noqa: BLE001 — sin eventos la vigilancia sigue por sondeo
                if not aviso_escucha:
                    print(f"[{_hora()}] Sin aviso instantáneo de Outlook ({type(error).__name__}); se revisa cada {args.cada} s.")
                    aviso_escucha = True
        try:
            ahora = time.time()
            origen, lector = leer_carpeta(cuenta=args.cuenta, carpeta=args.carpeta,
                                          desde=datetime.now() - timedelta(days=args.desde_dias), limite=limite)
            lector_lista = list(lector)
            # Avisos de Helpdesk «El ticket N ha sido asignado» (hilo original): dan el ASUNTO DEL CASO; no crean casos.
            avisos = {c.message_id: aviso_de_ticket(c.asunto, c.html, c.cuerpo) for c in lector_lista}
            nuevos = [c for c in lector_lista if not avisos[c.message_id] and esta_pendiente(estado, c.message_id, ahora)]
            if nuevos:
                mensajes = [armar(c, origen, patrones, args.dueno_fijo) for c in nuevos]
                print(f"[{_hora()}] {len(mensajes)} correo(s) nuevo(s) en la carpeta; enviando…")
                for m, r in zip(mensajes, enviar(mensajes, url, token, como_excepcion=True)):
                    registrar(estado, m["message_id"], r["status"], ahora)
                    quien = ("asignado" if r.get("assigned") else f"SIN asignar ({r.get('owner_result') or 'sin dato'})") if r["status"] == "creado" else ""
                    print(f"  solicitud {m['request_id'] or '—'}: {r['status']}{(' · ' + quien) if quien else ''}{(' · ' + r['reason']) if r.get('reason') else ''}")
                podar(estado, ahora)
                guardar_estado(ruta, estado)
            # Asunto del caso desde los avisos de ticket. Se envía después de las asignaciones del mismo ciclo (el caso ya existe);
            # si el caso aún no existe, se reintenta al minuto. La clave «asunto:» separa este estado del de la asignación.
            por_enviar = [(c, a) for c in lector_lista if (a := avisos[c.message_id]) and esta_pendiente(estado, "asunto:" + c.message_id, ahora)]
            if por_enviar:
                respuesta = _post(url, token, {"subjects": [{"request_id": a[0], "subject": a[1]} for _, a in por_enviar]})
                for (c, a), r in zip(por_enviar, respuesta.get("results", [])):
                    registrar(estado, "asunto:" + c.message_id, r.get("status", "rechazado"), ahora)
                    if r.get("status") == "actualizado":
                        print(f"[{_hora()}]   solicitud {a[0]}: asunto del caso actualizado desde el hilo de Helpdesk")
                guardar_estado(ruta, estado)
            # Correo original (.msg): se sube para los correos que ya crearon o enlazaron un caso (también los de ciclos anteriores).
            por_id = {c.message_id: c for c in lector_lista}
            pendientes_msg = [c for mid, c in por_id.items() if msg_pendiente(estado, mid)]
            for c in pendientes_msg:
                resultado = subir_correo_original(c, url, token)
                marcar_msg(estado, c.message_id, resultado)
                if resultado == "subido":
                    print(f"[{_hora()}]   correo original (.msg) guardado en el caso")
            if pendientes_msg:
                guardar_estado(ruta, estado)
            ultimo_error = None
        except ErrorEnvio as error:
            if error.codigo in (401, 403):
                print(f"[{_hora()}] {error}. Revisa INGEST_TOKEN: es el mismo valor que se guardó con «supabase secrets set INGEST_TOKEN». La vigilancia se detiene.")
                sys.exit(4)   # código 4: el arranque automático no insiste (un token malo no se arregla reintentando)
            texto = str(error)
            if texto != ultimo_error:
                print(f"[{_hora()}] {texto}. Se reintenta en el siguiente ciclo.")
            ultimo_error = texto
        except KeyboardInterrupt:
            print(f"\n[{_hora()}] Vigilancia detenida.")
            return 0
        except Exception as error:  # noqa: BLE001 — Outlook cerrado, red caída…: no se detiene; solo se avisa una vez por cada error distinto
            escucha = None   # si Outlook se reinició, la escucha anterior ya no sirve: se vuelve a crear en el siguiente ciclo
            texto = f"{type(error).__name__}: {str(error)[:200]}"
            if texto != ultimo_error:
                print(f"[{_hora()}] No se pudo completar el ciclo ({texto}). Se reintenta en el siguiente.")
            ultimo_error = texto
        try:
            if escucha is not None:
                if escucha.esperar(args.cada):
                    time.sleep(1)   # deja que Outlook termine de guardar el mensaje antes de leerlo
            else:
                time.sleep(args.cada)
        except KeyboardInterrupt:
            print(f"\n[{_hora()}] Vigilancia detenida.")
            return 0


def main() -> int:
    # Consola de Windows o salida redirigida en cp1252: un símbolo que no se pueda mostrar no debe cortar la lectura.
    for flujo in (sys.stdout, sys.stderr):
        try:
            flujo.reconfigure(errors="replace", line_buffering=True)  # el registro de --vigilar se ve al instante, también redirigido a un archivo
        except Exception:  # noqa: BLE001
            pass
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cuenta", default=CUENTA, help="comienzo del nombre del buzón en Outlook; debe identificar uno solo")
    parser.add_argument("--carpeta", default=CARPETA, help="carpeta dentro del buzón (nombre exacto; admite ruta «A/B»)")
    parser.add_argument("--limite", type=int, default=1, help="cuántos correos revisar, del más reciente al más antiguo (por defecto 1)")
    parser.add_argument("--desde-dias", type=int, default=30, help="solo correos de los últimos N días")
    parser.add_argument("--patrones", default=str(Path(__file__).with_name("patrones.json")))
    parser.add_argument("--dueno-fijo", help="usuario de la plataforma que recibe TODOS los casos, solo para pruebas (si no, el analista se identifica por el nombre del saludo del cuerpo)")
    parser.add_argument("--base-sn1", help="Excel con la hoja «Base SN1» para comparar localmente en el diagnóstico")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--volcar", type=int, metavar="N", help="muestra el texto de los N correos más recientes, con los dígitos enmascarados")
    modo.add_argument("--enviar", action="store_true", help="envía los correos revisados a la plataforma")
    modo.add_argument("--vigilar", action="store_true",
                      help="queda corriendo: lee la carpeta cada --cada segundos y envía los correos nuevos (INGEST_URL e INGEST_TOKEN)")
    modo.add_argument("--demo-local", action="store_true",
                      help="carga local de demostración: guarda los correos revisados para verlos como casos en la plataforma (modo demostración)")
    parser.add_argument("--log", help="con --vigilar: escribe lo que mostraría la ventana en este archivo (se archiva al pasar de 1 MB); para el arranque oculto")
    parser.add_argument("--cada", type=int, default=15, help="con --vigilar: cada cuántos segundos revisar la carpeta como respaldo del aviso instantáneo de Outlook (por defecto 15, mínimo 10)")
    parser.add_argument("--estado", default=str(Path(__file__).with_name("estado-vigilancia.json")),
                        help="con --vigilar: archivo local con los ids de los mensajes ya procesados")
    args = parser.parse_args()
    if args.log:
        ruta_log = Path(args.log)
        if ruta_log.exists() and ruta_log.stat().st_size > 1_000_000:
            os.replace(ruta_log, ruta_log.with_name(ruta_log.stem + ".anterior" + ruta_log.suffix))
        sys.stdout = sys.stderr = open(ruta_log, "a", encoding="utf8", buffering=1)
    if args.cada < 10:
        raise SystemExit("--cada debe ser 10 segundos o más.")
    if args.limite < 1:
        raise SystemExit("--limite debe ser 1 o más.")

    from outlook_lector import leer_carpeta
    patrones = cargar_patrones(Path(args.patrones))
    if args.vigilar:
        url, token = os.environ.get("INGEST_URL"), os.environ.get("INGEST_TOKEN")
        if not url or not token:
            raise SystemExit("Define INGEST_URL (…/functions/v1/ingest-email) e INGEST_TOKEN antes de usar --vigilar.")
        return vigilar(args, patrones, url, token)
    limite = args.volcar or args.limite
    origen, lector = leer_carpeta(cuenta=args.cuenta, carpeta=args.carpeta, desde=datetime.now() - timedelta(days=args.desde_dias), limite=limite)
    correos = list(lector)

    if args.volcar:
        print(f"Buzón: {origen.buzon} · Carpeta: {origen.carpeta}")
        for correo in correos:
            texto, fuente = texto_del_correo(correo.html, correo.cuerpo, patrones)
            print(f"\n=== {correo.recibido:%Y-%m-%d %H:%M} · Asunto: {correo.asunto} · cuerpo desde {fuente}\n{enmascarar_digitos(texto[:2500], 0)}")
        return 0

    mensajes = [armar(c, origen, patrones, args.dueno_fijo) for c in correos]
    if not mensajes:
        print(f"Buzón: {origen.buzon} · Carpeta: {origen.carpeta}: no hay correos de los últimos {args.desde_dias} días.")
        return 0

    sn1 = None
    if args.base_sn1:
        from base_sn1 import cargar_excel, comparar
        filas = cargar_excel(Path(args.base_sn1), {v for m in mensajes for v in (m["request_id"], m["order_number"]) if v})
        sn1 = {m["message_id"]: comparar(filas, m["request_id"], m["order_number"]) for m in mensajes}
    diagnostico(origen, correos, mensajes, sn1)

    if args.demo_local:
        print(f"Carga local de demostración en {DEMO_LOCAL}  (no se envía nada a Supabase)")
        for solicitud, resultado in guardar_demo_local(mensajes, sn1):
            print(f"  solicitud {solicitud}: {resultado}")
        print("Abre la plataforma (servidor de desarrollo) y recarga la página: el caso aparece en «Mis casos asignados».")
        return 0
    if not args.enviar:
        print("Diagnóstico: no se envió nada ni se modificó ningún correo. Usa --enviar cuando los datos sean correctos.")
        return 0
    url, token = os.environ.get("INGEST_URL"), os.environ.get("INGEST_TOKEN")
    if not url or not token:
        raise SystemExit("Define INGEST_URL (…/functions/v1/ingest-email) e INGEST_TOKEN antes de usar --enviar.")
    for m, r in zip(mensajes, enviar(mensajes, url, token)):
        print(f"  solicitud {m['request_id'] or '—'}: {r['status']}{(' · Base SN1: ' + r['sn1']) if r.get('sn1') else ''}{(' · ' + r['reason']) if r.get('reason') else ''}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except RuntimeError as error:  # Outlook ausente, buzón, carpeta o Excel no encontrados: mensaje claro, sin traza
        print(f"No se pudo completar el diagnóstico: {error}", file=sys.stderr)
        sys.exit(2)
    except OSError as error:      # archivo bloqueado o sin permiso (p. ej. el Excel abierto o no descargado de OneDrive)
        print(f"No se pudo leer un archivo: {error.strerror or error} ({getattr(error, 'filename', '') or ''})", file=sys.stderr)
        sys.exit(2)
    except Exception as error:    # noqa: BLE001 — error de COM u otro inesperado: tipo y mensaje, sin traza ni datos del correo
        print(f"Error inesperado ({type(error).__name__}): {str(error)[:300]}", file=sys.stderr)
        sys.exit(3)
