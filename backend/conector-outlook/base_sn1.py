"""Comparación de los identificadores de un correo con Base SN1 (Helpeople), con las mismas reglas que aplica el servidor al ingresar
(backend/supabase/migrations/20261111000000_correo_validacion_sn1.sql). Sirve para el diagnóstico local, sin tocar la plataforma.

Base SN1 se lee del Excel «Backlog Soporte Aplicaciones» (hoja «Base SN1», columnas IDSOLICITUD, # ORDEN SERVICIO, ESTADO ORDEN,
APLICACIÓN y FECHA VENCIMIENTO SOLICITUD) solo para las solicitudes y órdenes que se buscan."""
from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class FilaSN1:
    request_id: str
    order_number: str | None
    order_status: str | None = None
    application: str | None = None
    due: str | None = None


@dataclass(frozen=True)
class Resultado:
    estado: str            # «coincide» | «sin_coincidencia» | «revision»
    detalle: str
    fila: FilaSN1 | None = None


def _num(valor) -> str | None:
    texto = str(valor or "").strip()
    if texto.endswith(".0"):
        texto = texto[:-2]
    return texto or None


def comparar(filas: list[FilaSN1], request_id: str | None, order_number: str | None) -> Resultado:
    if not request_id:
        return Resultado("revision", "El correo no trae número de solicitud.")
    por_solicitud = {f.request_id: f for f in filas}
    fila = por_solicitud.get(request_id)
    if fila:
        if order_number and fila.order_number and fila.order_number != order_number:
            return Resultado("revision", f"La orden del correo ({order_number}) no coincide con la de Base SN1 ({fila.order_number}).", fila)
        return Resultado("coincide", "La solicitud está en Base SN1" + (" y la orden coincide." if order_number and fila.order_number else "."), fila)
    if (order_number and order_number in por_solicitud) or any(f.order_number == request_id for f in filas):
        return Resultado("revision", "Los números parecen intercambiados: el del asunto figura como orden o el del cuerpo como solicitud en Base SN1.")
    return Resultado("sin_coincidencia", "Base SN1 no tiene esta solicitud (la copia puede ser anterior al correo): el caso se crearía "
                     "marcado «pendiente de validación» hasta que llegue el reporte de Helpeople.")


def cargar_excel(ruta: Path, buscados: set[str]) -> list[FilaSN1]:
    """Filas de Base SN1 cuya solicitud u orden esté en `buscados`. Usa el lector liviano del repositorio (no carga hojas que no pide)."""
    # xlsx_lector.py: junto a este archivo (copia portable) o en backend/scripts del repositorio.
    aqui = Path(__file__).resolve().parent
    for carpeta in (aqui, aqui.parent / "scripts"):
        if (carpeta / "xlsx_lector.py").exists():
            sys.path.insert(0, str(carpeta))
            break
    else:
        raise RuntimeError("No se encontró xlsx_lector.py (debe estar junto al conector o en backend/scripts del repositorio).")
    from xlsx_lector import Libro  # noqa: PLC0415

    if not ruta.is_file():
        raise RuntimeError(f"No se encontró el Excel de Base SN1 en «{ruta}». Revisa la ruta (entre comillas si tiene espacios).")

    libro = Libro(str(ruta))
    hoja = next((h for h in libro.hojas if h.strip().lower() == "base sn1"), None)
    if hoja is None:
        raise RuntimeError(f"El libro no tiene la hoja «Base SN1». Hojas: {', '.join(libro.hojas)}.")
    columnas: dict[str, str] = {}
    filas: list[FilaSN1] = []
    for numero, fila in libro.filas(hoja):
        if numero == 1:
            nombres = {str(v).strip().upper(): k for k, v in fila.items()}
            columnas = {clave: nombres.get(cabecera, "") for clave, cabecera in (
                ("rid", "IDSOLICITUD"), ("orden", "# ORDEN SERVICIO"), ("estado", "ESTADO ORDEN"), ("app", "APLICACIÓN"),
                ("vence", "FECHA VENCIMIENTO SOLICITUD"))}
            if not columnas["rid"] or not columnas["orden"]:
                raise RuntimeError("La hoja «Base SN1» no tiene las columnas IDSOLICITUD y # ORDEN SERVICIO.")
            continue
        rid, orden = _num(fila.get(columnas["rid"])), _num(fila.get(columnas["orden"]))
        if rid in buscados or orden in buscados:
            filas.append(FilaSN1(rid or "", orden, fila.get(columnas["estado"]) or None, fila.get(columnas["app"]) or None, fila.get(columnas["vence"]) or None))
    return filas
