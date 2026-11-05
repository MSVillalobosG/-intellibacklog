"""Migración del histórico (hoja CASOS del Excel) a lotes de SQL idempotentes. Se ejecuta UNA vez, en local.

Uso:  python3 -I supabase/scripts/migrar_historico.py "exel/Backlog Soporte Aplicaciones (1).xlsx" [--lote 200]
Salida (carpeta supabase/salida-migracion/, ignorada por git porque contiene datos reales del negocio):
  lote-001.sql, lote-002.sql, ...   cada línea llama a public.migrate_historic_case (idempotente: un caso que ya existe no se toca)
  informe-previo.txt / .json        filas leídas, a migrar, rechazadas (con motivo y fila) y advertencias de datos
  99-informe-final.sql              consultas que cuentan lo realmente creado en la base, después de ejecutar los lotes
Orden de uso: 1) migraciones + catálogo, 2) crear los perfiles de los analistas (el usuario debe coincidir con DUEÑO DEL CASO),
3) ejecutar los lotes en orden con psql o el SQL Editor, 4) ejecutar 99-informe-final.sql. Se puede repetir sin duplicar.
No inventa datos: las fechas sin hora se guardan a las 00:00 de Bogotá y el caso queda marcado (fechas_sin_hora) para mostrarlas solo como fecha.
"""
import datetime as dt
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx_lector import Libro  # noqa: E402

SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'salida-migracion')
COLUMNAS = {  # columna del Excel -> campo que entiende migrate_historic_case
    'A': 'request_id', 'B': 'provider_service_number', 'C': 'application', 'D': 'owner', 'E': 'subject',
    'F': 'last_managed_at', 'G': 'last_provider_response_at', 'I': 'management_status', 'J': 'observations',
    'K': 'error_type', 'L': 'helpeople_status', 'N': 'customer_affected', 'O': 'escalated_to_n3',
    'P': 'escalated_to_n3_at', 'Q': 'solution_minutes', 'R': 'received_at', 'S': 'first_response_at', 'T': 'closed_at',
    'U': 'resolved_on_first_delivery', 'V': 'caused_outage', 'W': 'outage_minutes', 'X': 'correction_applied',
    'Y': 'root_cause_group', 'Z': 'root_cause',
}
FECHAS = {'last_managed_at', 'last_provider_response_at', 'escalated_to_n3_at', 'received_at', 'first_response_at', 'closed_at'}
NUMEROS = {'solution_minutes', 'outage_minutes'}
BOOLEANOS = {'customer_affected', 'escalated_to_n3', 'resolved_on_first_delivery', 'caused_outage', 'correction_applied'}
SI = {'si', 'sí', 's', 'yes', 'true', '1'}
NO = {'no', 'n', 'false', '0'}
EPOCA = dt.datetime(1899, 12, 30)


def limpio(valor):
    return re.sub(r'[ \t]+', ' ', (valor or '').replace(' ', ' ')).strip()


TEXTO_FECHA = re.compile(r'^(\d{1,2})/(\d{1,2})/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$')
VACIOS = {'n/a', 'na', '#n/a'}   # el Excel usa estos valores (o 0 en fechas) para decir "no hay dato"


def fecha(valor):
    """Serial de Excel o texto dd/mm/aaaa [hh:mm[:ss]] -> (ISO con la hora de Bogotá, tiene_hora). Inválido -> (None, False)."""
    texto = TEXTO_FECHA.match(valor or '')
    if texto:
        dia, mes, anio, hora, minuto, segundo = texto.groups()
        try:
            momento = dt.datetime(int(anio), int(mes), int(dia), int(hora or 0), int(minuto or 0), int(segundo or 0))
        except ValueError:
            return None, False
        return momento.strftime('%Y-%m-%dT%H:%M:%S-05:00'), hora is not None
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return None, False
    if not 20000 < numero < 80000:
        return None, False
    momento = EPOCA + dt.timedelta(seconds=round(numero * 86400))
    tiene_hora = abs(numero - int(numero)) > 1e-9
    return momento.strftime('%Y-%m-%dT%H:%M:%S-05:00'), tiene_hora


if len(sys.argv) < 2:
    sys.exit(__doc__)
tam_lote = int(sys.argv[sys.argv.index('--lote') + 1]) if '--lote' in sys.argv else 200
libro = Libro(sys.argv[1])

filas = list(libro.filas('CASOS'))
casos, rechazados, advertencias = [], [], []
vistos = {}
vacias = 0
for numero, fila in filas[1:]:
    identificador = limpio(fila.get('A'))
    if not identificador:
        vacias += 1
        continue
    if identificador in vistos:
        rechazados.append({'fila': numero, 'id': identificador, 'motivo': f'IDSOLICITUD repetido: ya se migra la fila {vistos[identificador]}'})
        continue
    vistos[identificador] = numero
    caso = {}
    sin_hora = False
    for col, campo in COLUMNAS.items():
        crudo = limpio(fila.get(col))
        if not crudo or crudo.lower() in VACIOS or (campo in FECHAS and crudo == '0'):
            continue
        if campo in FECHAS:
            valor, con_hora = fecha(crudo)
            if valor is None:
                advertencias.append({'fila': numero, 'id': identificador, 'campo': campo, 'valor': crudo, 'motivo': 'Fecha no válida: se deja vacía'})
                continue
            sin_hora = sin_hora or not con_hora
            caso[campo] = valor
        elif campo in NUMEROS:
            try:
                caso[campo] = float(crudo)
            except ValueError:
                advertencias.append({'fila': numero, 'id': identificador, 'campo': campo, 'valor': crudo, 'motivo': 'Número no válido: se deja vacío'})
        elif campo in BOOLEANOS:
            if crudo.lower() not in SI | NO:
                advertencias.append({'fila': numero, 'id': identificador, 'campo': campo, 'valor': crudo, 'motivo': 'Valor Sí/No no reconocido: se deja vacío'})
                continue
            caso[campo] = crudo
        elif campo == 'observations':
            caso[campo] = (fila.get(col) or '').replace(' ', ' ').strip()  # texto completo, sin recortar ni limitar a 1.000
        else:
            caso[campo] = crudo
    caso['dates_without_time'] = sin_hora
    casos.append((numero, caso))

os.makedirs(SALIDA, exist_ok=True)
for viejo in os.listdir(SALIDA):
    if viejo.startswith('lote-') and viejo.endswith('.sql'):
        os.remove(os.path.join(SALIDA, viejo))
lotes = [casos[i:i + tam_lote] for i in range(0, len(casos), tam_lote)]
for indice, lote in enumerate(lotes, 1):
    with open(os.path.join(SALIDA, f'lote-{indice:03d}.sql'), 'w', encoding='utf8') as destino:
        destino.write(f'-- Lote {indice} de {len(lotes)} ({len(lote)} casos). Idempotente.\n')
        for numero, caso in lote:
            texto = json.dumps(caso, ensure_ascii=False)
            assert '$j$' not in texto
            destino.write(f'select public.migrate_historic_case($j${texto}$j$::jsonb); -- fila {numero}\n')

with open(os.path.join(SALIDA, '99-informe-final.sql'), 'w', encoding='utf8') as destino:
    destino.write('''-- Informe final de la migración (ejecútalo después de los lotes).
select count(*) as casos_migrados from public.cases where origin = 'migracion';
select unnest(migration_flags) as marca, count(*) from public.cases where origin = 'migracion' group by 1 order by 2 desc;
select count(*) as cerrados_sin_causa_raiz from public.case_inconsistencies where reason_code = 'cerrado_sin_causa_raiz';
select count(*) as causas_sin_mapear from public.case_management m join public.cases c on c.id = m.case_id where c.origin = 'migracion' and m.root_cause_unmapped;
select reason_code, count(*) from public.case_inconsistencies group by 1 order by 2 desc;
''')

conteos = Counter(a['campo'] for a in advertencias)
informe = {
    'filas_leidas': len(filas) - 1, 'filas_vacias_sin_idsolicitud': vacias, 'casos_a_migrar': len(casos),
    'rechazados': rechazados, 'advertencias_por_campo': dict(conteos), 'advertencias': advertencias, 'lotes': len(lotes),
    'tamano_lote': tam_lote, 'con_fechas_sin_hora': sum(1 for _, c in casos if c['dates_without_time']),
    'sin_dueno': sum(1 for _, c in casos if 'owner' not in c), 'duenos_distintos': sorted({c['owner'] for _, c in casos if 'owner' in c}),
}
with open(os.path.join(SALIDA, 'informe-previo.json'), 'w', encoding='utf8') as destino:
    json.dump(informe, destino, ensure_ascii=False, indent=1)
with open(os.path.join(SALIDA, 'informe-previo.txt'), 'w', encoding='utf8') as destino:
    destino.write(f"Filas leídas en CASOS: {informe['filas_leidas']}\nFilas sin IDSOLICITUD (vacías con fórmulas): {vacias}\n")
    destino.write(f"Casos a migrar: {len(casos)} en {len(lotes)} lotes de hasta {tam_lote}\nRechazados: {len(rechazados)}\n")
    for r in rechazados:
        destino.write(f"  fila {r['fila']}: {r['id']} - {r['motivo']}\n")
    destino.write(f"Advertencias de datos: {len(advertencias)} {dict(conteos)}\n")
    for a in advertencias:
        destino.write(f"  fila {a['fila']} {a['id']} {a['campo']}='{a['valor']}': {a['motivo']}\n")
    destino.write(f"Sin dueño en el Excel: {informe['sin_dueno']}\nDueños distintos: {informe['duenos_distintos']}\n")
    destino.write(f"Casos con alguna fecha sin hora: {informe['con_fechas_sin_hora']}\n")

print(open(os.path.join(SALIDA, 'informe-previo.txt'), encoding='utf8').read()[:1800])
