// Prueba local de la corrección controlada (migración 20261117010000_base_sn1_cruce.sql: Cargar Base SN1) en PostgreSQL WASM (PGlite)
// con auth.uid() simulado: cruce de la Base SN1 con los casos de los analistas, estado SN1 en las bandejas, RLS.
// NO sustituye una prueba en un proyecto Supabase real. Todos los datos son ficticios.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const db = new PGlite()
let failures = 0
let total = 0
const check = (name, ok, extra = '') => { total++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`) }

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`)
for (const file of readdirSync(path.join(dir, '../supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(path.join(dir, '../supabase/migrations', file), 'utf8'))
}

const A = '00000000-0000-0000-0000-00000000000a'   // analista A
const B = '00000000-0000-0000-0000-00000000000b'   // analista B
const L = '00000000-0000-0000-0000-00000000000c'   // líder
const D = '00000000-0000-0000-0000-00000000000d'   // administrador
const I = '00000000-0000-0000-0000-00000000000e'   // analista inactivo
const X = '00000000-0000-0000-0000-00000000000f'   // analista de otra área
const sudo = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claim.sub', '', false)`); return db.query(sql, params) }
async function as(user, sql, params = []) {
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  try { return { rows: (await db.query(sql, params)).rows } } catch (error) { return { error: error.message } } finally { await db.exec('reset role') }
}
const rpc = (u, fn, args) => as(u, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)

await sudo(`insert into public.areas (code, name) values ('OTRA', 'Otra área')`)
for (const [id, username, name, role, active, area] of [
  [A, 'user-a', 'Analista A', 'ANALYST_N2', true, null], [B, 'user-b', 'Analista B', 'ANALYST_N2', true, null],
  [L, 'lider-l', 'Líder L', 'LEADER_N2', true, null], [D, 'admin-d', 'Admin D', 'ADMIN', true, null],
  [I, 'inactivo-i', 'Analista Inactivo', 'ANALYST_N2', false, null], [X, 'otra-area-x', 'Analista Otra Área', 'ANALYST_N2', true, 'OTRA'],
]) {
  await sudo(`insert into auth.users values ($1, $2)`, [id, `${username}@example.test`])
  await sudo(`insert into public.profiles (id, username, full_name, email, is_active, area_id)
    values ($1, $2, $3, $4, $5, coalesce((select id from public.areas where code = $6), public.default_area_id()))`, [id, username, name, `${username}@example.test`, active, area])
  await sudo(`insert into public.user_roles select $1, id from public.roles where code = $2`, [id, role])
}
await sudo(`insert into public.applications (name) values ('APP ALFA')`)
await sudo(`insert into public.root_cause_catalog (application_id, code, group_name, final_cause)
  select id, 'AL1', 'Tecnológico', 'Falla de aplicación - causa de prueba' from public.applications where name = 'APP ALFA'`)
const causeId = (await sudo(`select id from public.root_cause_catalog where code = 'AL1'`)).rows[0].id

const newCase = async (rid, owner = A, received = null) => (await as(L, `insert into public.cases (request_id, application, owner_id, received_at)
  values ($1, 'APP ALFA', $2, coalesce($3::timestamptz, now() - interval '1 day')) returning id`, [rid, owner, received])).rows[0].id
const importSn1 = async (rows) => {
  const imp = (await rpc(L, 'start_import', ['helpeople', 'reporte.xlsx'])).rows[0].r
  return (await rpc(L, 'import_helpeople_batch', [imp, JSON.stringify(rows)])).rows?.[0]?.r
}
const full = async (user, rid) => (await as(user, `select * from public.case_full where request_id = $1`, [rid])).rows?.[0]

// ---------------------------------------------------------------------------
console.log('\n# 1. Cruce de Base SN1 con los casos de los analistas')
const c1 = await newCase('SN-1', A)       // aparecerá en la base: abierta en SN1
const c2 = await newCase('SN-2', A)       // aparecerá en la base: cerrada en SN1 pero abierta en N2 (contradicción)
const c3 = await newCase('SN-3', B)       // NO aparecerá en la base
const c4 = await newCase('SN-4', A)       // aparecerá: cerrada en N2 y abierta en SN1 (contradicción)
await sudo(`update public.cases set status = 'Cerrado' where id = $1`, [c4])
await sudo(`update public.case_management set case_status = 'Aceptada' where case_id = $1`, [c1])
const antes = (await sudo(`select case_status, last_managed_at, first_response_by_n2_at, current_management_status from public.case_management where case_id = $1`, [c1])).rows[0]
const res = await importSn1([
  { request_id: 'SN-1', order_status: 'Abierta', helpeople_status: 'abierta' },
  { request_id: 'SN-2', order_status: 'Cerrada', helpeople_status: 'cerrada', closed_at: '2026-11-05T10:00:00-05:00' },
  { request_id: 'SN-4', order_status: 'Suspendida' },
  { request_id: 'AJENO-1', order_status: 'Abierta', filed_by: 'nadie' },
])
check('la carga actualiza los 3 casos existentes y deja la solicitud ajena solo en la copia de SN1', res.updated === 3 && res.read === 4 && res.skipped_not_n2 === 1, JSON.stringify(res))
const cruce = async (user, rid) => (await as(user, `select * from public.sn1_cruce where request_id = $1`, [rid])).rows?.[0]
let x = await cruce(L, 'SN-1')
check('un caso que aparece en la base trae su estado SN1 y queda marcado como encontrado', x.in_sn1 === true && x.sn1_status === 'Abierta' && x.mismatch === null, JSON.stringify(x))
x = await cruce(L, 'SN-3')
check('un caso que no aparece en la base queda marcado como no encontrado', x.in_sn1 === false && x.sn1_status === null && x.mismatch === null)
x = await cruce(L, 'SN-2')
check('abierto en N2 y cerrado en SN1 se marca como contradicción', x.mismatch === 'abierto_en_n2_cerrado_en_sn1' && x.sn1_status === 'Cerrada' && x.sn1_closed_at !== null, JSON.stringify(x))
x = await cruce(L, 'SN-4')
check('cerrado en N2 y abierto/suspendido en SN1 se marca como contradicción', x.mismatch === 'cerrado_en_n2_abierto_en_sn1', JSON.stringify(x))
check('la carga no modifica el ESTADO CASO ni la gestión del analista (el estado de SN1 se guarda aparte)', await (async () => {
  const cm = (await sudo(`select case_status, last_managed_at, first_response_by_n2_at, current_management_status from public.case_management where case_id = $1`, [c1])).rows[0]
  return JSON.stringify(cm) === JSON.stringify(antes) && cm.case_status === 'Aceptada'
})())
const listA = (await as(A, `select request_id, sn1_status from public.case_list order by request_id`)).rows
check('la bandeja del analista muestra el estado SN1 de sus casos que están en la base y vacío para los que no', listA.length === 3
  && listA.find((r) => r.request_id === 'SN-1').sn1_status === 'Abierta' && listA.find((r) => r.request_id === 'SN-2').sn1_status === 'Cerrada', JSON.stringify(listA))
const listB = (await as(B, `select request_id, sn1_status from public.case_list`)).rows
check('el analista B solo ve su caso (no está en la base: estado SN1 vacío)', listB.length === 1 && listB[0].request_id === 'SN-3' && listB[0].sn1_status === null)
check('el analista solo ve en el cruce sus propios casos', ((await as(A, `select request_id from public.sn1_cruce`)).rows ?? []).every((r) => ['SN-1', 'SN-2', 'SN-4'].includes(r.request_id)))
check('el líder ve el cruce de todos los casos del área', ((await as(L, `select 1 from public.sn1_cruce`)).rows ?? []).length === 4)
check('el administrador no ve casos en el cruce', ((await as(D, `select 1 from public.sn1_cruce`)).rows ?? []).length === 0)
check('un caso anulado no aparece en el cruce', await (async () => { await sudo(`update public.cases set voided_at = now() where id = $1`, [c3]); return ((await as(L, `select 1 from public.sn1_cruce where request_id = 'SN-3'`)).rows ?? []).length === 0 })())
check('la carga repetida con el mismo archivo no duplica nada', await (async () => {
  await importSn1([{ request_id: 'SN-1', order_status: 'Abierta' }, { request_id: 'SN-2', order_status: 'Cerrada' }])
  return (await sudo(`select count(*)::int n from public.helpeople_requests where request_id in ('SN-1','SN-2')`)).rows[0].n === 2
})())
check('una carga nueva refleja el cambio de estado en la bandeja', await (async () => {
  await importSn1([{ request_id: 'SN-1', order_status: 'Cerrada' }])
  return (await as(A, `select sn1_status from public.case_list where request_id = 'SN-1'`)).rows[0].sn1_status === 'Cerrada'
})())

// ---------------------------------------------------------------------------
console.log('\n# 2. Cumplimiento SLA de Helpeople en lugar del vencimiento (migración 20261124000000)')
const s1 = await newCase('SLA-1', A); const s2 = await newCase('SLA-2', A); const s3 = await newCase('SLA-3', A)
await sudo(`update public.cases set due_at = now() - interval '10 days' where request_id in ('SLA-1','SLA-2','SLA-3')`)   // vencidos por fecha
await importSn1([{ request_id: 'SLA-1', order_status: 'Abierta', sla_compliance: 'Cumple' }, { request_id: 'SLA-2', order_status: 'Abierta', sla_compliance: 'No Cumple' }])
const sla = Object.fromEntries(((await as(A, `select request_id, sla_status from public.case_list where request_id like 'SLA-%'`)).rows ?? []).map((r) => [r.request_id, r.sla_status]))
check('la bandeja muestra el cumplimiento SLA de Base SN1: cumple, no cumple o sin dato', sla['SLA-1'] === 'cumple' && sla['SLA-2'] === 'no_cumple' && sla['SLA-3'] === 'sin_dato', JSON.stringify(sla))
const motivos = async (rid) => ((await as(L, `select reason_code from public.case_inconsistencies where request_id = $1`, [rid])).rows ?? []).map((r) => r.reason_code)
check('inconsistencias: solo el caso que NO cumple SLA y sigue abierto aparece por SLA; ninguno por vencimiento aunque su fecha pasó',
  (await motivos('SLA-2')).includes('sla_no_cumple') && !(await motivos('SLA-1')).includes('sla_no_cumple') && !(await motivos('SLA-3')).includes('sla_no_cumple')
  && ![...(await motivos('SLA-1')), ...(await motivos('SLA-2')), ...(await motivos('SLA-3'))].includes('vencido_abierto'))
await sudo(`update public.cases set status = 'Cerrado' where id = $1`, [s2])
check('un caso que no cumple SLA deja de ser inconsistencia por SLA al cerrarse', !(await motivos('SLA-2')).includes('sla_no_cumple'))
await sudo(`update public.cases set status = 'Asignado' where id = $1`, [s2])
const dm = (await rpc(L, 'dashboard_metrics', [null, null, null, null])).rows[0].r
check('el tablero cuenta los abiertos que cumplen / no cumplen SLA', dm.sla_cumple_open >= 1 && dm.sla_no_cumple_open >= 1 && dm.sla_sin_dato_open >= 1 && typeof dm.sla_pct === 'number', JSON.stringify([dm.sla_cumple_open, dm.sla_no_cumple_open, dm.sla_pct]))
void s1; void s3

console.log(failures === 0 ? `\nOK: ${total} comprobaciones correctas` : `\n${failures} de ${total} comprobaciones fallaron`)
await db.close()
process.exit(failures === 0 ? 0 : 1)
