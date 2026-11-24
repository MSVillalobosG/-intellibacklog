"""Estado local de la vigilancia de la carpeta (funciones puras, con pruebas en test_vigilancia.py).

El conector recuerda, por id de mensaje, qué respondió la plataforma, para no reenviar cada ciclo lo que ya se procesó. Solo se guarda
el id del mensaje, el estado y la hora: nunca el contenido del correo. La plataforma sigue siendo la que impide los duplicados
(por id de mensaje y por número de solicitud), así que perder este archivo solo provoca reenvíos inofensivos."""
from __future__ import annotations

import json
import os
from pathlib import Path

# Cuánto esperar antes de volver a enviar un mensaje que la plataforma no creó. «creado» y «duplicado» no se reenvían nunca.
REINTENTO_SEGUNDOS = {"revision": 30 * 60, "rechazado": 6 * 3600, "sin_caso": 60}
CONSERVAR_SEGUNDOS = 60 * 24 * 3600


def cargar_estado(ruta: Path) -> dict[str, dict]:
    try:
        datos = json.loads(ruta.read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {}
    return {k: v for k, v in datos.items() if isinstance(v, dict) and "status" in v and "ts" in v} if isinstance(datos, dict) else {}


def guardar_estado(ruta: Path, estado: dict[str, dict]) -> None:
    """Escritura atómica: un corte a mitad de la escritura no deja el archivo a medias."""
    temporal = ruta.with_name(ruta.name + ".tmp")
    temporal.write_text(json.dumps(estado, ensure_ascii=False), encoding="utf8")
    os.replace(temporal, ruta)


def esta_pendiente(estado: dict[str, dict], message_id: str, ahora: float) -> bool:
    """¿Hay que enviar este mensaje? Sí si nunca se envió o si la plataforma no lo creó y ya pasó el tiempo de reintento."""
    previo = estado.get(message_id)
    if previo is None:
        return True
    espera = REINTENTO_SEGUNDOS.get(previo["status"])
    return espera is not None and ahora - previo["ts"] >= espera


def registrar(estado: dict[str, dict], message_id: str, status: str, ahora: float) -> None:
    estado[message_id] = {"status": status, "ts": ahora}


def podar(estado: dict[str, dict], ahora: float) -> None:
    for clave in [k for k, v in estado.items() if ahora - v["ts"] > CONSERVAR_SEGUNDOS]:
        del estado[clave]


def msg_pendiente(estado: dict[str, dict], message_id: str) -> bool:
    """¿Falta subir el correo original (.msg) de un mensaje que ya creó o enlazó un caso? Se intenta en cada ciclo hasta lograrlo."""
    previo = estado.get(message_id)
    return previo is not None and previo["status"] in ("creado", "duplicado") and previo.get("msg") not in ("subido", "omitido")


def marcar_msg(estado: dict[str, dict], message_id: str, resultado: str) -> None:
    """resultado: «subido», «omitido» (sin caso, correo no encontrado o más de 25 MB) o «error» (se reintenta)."""
    if message_id in estado:
        estado[message_id]["msg"] = resultado
