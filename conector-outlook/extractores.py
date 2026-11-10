"""Extracción de datos de un correo de asignación. Funciones puras (sin Outlook), con pruebas en test_extractores.py."""
from __future__ import annotations

import json
import re
from pathlib import Path

CAMPOS = ("request_id", "application", "affected_user")
DESCRIPCION_MAX = 1500


def cargar_patrones(ruta: Path) -> dict[str, list[re.Pattern[str]]]:
    datos = json.loads(ruta.read_text(encoding="utf8"))
    return {campo: [re.compile(p) for p in datos.get(campo, [])] for campo in CAMPOS}


def _limpiar(valor: str) -> str:
    return re.sub(r"\s+", " ", valor.replace(" ", " ")).strip(" \t:-")


def extraer_campo(patrones: list[re.Pattern[str]], asunto: str, cuerpo: str) -> str | None:
    for texto in (asunto or "", cuerpo or ""):
        for patron in patrones:
            encontrado = patron.search(texto)
            if encontrado and encontrado.groups():
                valor = _limpiar(encontrado.group(1))
                if valor:
                    return valor
    return None


def usuario_de_correo(direccion: str | None) -> str | None:
    """Usuario de la plataforma a partir de un correo: la parte anterior a la @, en minúsculas."""
    if not direccion or "@" not in direccion:
        return None
    usuario = direccion.split("@", 1)[0].strip().lower()
    return usuario if re.fullmatch(r"[a-z0-9._-]{3,40}", usuario) else None


def resumen_cuerpo(cuerpo: str, maximo: int = DESCRIPCION_MAX) -> str:
    limpio = re.sub(r"\n{3,}", "\n\n", (cuerpo or "").replace("\r", "\n")).strip()
    return limpio if len(limpio) <= maximo else limpio[: maximo - 3] + "..."


def armar_mensaje(*, message_id: str, recibido_iso: str | None, asunto: str, cuerpo: str, destinatario: str | None,
                  patrones: dict[str, list[re.Pattern[str]]], dueno_fijo: str | None = None) -> dict:
    """Mensaje en el formato de la función ingest-email. Lo que no se encuentra queda en None (nunca se inventa)."""
    return {
        "message_id": message_id,
        "received_at": recibido_iso,
        "subject": asunto,
        "request_id": extraer_campo(patrones["request_id"], asunto, cuerpo),
        "application": extraer_campo(patrones["application"], asunto, cuerpo),
        "affected_user": extraer_campo(patrones["affected_user"], asunto, cuerpo),
        "owner_username": dueno_fijo or usuario_de_correo(destinatario),
        "description": resumen_cuerpo(cuerpo),
    }
