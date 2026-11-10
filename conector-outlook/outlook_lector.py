"""Lectura de una carpeta de Outlook de escritorio por COM (solo Windows + pywin32), con la misma técnica del conector de BACKLOG NAC:
reintentos ante RPC_E_CALL_REJECTED, búsqueda tolerante de la cuenta y recorrido del más reciente al más antiguo."""
from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable

try:
    import pywintypes  # type: ignore
    import win32com.client  # type: ignore
except Exception:  # pragma: no cover - en Linux/macOS no existe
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
    message_id: str
    recibido: datetime
    asunto: str
    cuerpo: str
    destinatario: str | None


def _sin_zona(valor):
    try:
        return valor.replace(tzinfo=None) if getattr(valor, "tzinfo", None) is not None else valor
    except Exception:  # noqa: BLE001
        return valor


def _buscar_cuenta(namespace, cuenta: str):
    try:
        return reintentar(lambda: namespace.Folders.Item(cuenta))
    except Exception:  # noqa: BLE001
        buscada = cuenta.strip().lower()
        for almacen in reintentar(lambda: namespace.Folders):
            try:
                nombre = str(almacen.Name).strip().lower()
            except Exception:  # noqa: BLE001
                continue
            if nombre == buscada or nombre.split("@")[0] == buscada.split("@")[0] or nombre.startswith(buscada.split("@")[0]):
                return almacen
        disponibles = []
        for almacen in reintentar(lambda: namespace.Folders):
            try:
                disponibles.append(str(almacen.Name))
            except Exception:  # noqa: BLE001
                pass
        raise RuntimeError(f"No se encontró la cuenta «{cuenta}» en Outlook. Cuentas disponibles: {', '.join(disponibles) or 'ninguna'}.")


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


def _id_mensaje(correo) -> str | None:
    try:
        valor = correo.PropertyAccessor.GetProperty(PR_INTERNET_MESSAGE_ID)
        if valor:
            return str(valor).strip()
    except Exception:  # noqa: BLE001
        pass
    entry = getattr(correo, "EntryID", None)
    return str(entry) if entry else None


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


def leer_carpeta(*, cuenta: str, carpeta: str, desde: datetime | None = None) -> Iterable[CorreoLeido]:
    if win32com is None:
        raise RuntimeError("pywin32 no está disponible: este conector solo funciona en Windows con Outlook de escritorio (pip install pywin32).")
    desde = (desde or datetime.now() - timedelta(days=7)).replace(tzinfo=None)
    namespace = reintentar(lambda: win32com.client.Dispatch("Outlook.Application").GetNamespace("MAPI"))
    origen = _buscar_carpeta(_buscar_cuenta(namespace, cuenta), carpeta)
    items = reintentar(lambda: origen.Items)
    try:
        items.Sort("[ReceivedTime]", True)  # del más reciente al más antiguo
    except Exception:  # noqa: BLE001
        pass
    for correo in items:
        try:
            if correo.Class != OL_MAIL_ITEM:
                continue
            recibido = _sin_zona(getattr(correo, "ReceivedTime", None))
            if recibido is None:
                continue
            if recibido < desde:
                break
            identificador = _id_mensaje(correo)
            if not identificador:
                continue
            yield CorreoLeido(identificador, recibido, (getattr(correo, "Subject", "") or "").strip(),
                              getattr(correo, "Body", "") or "", _primer_destinatario(correo))
        except Exception:  # noqa: BLE001
            continue
