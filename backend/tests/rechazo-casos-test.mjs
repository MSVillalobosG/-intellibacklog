// Prueba local de la corrección controlada (migración 20261125000000_rechazo_de_casos.sql: el analista rechaza casos que no son suyos) en PostgreSQL WASM (PGlite)
// con auth.uid() simulado: el rechazado desaparece para todos menos para el analista que lo rechazó.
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
console.log('\n# 1. Rechazar un caso que no es del analista')
const r1 = await newCase('RZ-1', A)
const r2 = await newCase('RZ-2', A)
const r3 = await newCase('RZ-3', B)
let r = await rpc(A, 'reject_case', [r1, 'abc'])
check('el rechazo exige un motivo de al menos 5 caracteres', /mínimo 5/.test(r.error ?? ''), r.error)
r = await rpc(A, 'reject_case', [r3, 'No es de mi equipo'])
check('un analista no puede rechazar el caso de otro', /no es tuyo/.test(r.error ?? ''), r.error)
r = await rpc(L, 'reject_case', [r1, 'No es de N2 en absoluto'])
check('el líder no rechaza (lo hace el analista dueño)', Boolean(r.error), r.error)
r = await rpc(A, 'reject_case', [r1, 'Le corresponde a Infraestructura'])
check('el analista dueño rechaza su caso abierto', !r.error, r.error)
const fila = (await sudo(`select status, voided_at, rejected_at, rejected_by, reject_reason from public.cases where id = $1`, [r1])).rows[0]
check('queda anulado y marcado como rechazado, con quién y por qué', fila.status === 'Anulado' && fila.voided_at && fila.rejected_at && fila.rejected_by === A && fila.reject_reason === 'Le corresponde a Infraestructura')
check('queda en el historial como «Caso rechazado» con el motivo', (await sudo(`select 1 from public.case_audit_log where case_id = $1 and event_type = 'CASE_REJECTED' and description like 'Caso rechazado: Le corresponde%'`, [r1])).rows.length === 1)
check('no se puede rechazar dos veces', /ya no está abierto/.test((await rpc(A, 'reject_case', [r1, 'Otra vez el motivo'])).error ?? ''))

console.log('\n# 2. El rechazado desaparece para todos menos para el analista')
const abiertos = ['Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado']
check('sale de las bandejas del analista (ningún estado abierto)', ((await as(A, `select request_id from public.case_list where status = any($1)`, [abiertos])).rows ?? []).every((x) => x.request_id !== 'RZ-1'))
check('el analista lo ve en su lista de rechazados', ((await as(A, `select request_id from public.cases where rejected_at is not null and rejected_by = $1`, [A])).rows ?? []).some((x) => x.request_id === 'RZ-1'))
for (const [nombre, sql] of [
  ['casos', `select 1 from public.cases where request_id = 'RZ-1'`],
  ['bandeja del equipo', `select 1 from public.case_list where request_id = 'RZ-1'`],
  ['vista completa y exportación', `select 1 from public.case_full where request_id = 'RZ-1'`],
  ['inconsistencias', `select 1 from public.case_inconsistencies where request_id = 'RZ-1'`],
  ['cruce con Base SN1', `select 1 from public.sn1_cruce where request_id = 'RZ-1'`],
  ['historial y trazabilidad del equipo', `select 1 from public.case_audit_log where case_id = '${r1}'`],
  ['gestión del caso', `select 1 from public.case_management where case_id = '${r1}'`],
]) check(`el líder no lo ve en ${nombre}`, ((await as(L, sql)).rows ?? []).length === 0)
check('el administrador tampoco lo ve', ((await as(D, `select 1 from public.cases where request_id = 'RZ-1'`)).rows ?? []).length === 0)
check('otro analista tampoco lo ve', ((await as(B, `select 1 from public.cases where request_id = 'RZ-1'`)).rows ?? []).length === 0)
const antes = (await rpc(L, 'dashboard_metrics', [null, null, null, null])).rows[0].r.open
check('no cuenta en las métricas del tablero (los otros casos sí)', antes >= 2 && !(await as(L, `select 1 from public.cases where id = $1`, [r1])).rows.length)

console.log('\n# 3. Restaurar (si el analista se equivocó)')
check('el líder no puede restaurarlo', Boolean((await rpc(L, 'restore_rejected_case', [r1])).error))
check('otro analista no puede restaurarlo', Boolean((await rpc(B, 'restore_rejected_case', [r1])).error))
r = await rpc(A, 'restore_rejected_case', [r1])
check('el analista que lo rechazó lo restaura', !r.error, r.error)
const vuelta = (await sudo(`select status, voided_at, rejected_at from public.cases where id = $1`, [r1])).rows[0]
check('vuelve abierto a sus bandejas y deja de estar anulado y rechazado', vuelta.status === 'Asignado' && vuelta.voided_at === null && vuelta.rejected_at === null, JSON.stringify(vuelta))
check('el líder lo vuelve a ver', ((await as(L, `select 1 from public.case_list where request_id = 'RZ-1'`)).rows ?? []).length === 1)
check('la restauración queda en el historial', (await sudo(`select 1 from public.case_audit_log where case_id = $1 and event_type = 'CASE_RESTORED'`, [r1])).rows.length === 1)
check('un caso cerrado no se rechaza', await (async () => {
  await sudo(`update public.cases set status = 'Cerrado' where id = $1`, [r2])
  return /ya no está abierto/.test((await rpc(A, 'reject_case', [r2, 'Ya estaba cerrado'])).error ?? '')
})())

console.log(failures === 0 ? `\nOK: ${total} comprobaciones correctas` : `\n${failures} de ${total} comprobaciones fallaron`)
await db.close()
process.exit(failures === 0 ? 0 : 1)
