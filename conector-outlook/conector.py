"""Conector de Outlook → Intellibacklog. Lee los correos de una carpeta, extrae los datos y (con --enviar) los manda a la función ingest-email.

Uso (en el equipo Windows con Outlook abierto):
  python conector.py --volcar 3                 # muestra asunto y cuerpo crudos para ajustar patrones.json
  python conector.py --listar                   # simulacro: muestra lo que se enviaría (no envía nada)
  python conector.py --enviar                   # envía a la plataforma (variables INGEST_URL e INGEST_TOKEN)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

from extractores import armar_mensaje, cargar_patrones

ZONA = "-05:00"  # hora de Bogotá: Outlook entrega la hora local del equipo
LOTE = 50


def enviar(mensajes: list[dict], url: str, token: str) -> list[dict]:
    resultados: list[dict] = []
    for desde in range(0, len(mensajes), LOTE):
        peticion = urllib.request.Request(
            url, data=json.dumps({"messages": mensajes[desde:desde + LOTE]}).encode("utf8"), method="POST",
            headers={"Content-Type": "application/json", "x-ingest-token": token})
        try:
            with urllib.request.urlopen(peticion, timeout=60) as respuesta:
                resultados.extend(json.loads(respuesta.read())["results"])
        except urllib.error.HTTPError as error:
            raise SystemExit(f"La plataforma rechazó el envío ({error.code}): {error.read().decode('utf8', 'replace')[:300]}")
    return resultados


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cuenta", default="mvillalobos@credicorpcapital.com", help="buzón (nombre tal como aparece en Outlook; se acepta sin dominio)")
    parser.add_argument("--carpeta", default="Prueba correos", help="carpeta dentro del buzón; admite ruta «A/B»")
    parser.add_argument("--desde-dias", type=int, default=7, help="solo correos de los últimos N días")
    parser.add_argument("--patrones", default=str(Path(__file__).with_name("patrones.json")))
    parser.add_argument("--dueno-fijo", help="usuario de la plataforma que recibe todos los casos (si no, se usa el destinatario «Para»)")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--volcar", type=int, metavar="N", help="imprime el asunto y el cuerpo crudos de los N correos más recientes")
    modo.add_argument("--listar", action="store_true", help="simulacro (por defecto): muestra los datos extraídos sin enviar")
    modo.add_argument("--enviar", action="store_true", help="envía los mensajes a la plataforma")
    args = parser.parse_args()

    from outlook_lector import leer_carpeta
    correos = leer_carpeta(cuenta=args.cuenta, carpeta=args.carpeta, desde=datetime.now() - timedelta(days=args.desde_dias))

    if args.volcar:
        for indice, correo in enumerate(correos):
            if indice >= args.volcar:
                break
            print(f"=== {correo.recibido:%Y-%m-%d %H:%M} · Para: {correo.destinatario}\nAsunto: {correo.asunto}\n{correo.cuerpo[:3000]}\n")
        return 0

    patrones = cargar_patrones(Path(args.patrones))
    mensajes = [armar_mensaje(message_id=c.message_id, recibido_iso=c.recibido.strftime(f"%Y-%m-%dT%H:%M:%S{ZONA}"), asunto=c.asunto,
                              cuerpo=c.cuerpo, destinatario=c.destinatario, patrones=patrones, dueno_fijo=args.dueno_fijo) for c in correos]
    print(f"{len(mensajes)} correo(s) en «{args.carpeta}» de los últimos {args.desde_dias} días.")
    for m in mensajes:
        print(f"  solicitud={m['request_id'] or '—'} · orden={m['order_number'] or '—'} · dueño={m['owner_username'] or m['owner_name'] or '—'} · usuario={m['affected_user'] or '—'} · {(m['case_subject'] or '')[:50]}")

    if not args.enviar:
        print("\nSimulacro: no se envió nada. Usa --enviar cuando los datos extraídos sean correctos.")
        return 0
    url, token = os.environ.get("INGEST_URL"), os.environ.get("INGEST_TOKEN")
    if not url or not token:
        raise SystemExit("Define INGEST_URL (…/functions/v1/ingest-email) e INGEST_TOKEN antes de usar --enviar.")
    resultados = enviar(mensajes, url, token)
    for estado in sorted({r["status"] for r in resultados}):
        print(f"  {estado}: {sum(1 for r in resultados if r['status'] == estado)}")
    for r in resultados:
        if r["status"] == "rechazado":
            print(f"  rechazado {r.get('message_id', '')[:40]}: {r.get('reason')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
