"""Genera la migración de catálogos base (proveedores, aplicaciones, equivalencias y causas raíz) desde el Excel.

Uso:  python3 -I backend/scripts/generar_catalogo.py "exel/Backlog Soporte Aplicaciones (1).xlsx"
Salida: backend/supabase/migrations/20261105010000_catalogo_base.sql (idempotente: se puede ejecutar varias veces sin duplicar).
No copia ningún dato de clientes: solo nombres de aplicaciones, proveedores y causas raíz (catálogo técnico).
"""
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx_lector import Libro  # noqa: E402

SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'supabase', 'migrations', '20261105010000_catalogo_base.sql')


def norm(texto):
    """Misma regla que public.normalize_text: sin tildes, mayúsculas, espacios ni signos."""
    texto = unicodedata.normalize('NFD', (texto or '').replace(' ', ' '))
    texto = ''.join(c for c in texto if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', '', texto.lower())


def sql(valor):
    return 'null' if valor in (None, '') else "'" + valor.replace("'", "''") + "'"


def limpio(fila, col):
    return re.sub(r'\s+', ' ', (fila.get(col) or '').replace(' ', ' ')).strip()


if len(sys.argv) != 2:
    sys.exit(__doc__)
libro = Libro(sys.argv[1])

# 1. Aplicaciones: el nombre oficial es el que usa la hoja CASOS; el resto de grafías son equivalencias.
casos = [limpio(f, 'C') for n, f in libro.filas('CASOS') if n > 1 and f.get('A')]
parametros = [(limpio(f, 'A'), limpio(f, 'B')) for n, f in libro.filas('parametros') if 13 <= n <= 20]
catalogo = [(n, f) for n, f in libro.filas('Causa Raíz Nueva') if n > 1 and f]

oficial = {}                      # norm -> nombre oficial
variantes = {}                    # grafía observada -> norm
for nombre in sorted({a for a in casos if a}):
    oficial.setdefault(norm(nombre), nombre)
for nombre, _ in parametros:
    oficial.setdefault(norm(nombre), nombre)
for _, f in catalogo:
    if limpio(f, 'A'):
        oficial.setdefault(norm(limpio(f, 'A')), limpio(f, 'A'))

# Equivalencias que la normalización no resuelve sola (decisión 8). Se escriben explícitas.
EQUIVALENCIAS = {'calypso': 'CALYPSO Corfi', 'xstream': 'X-TREAM', 'linkword': 'LINKWORK'}
for clave, destino in EQUIVALENCIAS.items():
    oficial.pop(clave, None)
    oficial.setdefault(norm(destino), destino)

# Aplicaciones que la decisión 8 pide crear aunque aún no tengan casos.
for nombre in ('PIP Corfi', 'SET-FX Corfi'):
    oficial.setdefault(norm(nombre), nombre)


def resolver(nombre):
    clave = norm(nombre)
    clave = norm(EQUIVALENCIAS[clave]) if clave in EQUIVALENCIAS else clave
    return oficial.get(clave)


proveedor_de = {}
for app, prov in parametros:
    app_oficial = resolver(app)
    if app_oficial and prov:
        proveedor_de[app_oficial] = prov
proveedores = sorted({p for p in proveedor_de.values()})

# Grafías observadas distintas del nombre oficial (documentan la equivalencia; las que solo cambian
# mayúsculas, tildes o espacios ya las resuelve normalize_text, pero se guardan igual cuando difieren en norm).
alias = {}
observadas = set(casos) | {a for a, _ in parametros} | {limpio(f, 'A') for _, f in catalogo}
for grafia in sorted(a for a in observadas if a):
    destino = resolver(grafia)
    if destino and norm(grafia) != norm(destino):
        alias[grafia] = destino

# 2. Causas raíz.
filas, omitidas, repetidas = [], [], 0
vistos = set()
GRUPOS = {'tecnologico': 'Tecnológico', 'notecnologico': 'No tecnológico'}
for n, f in catalogo:
    app = resolver(limpio(f, 'A'))
    codigo = limpio(f, 'B')
    grupo = GRUPOS.get(norm(limpio(f, 'C')))
    final = limpio(f, 'H') or limpio(f, 'G') or limpio(f, 'D')
    motivo = None
    if not app:
        motivo = 'sin aplicación'
    elif not codigo:
        motivo = 'sin código'
    elif not grupo:
        motivo = 'sin grupo válido'
    elif not final:
        motivo = 'sin causa final ni detalle'
    if motivo:
        omitidas.append((n, motivo, limpio(f, 'A'), codigo))
        continue
    clave = (app, codigo, final)
    if clave in vistos:
        repetidas += 1
        continue
    vistos.add(clave)
    respaldo = '' if limpio(f, 'H') else ('Detalle 2' if limpio(f, 'G') else 'Detalle')
    filas.append((app, codigo, grupo, limpio(f, 'E'), limpio(f, 'F'), limpio(f, 'D'), limpio(f, 'G'), final, respaldo))

aplicaciones = sorted(set(oficial.values()), key=str.lower)
lineas = [
    '-- INTELLIBACKLOG · Fase 2: catálogos base. GENERADO por backend/scripts/generar_catalogo.py desde el Excel original.',
    '-- No lo edites a mano: vuelve a generarlo. Es idempotente (on conflict do nothing).',
    f'-- Aplicaciones: {len(aplicaciones)} · Proveedores: {len(proveedores)} · Equivalencias: {len(alias)} · '
    f'Causas raíz cargadas: {len(filas)} · repetidas omitidas: {repetidas} · omitidas por datos incompletos: {len(omitidas)}',
    '',
    'insert into public.providers (name) values',
    ',\n'.join(f'  ({sql(p)})' for p in proveedores),
    'on conflict do nothing;',
    '',
    'insert into public.applications (name, provider_id)',
    'select v.name, (select id from public.providers p where public.normalize_text(p.name) = public.normalize_text(v.provider))',
    'from (values',
    ',\n'.join(f'  ({sql(a)}, {sql(proveedor_de.get(a))})' for a in aplicaciones),
    ') as v (name, provider)',
    'on conflict do nothing;',
    '',
    '-- Equivalencias de nombres que la normalización (mayúsculas, tildes, espacios y guiones) no resuelve sola.',
    'insert into public.application_aliases (alias, application_id)',
    'select v.alias, (select id from public.applications a where public.normalize_text(a.name) = public.normalize_text(v.app))',
    'from (values',
    ',\n'.join(f'  ({sql(g)}, {sql(d)})' for g, d in sorted(alias.items())),
    ') as v (alias, app)',
    'on conflict do nothing;',
    '',
    'insert into public.root_cause_catalog (application_id, code, group_name, origin, origin_detail, detail, detail2, final_cause)',
    'select (select id from public.applications a where public.normalize_text(a.name) = public.normalize_text(v.app)),',
    '  v.code, v.grp, v.origin, v.origin_detail, v.detail, v.detail2, v.final_cause',
    'from (values',
    ',\n'.join('  (' + ', '.join(sql(x) for x in fila[:8]) + ')' for fila in filas),
    ') as v (app, code, grp, origin, origin_detail, detail, detail2, final_cause)',
    'on conflict (application_id, code, final_cause) do nothing;',
    '',
]
with open(SALIDA, 'w', encoding='utf8') as destino:
    destino.write('\n'.join(lineas))

respaldos = sum(1 for f in filas if f[8])
print(f'Aplicaciones: {len(aplicaciones)} | proveedores: {len(proveedores)} | equivalencias: {len(alias)}')
print(f'Causas raíz: filas en la hoja {len(catalogo)} → cargadas {len(filas)} (con respaldo en detalle: {respaldos}), repetidas {repetidas}, omitidas {len(omitidas)}')
for n, motivo, app, codigo in omitidas:
    print(f'  omitida fila {n}: {motivo} (app="{app}", código="{codigo}")')
print('Equivalencias:', dict(alias))
