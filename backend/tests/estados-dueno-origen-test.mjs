// Prueba local de la corrección controlada (migración 20261113000000_estados_y_dueno_de_origen.sql) en PostgreSQL WASM (PGlite)
// con auth.uid() simulado: estados separados, dueño de origen vs analista asignado, fechas y campos calculados, RLS e historial.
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
console.log('\n# 1. ESTADO CASO y ESTADO son datos distintos')
const e1 = await newCase('ES-1')
await importSn1([{ request_id: 'ES-1', order_status: 'Abierta', helpeople_status: 'abierta', filed_by: 'USUARIO-RADICA-X', responsible_user: 'resp-1', responsible_name: 'Responsable de la OT',
  started_at: '2026-10-30T07:00:00-05:00', due_at: '2026-12-01T10:00:00-05:00', closed_at: '2026-11-05T10:00:00-05:00', sla_compliance: 'Cumple' }])
await sudo(`update public.case_management set case_status = 'Suspendida' where case_id = $1`, [e1])   // cambio aparte de ESTADO CASO
let f = await full(L, 'ES-1')
check('case_full entrega ESTADO CASO (case_status) y ESTADO (order_status de SN1) por separado, sin mezclarlos', f.helpeople_status === 'Suspendida' && f.helpeople_order_status === 'Abierta', JSON.stringify([f.helpeople_status, f.helpeople_order_status]))
const e2 = await newCase('ES-2')
await sudo(`update public.case_management set case_status = 'Abierta' where case_id = $1`, [e2])
f = await full(L, 'ES-2')
check('un caso sin fila en Base SN1 no toma el ESTADO CASO como ESTADO (sin COALESCE): queda vacío', f.helpeople_status === 'Abierta' && f.helpeople_order_status === null)
f = await full(A, 'ES-1')
check('el analista dueño ve el ESTADO de SN1 de su caso (solo lectura), distinto de ESTADO CASO', f?.helpeople_order_status === 'Abierta' && f.helpeople_status === 'Suspendida')
check('el analista lee la fila de SN1 de su caso por helpeople_requests', ((await as(A, `select order_status from public.helpeople_requests where request_id = 'ES-1'`)).rows ?? []).length === 1)
check('otro analista no ve la fila de SN1 de un caso ajeno', ((await as(B, `select 1 from public.helpeople_requests where request_id = 'ES-1'`)).rows ?? []).length === 0 && !(await full(B, 'ES-1')))
check('el analista solo ve las filas de SN1 de sus casos (no todo el reporte)', await (async () => {
  await importSn1([{ request_id: 'SOLO-SN1', order_status: 'Abierta' }])
  return ((await as(A, `select request_id from public.helpeople_requests`)).rows ?? []).every((r) => ['ES-1', 'ES-2', 'ES-3'].includes(r.request_id))
})())
check('el analista no puede insertar, modificar ni borrar datos de SN1', Boolean((await as(A, `insert into public.helpeople_requests (request_id, order_status) values ('NUEVA','Abierta')`)).error)
  && ((await as(A, `update public.helpeople_requests set order_status = 'Cerrada' where request_id = 'ES-1'`)).rows ?? []).length === 0
  && (await sudo(`select order_status from public.helpeople_requests where request_id = 'ES-1'`)).rows[0].order_status === 'Abierta'
  && ((await as(A, `delete from public.helpeople_requests where request_id = 'ES-1' returning 1`)).rows ?? []).length === 0)
check('el analista no puede cambiar el vencimiento ni el SLA de SN1 del caso (privilegios por columna)', Boolean((await as(A, `update public.cases set due_at = now() where id = $1`, [e1])).error) && Boolean((await as(A, `update public.cases set sla_met = true where id = $1`, [e1])).error))
check('el administrador no ve casos ni datos de SN1', ((await as(D, `select 1 from public.case_full`)).rows ?? []).length === 0 && ((await as(D, `select 1 from public.helpeople_requests`)).rows ?? []).length === 0)

// ---------------------------------------------------------------------------
console.log('\n# 2. Dueño de origen y analista N2 asignado')
f = await full(L, 'ES-1')
check('el dueño de origen de SN1 (USUARIO RADICA) y el analista asignado son datos separados', f.sn1_filed_by === 'USUARIO-RADICA-X' && f.owner_name === 'Analista A' && f.owner_id === A)
await importSn1([{ request_id: 'ES-1', order_status: 'Abierta', filed_by: 'OTRO-USUARIO-RADICA' }])
f = await full(L, 'ES-1')
check('un nuevo reporte actualiza el dato de origen pero nunca sobrescribe al analista asignado', f.sn1_filed_by === 'OTRO-USUARIO-RADICA' && f.owner_id === A)
let r = await as(L, `update public.cases set owner_id = $2 where id = $1`, [e1, B])
check('el líder reasigna a un analista activo del área', !r.error, r.error)
const open = (await sudo(`select assigned_to from public.case_assignments where case_id = $1 and unassigned_at is null`, [e1])).rows
check('queda una sola asignación vigente (la nueva) y la anterior se cierra', open.length === 1 && open[0].assigned_to === B
  && (await sudo(`select count(*)::int n from public.case_assignments where case_id = $1 and unassigned_at is not null`, [e1])).rows[0].n === 1)
check('la reasignación queda en el historial', (await sudo(`select event_type from public.case_audit_log where case_id = $1 order by id`, [e1])).rows.some((x) => x.event_type === 'REASSIGNED'))
for (const [nombre, id] of [['un líder', L], ['un administrador', D], ['un analista inactivo', I], ['un analista de otra área', X]]) {
  r = await as(L, `update public.cases set owner_id = $2 where id = $1`, [e1, id])
  check(`no se puede asignar un caso a ${nombre}`, /analista N2 activo del área/.test(r.error ?? ''), r.error ?? 'se permitió')
}
check('tampoco al crear un caso a mano', /analista N2 activo del área/.test((await as(L, `insert into public.cases (request_id, application, owner_id) values ('ES-X','APP ALFA',$1)`, [L])).error ?? ''))
check('el responsable del caso no cambió tras los intentos rechazados', (await sudo(`select owner_id from public.cases where id = $1`, [e1])).rows[0].owner_id === B)
check('el analista no puede reasignar', Boolean((await as(B, `update public.cases set owner_id = $2 where id = $1`, [e1, A])).error))
check('un caso puede quedar sin responsable (desasignar)', !(await as(L, `update public.cases set owner_id = null where id = $1`, [e1])).error)
// correo: el nombre del saludo se conserva aparte y el servidor no pasa por la validación de usuario
const ingest = async (id, req, name) => (await sudo(`select public.ingest_assignment_email($1, now(), $2, $3, null, null, $4, null, 'Solicitante de prueba', null, null, 'Descripción de prueba', 'Asunto de prueba') as r`,
  [id, `Asignación de Servicio No. ${req}`, req, name])).rows[0].r
let mail = await ingest('mail-1', 'ES-M1', 'ANALISTA   a')
let m1 = (await sudo(`select owner_id, email_owner_name, legacy_owner from public.cases where request_id = 'ES-M1'`)).rows[0]
check('correo: el analista del saludo se asigna y el nombre del saludo se conserva en email_owner_name', mail.assigned === true && m1.owner_id === A && m1.email_owner_name === 'ANALISTA a')   // el nombre se guarda con los espacios colapsados
check('correo: legacy_owner (dueño del Excel histórico) no se toca', m1.legacy_owner === null)
mail = await ingest('mail-2', 'ES-M2', 'Persona Sin Perfil')
m1 = (await sudo(`select owner_id, email_owner_name, legacy_owner from public.cases where request_id = 'ES-M2'`)).rows[0]
check('correo: sin coincidencia el caso queda sin analista, con el nombre del saludo para revisión', mail.assigned === false && m1.owner_id === null && m1.email_owner_name === 'Persona Sin Perfil' && m1.legacy_owner === null)
r = await as(L, `update public.cases set owner_id = $1 where request_id = 'ES-M2'`, [A])
const m2 = (await sudo(`select email_owner_name, owner_id from public.cases where request_id = 'ES-M2'`)).rows[0]
check('el líder asigna a mano un caso de correo sin analista y el nombre del correo se conserva como dato de origen', !r.error && m2.owner_id === A && m2.email_owner_name === 'Persona Sin Perfil', r.error)

// ---------------------------------------------------------------------------
console.log('\n# 3. Fechas y tiempos: recepción real de N2, inicio de ORS de SN1 y cierres')
const recibido = '2026-11-01T08:00:00-05:00'
await ingest('mail-3', 'ES-F1', 'Analista A')
await sudo(`update public.cases set received_at = $1 where request_id = 'ES-F1'`, [recibido])       // el correo llegó a esa hora
await sudo(`update public.case_management set received_by_n2_at = $1 where case_id = (select id from public.cases where request_id = 'ES-F1')`, [recibido])
await importSn1([{ request_id: 'ES-F1', application: 'APP ALFA', order_status: 'Abierta', started_at: '2026-10-30T07:00:00-05:00', closed_at: '2026-11-05T10:00:00-05:00', due_at: '2026-12-01T10:00:00-05:00', sla_compliance: 'Cumple' }])
f = await full(A, 'ES-F1')
check('la recepción real por N2 no se reemplaza con el inicio de ORS de SN1 al importar', String(new Date(f.received_by_n2_at).toISOString()) === new Date(recibido).toISOString())
check('el inicio de ORS y el cierre de la orden de SN1 se conservan como datos de origen distintos', new Date(f.sn1_started_at).toISOString() === new Date('2026-10-30T07:00:00-05:00').toISOString()
  && new Date(f.sn1_closed_at).toISOString() === new Date('2026-11-05T10:00:00-05:00').toISOString() && f.closed_at === null)
check('el cumplimiento de SLA y el vencimiento de SN1 se conservan en el caso', f.sla_met === true && f.sn1_sla_compliance === 'Cumple' && f.due_eff !== null)
const fid = f.id
const cerrar = async (id, user) => as(user, `update public.case_management set error_type = 'Error de Usuario', root_cause_id = $2, customer_affected = false, caused_outage = false,
  correction_applied = false, resolved_on_first_delivery = true, current_management_status = 'Cerrada' where case_id = $1`, [id, causeId])
r = await cerrar(fid, A)
check('el analista cierra el caso con los campos obligatorios', !r.error, r.error)
const cm = (await sudo(`select closed_at, solution_minutes, received_by_n2_at, first_response_by_n2_at from public.case_management where case_id = $1`, [fid])).rows[0]
const desdeRecepcion = Math.round((new Date(cm.closed_at) - new Date(cm.received_by_n2_at)) / 60000)
const desdeOrs = Math.round((new Date(cm.closed_at) - new Date('2026-10-30T07:00:00-05:00')) / 60000)
check('TIEMPO SOLUCIÓN se calcula desde la recepción real por N2 (minutos calendario), no desde el inicio de ORS', Number(cm.solution_minutes) === desdeRecepcion && Number(cm.solution_minutes) !== desdeOrs, JSON.stringify([cm.solution_minutes, desdeRecepcion, desdeOrs]))
check('FECHA CIERRE de N2 es distinta del cierre de la orden en SN1', new Date(cm.closed_at).toISOString() !== new Date('2026-11-05T10:00:00-05:00').toISOString())

const p1 = await newCase('ES-P1')
const fresp = async (id) => (await sudo(`select first_response_by_n2_at fr, last_managed_at lm from public.case_management where case_id = $1`, [id])).rows[0]
check('un caso nuevo no tiene primera respuesta ni última gestión', (await fresp(p1)).fr === null && (await fresp(p1)).lm === null)
await as(A, `update public.case_management set priority = null where case_id = $1`, [p1])
check('guardar sin ningún cambio real no registra primera respuesta', (await fresp(p1)).fr === null)
check('reasignar el caso no registra primera respuesta', await (async () => { await as(L, `update public.cases set owner_id = $2 where id = $1`, [p1, B]); await as(L, `update public.cases set owner_id = $2 where id = $1`, [p1, A]); return (await fresp(p1)).fr === null })())
await as(A, `select public.add_case_note($1, 'Primera novedad')`, [p1])
const primera = (await fresp(p1)).fr
check('la primera novedad real registra la primera respuesta', primera !== null)
await as(A, `update public.case_management set error_type = 'Error de Usuario' where case_id = $1`, [p1])
await as(A, `select public.add_case_note($1, 'Segunda novedad')`, [p1])
check('las gestiones posteriores nunca sobrescriben la primera respuesta', String((await fresp(p1)).fr) === String(primera))
check('ni el analista ni el líder pueden escribir la primera respuesta, las fechas calculadas, el proveedor ni N3 (privilegios por columna)', await (async () => {
    for (const c of ['first_response_by_n2_at', 'received_by_n2_at', 'last_managed_at', 'closed_at', 'solution_minutes', 'escalated_to_n3_at', 'last_provider_response_at', 'provider_name', 'escalated_to_n3']) {
      const v = c.endsWith('_at') ? 'now()' : (c === 'solution_minutes' ? '5' : (c === 'escalated_to_n3' ? 'true' : `'x'`))
      if (!(await as(A, `update public.case_management set ${c} = ${v} where case_id = $1`, [p1])).error) return false
      if (!(await as(L, `update public.case_management set ${c} = ${v} where case_id = $1`, [p1])).error) return false
    }
    return true
  })())

// ---------------------------------------------------------------------------
console.log('\n# 4. Historial inmutable y permisos')
check('el historial no se puede modificar ni borrar, ni como usuario ni como servidor', Boolean((await as(L, `update public.case_audit_log set description = 'x'`)).error)
  && Boolean((await as(L, `delete from public.case_audit_log`)).error) && await db.query(`update public.case_audit_log set description = 'x'`).then(() => false, () => true)
  && await db.query(`delete from public.case_audit_log`).then(() => false, () => true))
check('el analista solo ve sus propios casos en case_full; el líder ve los del área', ((await as(B, `select request_id from public.case_full where owner_id <> $1`, [B])).rows ?? []).length === 0
  && ((await as(L, `select count(*)::int n from public.case_full`)).rows[0].n) > 0)
check('un analista no puede crear casos ni asignarlos', Boolean((await as(A, `insert into public.cases (request_id, application, owner_id) values ('ES-NA','APP ALFA',$1)`, [A])).error))

// ---------------------------------------------------------------------------
console.log('\n# 5. Primera respuesta N2: solo el analista asignado, una sola vez')
const L2 = '00000000-0000-0000-0000-0000000000a1'   // líder de otra área
await sudo(`insert into auth.users values ($1, 'lider-otra@example.test')`, [L2])
await sudo(`insert into public.profiles (id, username, full_name, email, area_id) values ($1, 'lider-otra', 'Líder Otra Área', 'lider-otra@example.test', (select id from public.areas where code = 'OTRA'))`, [L2])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'LEADER_N2'`, [L2])
const g1 = await newCase('FR-1', A)
check('las actuaciones del líder no cuentan como primera respuesta (cambio de gestión y novedad)', await (async () => {
  await as(L, `update public.case_management set priority = 'Baja' where case_id = $1`, [g1])
  await as(L, `select public.add_case_note($1, 'Nota del líder')`, [g1])
  return (await fresp(g1)).fr === null && (await fresp(g1)).lm !== null
})())
check('otro analista no puede actuar sobre el caso y tampoco cuenta', ((await as(B, `update public.case_management set priority = 'Media' where case_id = $1 returning 1`, [g1])).rows ?? []).length === 0 && (await fresp(g1)).fr === null)
check('un cambio hecho por el servidor (sin usuario) no cuenta', await (async () => { await sudo(`update public.case_management set priority = 'Alta' where case_id = $1`, [g1]); return (await fresp(g1)).fr === null })())
check('las importaciones de SN1 no cuentan', await (async () => { await importSn1([{ request_id: 'FR-1', order_status: 'Abierta', due_at: '2026-12-03T10:00:00-05:00' }]); return (await fresp(g1)).fr === null })())
await as(A, `select public.add_case_note($1, 'Primera gestión del analista')`, [g1])
const t1 = (await fresp(g1)).fr
check('el primer cambio real del analista asignado fija la primera respuesta', t1 !== null)
await as(L, `update public.case_management set priority = 'Media' where case_id = $1`, [g1])
await as(A, `update public.case_management set error_type = 'Error de Usuario' where case_id = $1`, [g1])
check('actuaciones posteriores (del analista o del líder) no la sobrescriben', String((await fresp(g1)).fr) === String(t1))
const g2 = await newCase('FR-2', A)
await as(L, `update public.cases set owner_id = $2 where id = $1`, [g2, B])
check('reasignar no cuenta; después solo cuenta el analista actualmente asignado', await (async () => {
  const sinCambio = (await fresp(g2)).fr === null
  const aViejo = ((await as(A, `update public.case_management set priority = 'Alta' where case_id = $1 returning 1`, [g2])).rows ?? []).length === 0   // A ya no es el dueño
  const aun = (await fresp(g2)).fr === null
  await as(B, `update public.case_management set priority = 'Alta' where case_id = $1`, [g2])
  return sinCambio && aViejo && aun && (await fresp(g2)).fr !== null
})())
const g3 = await newCase('FR-3', A)
await as(A, `update public.case_management set priority = 'Alta' where case_id = $1`, [g3])
const t3 = (await fresp(g3)).fr
await as(L, `update public.cases set owner_id = $2 where id = $1`, [g3, B])
await as(B, `update public.case_management set priority = 'Baja' where case_id = $1`, [g3])
check('tras una reasignación, la fecha ya registrada se conserva', t3 !== null && String((await fresp(g3)).fr) === String(t3))
check('nadie puede escribir la primera respuesta directamente', Boolean((await as(A, `update public.case_management set first_response_by_n2_at = now() where case_id = $1`, [await newCase('FR-4', A)])).error)
  && Boolean((await as(L, `update public.case_management set first_response_by_n2_at = now() where case_id = $1`, [g1])).error))

// ---------------------------------------------------------------------------
console.log('\n# 6. ESTADO CASO lo gestiona N2; ESTADO de SN1 permanece de solo lectura')
const h1 = await newCase('HC-1', A)
await importSn1([{ request_id: 'HC-1', order_status: 'Abierta', due_at: '2026-12-04T10:00:00-05:00', sla_compliance: 'Cumple' }])
r = await as(A, `update public.case_management set case_status = 'suspendida' where case_id = $1 returning case_status`, [h1])
check('el analista dueño edita ESTADO CASO y se normaliza al catálogo vigente', !r.error && r.rows[0].case_status === 'Suspendida', r.error)
check('un estado fuera del catálogo se rechaza', /Estado del caso no válido/.test((await as(A, `update public.case_management set case_status = 'Inventado' where case_id = $1`, [h1])).error ?? ''))
check('el cambio queda auditado como «Estado del caso» y no como importación', await (async () => {
  const e = (await sudo(`select event_type, field_label, new_value, actor_name from public.case_audit_log where case_id = $1 and field = 'case_status' order by id desc limit 1`, [h1])).rows[0]
  return e && e.event_type === 'MANAGEMENT_UPDATED' && e.field_label === 'Estado del caso' && e.new_value === 'Suspendida' && e.actor_name === 'Analista A'
})())
check('otro analista no puede cambiar ESTADO CASO de un caso ajeno', ((await as(B, `update public.case_management set case_status = 'Abierta' where case_id = $1 returning 1`, [h1])).rows ?? []).length === 0)
await importSn1([{ request_id: 'HC-1', order_status: 'Cerrada', due_at: '2026-12-09T10:00:00-05:00', sla_compliance: 'No cumple' }])
f = await full(A, 'HC-1')
check('una importación posterior de SN1 NO sobrescribe ESTADO CASO', f.helpeople_status === 'Suspendida')
check('esa importación sí actualiza ESTADO de SN1, el vencimiento y el SLA, sin mezclarlos con ESTADO CASO', f.helpeople_order_status === 'Cerrada' && f.sla_met === false && new Date(f.due_eff).toISOString() === new Date('2026-12-09T10:00:00-05:00').toISOString())
check('el analista sigue sin poder escribir el ESTADO de SN1', ((await as(A, `update public.helpeople_requests set order_status = 'Abierta' where request_id = 'HC-1' returning 1`)).rows ?? []).length === 0
  && (await sudo(`select order_status from public.helpeople_requests where request_id = 'HC-1'`)).rows[0].order_status === 'Cerrada')
check('al crear un caso desde el reporte (modo «crear») el estado de SN1 se siembra una sola vez', await (async () => {
  await sudo(`update public.app_parameters set value = 'crear' where key = 'helpeople_unregistered_mode'`)
  await importSn1([{ request_id: 'HC-NUEVO', application: 'APP ALFA', filed_by: 'user-a', order_status: 'Aceptada', service: 'Servicio de prueba' }])
  const sembrado = (await sudo(`select m.case_status from public.cases c join public.case_management m on m.case_id = c.id where c.request_id = 'HC-NUEVO'`)).rows[0]?.case_status === 'Aceptada'
  await as(A, `update public.case_management set case_status = 'Abierta' where case_id = (select id from public.cases where request_id = 'HC-NUEVO')`)
  await importSn1([{ request_id: 'HC-NUEVO', order_status: 'Cerrada' }])
  await sudo(`update public.app_parameters set value = 'sin_registrar' where key = 'helpeople_unregistered_mode'`)
  return sembrado && (await sudo(`select m.case_status from public.cases c join public.case_management m on m.case_id = c.id where c.request_id = 'HC-NUEVO'`)).rows[0].case_status === 'Abierta'
})())
const cerrado = await newCase('HC-2', A)
await cerrar(cerrado, A)
check('en un caso cerrado el analista ya no edita ESTADO CASO; el líder sí', ((await as(A, `update public.case_management set case_status = 'Abierta' where case_id = $1 returning 1`, [cerrado])).rows ?? []).length === 0
  && !(await as(L, `update public.case_management set case_status = 'Cerrada' where case_id = $1`, [cerrado])).error)
check('el resto de los estados conserva su significado: cambiar ESTADO CASO no toca el estado de gestión ni el de la lista', await (async () => {
  const h3 = await newCase('HC-3', A); await as(A, `update public.case_management set current_management_status = 'Diagnostico SN2' where case_id = $1`, [h3])
  const u = await as(A, `update public.case_management set case_status = 'Cerrada' where case_id = $1`, [h3])
  const x = (await sudo(`select m.case_status, m.current_management_status, c.status from public.cases c join public.case_management m on m.case_id = c.id where c.id = $1`, [h3])).rows[0]
  return !u.error && x.case_status === 'Cerrada' && x.current_management_status === 'Diagnostico SN2' && x.status === 'En gestión'
})())
check('la bandeja de inconsistencias compara con el ESTADO de SN1, no con el ESTADO CASO gestionado', await (async () => {
  const h4 = await newCase('HC-4', A)
  await importSn1([{ request_id: 'HC-4', order_status: 'Abierta' }])
  await cerrar(h4, A)
  const marca = await as(L, `update public.case_management set case_status = 'Cerrada' where case_id = $1`, [h4])   // N2 lo marca Cerrada, pero SN1 dice Abierta
  if (marca.error || (await sudo(`select case_status from public.case_management where case_id = $1`, [h4])).rows[0].case_status !== 'Cerrada') return false
  const razones = ((await as(L, `select reason_code, helpeople_status from public.case_inconsistencies where request_id = 'HC-4'`)).rows ?? [])
  return razones.some((x) => x.reason_code === 'cerrado_helpeople_abierto' && x.helpeople_status === 'Abierta')
})())
check('sin fila en SN1 la inconsistencia usa el estado guardado (casos migrados)', await (async () => {
  const h5 = await newCase('HC-5', A)
  await sudo(`update public.case_management set case_status = 'Cerrada' where case_id = $1`, [h5])
  return ((await as(L, `select reason_code from public.case_inconsistencies where request_id = 'HC-5'`)).rows ?? []).some((x) => x.reason_code === 'abierto_helpeople_cerrado')
})())

// ---------------------------------------------------------------------------
console.log('\n# 7. Minutos de indisponibilidad: se conservan y no se exigen si la respuesta es No')
const o1 = await newCase('IN-1', A)
await as(A, `update public.case_management set caused_outage = true, outage_minutes = 45 where case_id = $1`, [o1])
await as(A, `update public.case_management set caused_outage = false where case_id = $1`, [o1])
const om = async (id) => (await sudo(`select caused_outage, outage_minutes from public.case_management where case_id = $1`, [id])).rows[0]
check('al cambiar a «No» se conserva el valor histórico de minutos', (await om(o1)).caused_outage === false && Number((await om(o1)).outage_minutes) === 45)
r = await as(A, `update public.case_management set error_type = 'Error de Usuario', root_cause_id = $2, customer_affected = false, correction_applied = false,
  resolved_on_first_delivery = true, current_management_status = 'Cerrada' where case_id = $1`, [o1, causeId])
check('el cierre con respuesta «No» no exige minutos y los conserva', !r.error && Number((await om(o1)).outage_minutes) === 45, r.error)
const o2 = await newCase('IN-2', A)
r = await as(A, `update public.case_management set caused_outage = false, error_type = 'Error de Usuario', root_cause_id = $2, customer_affected = false, correction_applied = false,
  resolved_on_first_delivery = true, current_management_status = 'Cerrada' where case_id = $1`, [o2, causeId])
check('el cierre con «No» y sin minutos es válido', !r.error, r.error)
const o3 = await newCase('IN-3', A)
r = await as(A, `update public.case_management set caused_outage = true, error_type = 'Error de Usuario', root_cause_id = $2, customer_affected = false, correction_applied = false,
  resolved_on_first_delivery = true, current_management_status = 'Cerrada' where case_id = $1`, [o3, causeId])
check('con respuesta «Sí» los minutos siguen siendo obligatorios para cerrar', /minutos de indisponibilidad/.test(r.error ?? ''), r.error ?? 'se permitió')
check('los minutos no pueden ser negativos', Boolean((await as(A, `update public.case_management set outage_minutes = -5 where case_id = $1`, [await newCase('IN-4', A)])).error))

// ---------------------------------------------------------------------------
console.log('\n# 8. Seguridad: SN1 de casos propios y ajenos, responsables y migración 20261113')
check('un líder de otra área no ve casos, SN1 ni inconsistencias de esta área', ((await as(L2, `select 1 from public.helpeople_requests`)).rows ?? []).length === 0
  && ((await as(L2, `select 1 from public.case_full`)).rows ?? []).length === 0 && ((await as(L2, `select 1 from public.case_inconsistencies`)).rows ?? []).length === 0)
check('el analista A ve el SN1 solo de sus casos y B solo de los suyos', await (async () => {
  const a = ((await as(A, `select request_id from public.helpeople_requests`)).rows ?? []).map((x) => x.request_id)
  const b = ((await as(B, `select request_id from public.helpeople_requests`)).rows ?? []).map((x) => x.request_id)
  const duenos = (await sudo(`select request_id, owner_id from public.cases`)).rows
  return a.length > 0 && a.every((id) => duenos.find((d) => d.request_id === id)?.owner_id === A) && b.every((id) => duenos.find((d) => d.request_id === id)?.owner_id === B)
})())
check('las operaciones del servidor no se bloquean por la validación del responsable (correo e importación)', await (async () => {
  const m = await ingest('mail-s1', 'SEG-M1', 'Analista B')
  await sudo(`update public.app_parameters set value = 'crear' where key = 'helpeople_unregistered_mode'`)
  const i = await importSn1([{ request_id: 'SEG-I1', application: 'APP ALFA', filed_by: 'user-b', order_status: 'Abierta', service: 'Servicio' }])
  await sudo(`update public.app_parameters set value = 'sin_registrar' where key = 'helpeople_unregistered_mode'`)
  return m.assigned === true && i.created === 1 && (await sudo(`select owner_id from public.cases where request_id = 'SEG-I1'`)).rows[0].owner_id === B
})())
check('la migración 20261113 no borra ni reescribe datos históricos: solo mueve el nombre del correo y recupera el del correo procesado', await (async () => {
  const sql = readFileSync(path.join(dir, '../supabase/migrations/20261113000000_estados_y_dueno_de_origen.sql'), 'utf8')
  const updates = [...sql.matchAll(/^update public\.cases[\s\S]*?;$/gm)].map((x) => x[0])
  if (updates.length !== 2) return false
  await sudo(`insert into public.cases (request_id, application, owner_id, origin, legacy_owner) values ('BF-1','APP ALFA',null,'correo','Nombre del saludo')`)
  await sudo(`insert into public.cases (request_id, application, owner_id, origin, legacy_owner, import_bypass) values ('BF-2','APP ALFA',null,'migracion','Dueño del Excel',true)`)
  await sudo(`insert into public.cases (request_id, application, owner_id, origin) values ('BF-3','APP ALFA',null,'correo')`)
  await sudo(`insert into public.processed_emails (message_id, status, case_id, payload) select 'bf-3', 'creado', id, '{"owner_name":"Nombre recuperado"}'::jsonb from public.cases where request_id = 'BF-3'`)
  const antes = (await sudo(`select count(*)::int n from public.cases`)).rows[0].n
  for (const u of updates) await sudo(u)
  const x = Object.fromEntries((await sudo(`select request_id, legacy_owner, email_owner_name from public.cases where request_id like 'BF-%'`)).rows.map((row) => [row.request_id, row]))
  return (await sudo(`select count(*)::int n from public.cases`)).rows[0].n === antes
    && x['BF-1'].email_owner_name === 'Nombre del saludo' && x['BF-1'].legacy_owner === null     // el nombre se movió, no se perdió
    && x['BF-2'].legacy_owner === 'Dueño del Excel' && x['BF-2'].email_owner_name === null        // el histórico migrado no se toca
    && x['BF-3'].email_owner_name === 'Nombre recuperado'                                          // se recupera del correo procesado
})())

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
