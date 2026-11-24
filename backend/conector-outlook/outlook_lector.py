"""Lectura de una carpeta de Outlook de escritorio por COM (solo Windows + pywin32), con la misma técnica del conector de BACKLOG NAC:
reintentos ante RPC_E_CALL_REJECTED y recorrido del más reciente al más antiguo.

Solo LEE: no marca como leído, no mueve, no borra, no guarda cambios en los mensajes ni toca reglas (nunca se llama a Save, Move,
Delete ni se asigna UnRead). El buzón se identifica por el comienzo de su nombre en el panel de carpetas y debe ser único; la carpeta
debe existir con ese nombre exacto dentro de ese buzón (no se busca en otros buzones ni en la Bandeja de entrada)."""
from __future__ import annotations

import subprocess
import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable

try:
    import pythoncom  # type: ignore
    import pywintypes  # type: ignore
    import win32com.client  # type: ignore
except Exception:  # pragma: no cover - en Linux/macOS no existe
    pythoncom = None
    pywintypes = None
    win32com = None

RPC_E_CALL_REJECTED = -2147418111
OL_MAIL_ITEM = 43
PR_INTERNET_MESSAGE_ID = "http://schemas.microsoft.com/mapi/proptag/0x1035001F"
PR_SMTP_ADDRESS = "http://schemas.microsoft.com/mapi/proptag/0x39FE001E"


def _rechazada(error: Exception) -> bool:
    return bool(pywintypes and isinstance(error, pywintypes.com_error) and error.args and error.args[0] == RPC_E_CALL_REJECTED)


def reintentar(funcion, intentos: int = 30, espera: float = 0.2):
    ultimo = None
    for _ in range(intentos):
        try:
            return funcion()
        except Exception as error:  # noqa: BLE001
            ultimo = error
            if _rechazada(error):
                time.sleep(espera)
                continue
            raise
    raise ultimo  # type: ignore[misc]


@dataclass(frozen=True)
class CorreoLeido:
    message_id: str          # Internet Message ID si existe (estable aunque el correo se mueva); si no, EntryID
    recibido: datetime
    asunto: str
    cuerpo: str              # Body (texto) de Outlook
    destinatario: str | None
    html: str = ""           # HTMLBody
    entry_id: str | None = None
    store_id: str | None = None
    internet_message_id: str | None = None
    remitente: str | None = None
    remitente_nombre: str | None = None


@dataclass(frozen=True)
class Origen:
    buzon: str               # nombre del buzón tal como aparece en Outlook
    posicion: int            # posición en el panel de carpetas (1 = el primero)
    carpeta: str             # ruta completa de la carpeta (FolderPath)
    total: int               # mensajes en la carpeta


def _sin_zona(valor):
    try:
        return valor.replace(tzinfo=None) if getattr(valor, "tzinfo", None) is not None else valor
    except Exception:  # noqa: BLE001
        return valor


def _buzones(namespace) -> list[str]:
    nombres = []
    for almacen in reintentar(lambda: namespace.Folders):
        try:
            nombres.append(str(almacen.Name))
        except Exception:  # noqa: BLE001
            nombres.append("?")
    return nombres


def _buscar_cuenta(namespace, cuenta: str):
    """Buzón cuyo nombre empieza por `cuenta` (sin distinguir mayúsculas). Debe haber exactamente uno: si hay cero o varios se detiene
    y lista los buzones, para no leer nunca el buzón equivocado. Devuelve (buzón, posición en el panel, nombre)."""
    buscada = cuenta.strip().lower()
    candidatos = []
    for posicion, almacen in enumerate(reintentar(lambda: namespace.Folders), start=1):
        try:
            nombre = str(almacen.Name).strip()
        except Exception:  # noqa: BLE001
            continue
        if nombre.lower().startswith(buscada):
            candidatos.append((almacen, posicion, nombre))
    if len(candidatos) != 1:
        motivo = "No se encontró ningún buzón" if not candidatos else f"Hay {len(candidatos)} buzones"
        raise RuntimeError(f"{motivo} que empiece por «{cuenta}». Buzones en Outlook (en orden): {', '.join(_buzones(namespace)) or 'ninguno'}. "
                           "Usa --cuenta con un comienzo que identifique uno solo.")
    return candidatos[0]


def _buscar_carpeta(cuenta, ruta: str):
    """Carpeta por nombre o ruta «A/B» dentro de la cuenta, sin distinguir mayúsculas."""
    actual = cuenta
    for parte in [p.strip() for p in ruta.split("/") if p.strip()]:
        siguiente = None
        for carpeta in reintentar(lambda: actual.Folders):
            try:
                if str(carpeta.Name).strip().lower() == parte.lower():
                    siguiente = carpeta
                    break
            except Exception:  # noqa: BLE001
                continue
        if siguiente is None:
            nombres = []
            for carpeta in reintentar(lambda: actual.Folders):
                try:
                    nombres.append(str(carpeta.Name))
                except Exception:  # noqa: BLE001
                    pass
            raise RuntimeError(f"No se encontró la carpeta «{parte}». Carpetas disponibles: {', '.join(nombres)}.")
        actual = siguiente
    return actual


def _primer_destinatario(correo) -> str | None:
    try:
        for destinatario in correo.Recipients:
            if destinatario.Type != 1:  # 1 = Para
                continue
            try:
                return str(destinatario.AddressEntry.GetExchangeUser().PrimarySmtpAddress)
            except Exception:  # noqa: BLE001
                try:
                    return str(destinatario.PropertyAccessor.GetProperty(PR_SMTP_ADDRESS))
                except Exception:  # noqa: BLE001
                    direccion = str(getattr(destinatario, "Address", "") or "")
                    return direccion if "@" in direccion else None
    except Exception:  # noqa: BLE001
        pass
    return None


def _texto(correo, propiedad: str) -> str | None:
    try:
        valor = getattr(correo, propiedad, None)
        return str(valor).strip() if valor else None
    except Exception:  # noqa: BLE001
        return None


def _internet_id(correo) -> str | None:
    try:
        valor = correo.PropertyAccessor.GetProperty(PR_INTERNET_MESSAGE_ID)
        return str(valor).strip() if valor else None
    except Exception:  # noqa: BLE001
        return None


def _remitente(correo) -> str | None:
    try:
        if str(getattr(correo, "SenderEmailType", "")) == "EX":
            return str(correo.Sender.GetExchangeUser().PrimarySmtpAddress)
    except Exception:  # noqa: BLE001
        pass
    return _texto(correo, "SenderEmailAddress")


# Códigos COM habituales al conectar con Outlook y qué hacer (HRESULT con signo, como los entrega pywin32).
ERRORES_COM = {
    -2146959355: "Outlook no aceptó la conexión (0x80080005). Casi siempre es porque CMD y Outlook tienen distinto nivel de permisos: "
                 "si abriste CMD «como administrador», ciérralo y abre CMD normal (o al revés). También ocurre con el «nuevo Outlook» "
                 "(no tiene COM: usa Outlook clásico) o si Outlook se está iniciando o tiene una ventana de diálogo abierta.",
    -2147221021: "Outlook no está abierto en esta sesión con el mismo nivel de permisos (0x800401E3). Abre Outlook clásico y vuelve a intentar.",
    -2147221005: "Outlook clásico no está instalado o no está registrado en este equipo (0x800401F3). El «nuevo Outlook» no sirve: usa el clásico.",
    -2147024891: "Acceso denegado al conectar con Outlook (0x80070005). Usa CMD y Outlook con el mismo usuario y nivel de permisos.",
}


def _codigo_com(error: Exception) -> int | None:
    if pywintypes and isinstance(error, pywintypes.com_error) and error.args:
        return error.args[0]
    return None


def outlook_en_ejecucion() -> bool:
    """True si el proceso de Outlook de escritorio (OUTLOOK.EXE) está corriendo en este equipo."""
    try:
        salida = subprocess.run(["tasklist", "/FI", "IMAGENAME eq OUTLOOK.EXE", "/NH"], capture_output=True, text=True, timeout=10,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    except (OSError, subprocess.SubprocessError):
        return False
    return "outlook.exe" in salida.lower()


PERMITIR_LANZAR = True   # la vigilancia en segundo plano lo pone en False: nunca abre Outlook por su cuenta, espera a que el usuario lo abra


def _outlook():
    """Se une al Outlook ya abierto; si no lo encuentra, lo pide a COM. Los fallos conocidos se explican en lugar de mostrar el código."""
    try:
        return win32com.client.GetActiveObject("Outlook.Application")
    except Exception:  # noqa: BLE001 — no está abierto o no es visible con este nivel: se intenta con Dispatch
        # En vigilancia no se abre Outlook por su cuenta. Pero si el proceso OUTLOOK.EXE ya corre, Dispatch se une a ESE Outlook
        # (Outlook admite una sola instancia), así que es seguro: cubre el caso en que la búsqueda rápida falla con Outlook abierto.
        if not PERMITIR_LANZAR and not outlook_en_ejecucion():
            raise RuntimeError("Outlook no está abierto: la vigilancia espera a que lo abras.") from None
    try:
        return win32com.client.Dispatch("Outlook.Application")
    except Exception as error:  # noqa: BLE001
        codigo = _codigo_com(error)
        if codigo in ERRORES_COM:
            raise RuntimeError(ERRORES_COM[codigo]) from None
        raise


def abrir_carpeta(*, cuenta: str, carpeta: str):
    """(carpeta COM, Origen) del buzón y la carpeta indicados. No lee mensajes."""
    if win32com is None:
        raise RuntimeError("pywin32 no está disponible: este conector solo funciona en Windows con Outlook de escritorio (pip install pywin32).")
    namespace = reintentar(lambda: _outlook().GetNamespace("MAPI"))
    buzon, posicion, nombre = _buscar_cuenta(namespace, cuenta)
    origen = _buscar_carpeta(buzon, carpeta)
    ruta = _texto(origen, "FolderPath") or f"\\{nombre}\\{carpeta}"
    total = reintentar(lambda: origen.Items.Count)
    return origen, Origen(nombre, posicion, ruta, int(total))


OL_MSG_UNICODE = 9          # formato .msg con texto Unicode (acentos, emojis) para MailItem.SaveAs
MSG_MAX_BYTES = 25 * 1024 * 1024


def guardar_msg(entry_id: str, store_id: str | None) -> bytes | None:
    """Bytes del correo como archivo .msg (con el hilo, las imágenes y los adjuntos, tal como está en Outlook). Usa un archivo temporal
    que se borra al terminar. None si el correo ya no está o pesa más de 25 MB (no se sube). No modifica el correo."""
    import os
    import tempfile
    if win32com is None:
        raise RuntimeError("pywin32 no está disponible.")
    namespace = reintentar(lambda: _outlook().GetNamespace("MAPI"))
    try:
        correo = namespace.GetItemFromID(entry_id, store_id) if store_id else namespace.GetItemFromID(entry_id)
    except Exception:  # noqa: BLE001 — el correo se movió o se borró
        return None
    descriptor, ruta = tempfile.mkstemp(suffix=".msg", prefix="intellibacklog-")
    os.close(descriptor)
    try:
        os.remove(ruta)              # SaveAs no sobrescribe un archivo existente en algunas versiones de Outlook
        correo.SaveAs(ruta, OL_MSG_UNICODE)
        if os.path.getsize(ruta) > MSG_MAX_BYTES:
            return None
        with open(ruta, "rb") as archivo:
            return archivo.read()
    finally:
        try:
            os.remove(ruta)
        except OSError:
            pass


def leer_carpeta(*, cuenta: str, carpeta: str, desde: datetime | None = None, limite: int | None = 1) -> tuple[Origen, Iterable[CorreoLeido]]:
    """Origen y los mensajes de la carpeta, del más reciente al más antiguo, hasta `limite` (por defecto 1: nunca toda la carpeta sin
    pedirlo) y sin pasar de `desde`."""
    origen_com, origen = abrir_carpeta(cuenta=cuenta, carpeta=carpeta)
    desde = (desde or datetime.now() - timedelta(days=7)).replace(tzinfo=None)

    def generar():
        items = reintentar(lambda: origen_com.Items)
        try:
            items.Sort("[ReceivedTime]", True)  # ordena la colección en memoria; no cambia los mensajes
        except Exception:  # noqa: BLE001
            pass
        leidos = 0
        for correo in items:
            if limite is not None and leidos >= limite:
                break
            try:
                if correo.Class != OL_MAIL_ITEM:
                    continue
                recibido = _sin_zona(getattr(correo, "ReceivedTime", None))
                if recibido is None:
                    continue
                if recibido < desde:
                    break
                internet_id = _internet_id(correo)
                entry_id = _texto(correo, "EntryID")
                identificador = internet_id or entry_id
                if not identificador:
                    continue
                store_id = None
                try:
                    store_id = str(correo.Parent.StoreID)
                except Exception:  # noqa: BLE001
                    pass
                leidos += 1
                yield CorreoLeido(
                    identificador, recibido, (getattr(correo, "Subject", "") or "").strip(), getattr(correo, "Body", "") or "",
                    _primer_destinatario(correo), html=getattr(correo, "HTMLBody", "") or "", entry_id=entry_id, store_id=store_id,
                    internet_message_id=internet_id, remitente=_remitente(correo), remitente_nombre=_texto(correo, "SenderName"))
            except Exception:  # noqa: BLE001
                continue

    return origen, generar()


class EscuchaCarpeta:
    """Avisa al instante cuando Outlook agrega un correo a la carpeta (evento ItemAdd de la colección Items). Solo escucha: no lee ni cambia
    mensajes. Los eventos COM llegan en el mismo hilo mientras se «bombean» los mensajes de Windows, por eso `esperar` los procesa.
    ItemAdd puede perderse (varios correos de golpe, Outlook reiniciado): el sondeo periódico del conector sigue siendo la red de seguridad."""

    def __init__(self, *, cuenta: str, carpeta: str):
        if win32com is None or pythoncom is None:
            raise RuntimeError("pywin32 no está disponible.")
        origen_com, _ = abrir_carpeta(cuenta=cuenta, carpeta=carpeta)
        self.pendiente = False
        escucha = self

        class Manejador:
            def OnItemAdd(self, item):  # noqa: N802 — nombre exigido por COM
                escucha.pendiente = True

        self._items = reintentar(lambda: origen_com.Items)   # se conserva la referencia: si se libera, Outlook deja de avisar
        self._manejador = win32com.client.WithEvents(self._items, Manejador)

    def esperar(self, segundos: float) -> bool:
        """Espera hasta `segundos`, atendiendo los eventos de Outlook. True si terminó antes porque llegó un correo."""
        fin = time.monotonic() + segundos
        while time.monotonic() < fin:
            pythoncom.PumpWaitingMessages()
            if self.pendiente:
                self.pendiente = False
                return True
            time.sleep(0.2)
        return False
