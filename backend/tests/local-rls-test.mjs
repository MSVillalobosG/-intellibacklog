// Prueba local de las migraciones (esquema, RLS, triggers, reglas de negocio y auditoría) con PostgreSQL en WASM.
// Uso:  pnpm install  &&  pnpm test:db      (desde la raíz del repositorio)
// Simula auth.uid() con el claim `request.jwt.claim.sub`. NO sustituye una prueba en un proyecto Supabase real.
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
const migrations = readdirSync(path.join(dir, '../supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
for (const file of migrations) await db.exec(readFileSync(path.join(dir, '../supabase/migrations', file), 'utf8'))
console.log(`Migraciones aplicadas: ${migrations.join(', ')}`)

const U = { A: '00000000-0000-0000-0000-00000000000a', B: '00000000-0000-0000-0000-00000000000b', L: '00000000-0000-0000-0000-00000000000c', D: '00000000-0000-0000-0000-00000000000d' }
const names = { A: 'Analista A', B: 'Analista B', L: 'Líder L', D: 'Admin D' }
const roleOf = { A: 'ANALYST_N2', B: 'ANALYST_N2', L: 'LEADER_N2', D: 'ADMIN' }
for (const k of Object.keys(U)) {
  await db.query(`insert into auth.users values ($1, $2)`, [U[k], `${k}@example.test`])
  await db.query(`insert into public.profiles (id, username, full_name, email) values ($1, $2, $3, $4)`, [U[k], `user-${k.toLowerCase()}`, names[k], `${k}@example.test`])
  await db.query(`insert into public.user_roles select $1, id from public.roles where code = $2`, [U[k], roleOf[k]])
}

async function as(user, sql, params = []) {
  await db.exec(`set role ${user === 'anon' ? 'anon' : 'authenticated'}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user === 'anon' ? '' : U[user]])
  try { return { res: await db.query(sql, params) } } catch (error) { return { error: error.message } } finally { await db.exec('reset role') }
}
// Sesión de servidor: sin usuario autenticado (auth.uid() nulo), como el propietario de la base o service_role.
const sudo = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claim.sub', '', false)`); return db.query(sql, params) }
const rowsOf = (r) => r.res?.rows ?? []

// Catálogo ficticio de prueba (la carga real del catálogo es la Fase 2).
await sudo(`insert into public.providers (name) values ('PROVEEDOR UNO')`)
await sudo(`insert into public.applications (name, provider_id) values ('APP ALFA', (select id from public.providers where name='PROVEEDOR UNO')), ('APP BETA', null)`)
await sudo(`insert into public.application_aliases (alias, application_id) select 'App-Alfa', id from public.applications where name='APP ALFA'`)
await sudo(`insert into public.root_cause_catalog (application_id, code, group_name, final_cause)
  select id, 'AL1', 'Tecnológico', 'Falla de aplicación - error de prueba' from public.applications where name='APP ALFA'`)
await sudo(`insert into public.root_cause_catalog (application_id, code, group_name, final_cause)
  select id, 'BE1', 'No tecnológico', 'Error de usuario - causa de prueba' from public.applications where name='APP BETA'`)
const rc = async (code) => (await sudo(`select id from public.root_cause_catalog where code=$1`, [code])).rows[0].id

// ---------------------------------------------------------------------------
console.log('\n# 1. Creación, unicidad y catálogo de aplicaciones')
let r = await as('L', `insert into public.cases (request_id, subject, application, owner_id, received_at) values ('  T-001 ','Asunto de prueba','app-alfa',$1, now() - interval '2 hours') returning id, request_id, application, application_id, origin, status`, [U.A])
check('el líder crea y asigna un caso', !r.error, r.error)
const c = rowsOf(r)[0]
const caseId = c.id
check('el número de solicitud se normaliza (trim)', c.request_id === 'T-001')
check('la aplicación se resuelve por alias y queda el nombre oficial con su id', c.application === 'APP ALFA' && c.application_id)
check('origen manual por defecto y estado Asignado', c.origin === 'manual' && c.status === 'Asignado')
const audit = async (id = caseId) => (await sudo(`select event_type, field, old_value, new_value, actor_name, description, metadata from public.case_audit_log where case_id=$1 order by id`, [id])).rows
check('creación y asignación quedan en el historial', (await audit()).map((x) => x.event_type).join() === 'CASE_CREATED,ASSIGNED')
let m = (await sudo(`select received_by_n2_at, (select received_at from public.cases where id=$1) r from public.case_management where case_id=$1`, [caseId])).rows[0]
check('la fecha de recepción de la gestión sale del caso (calculada)', m.received_by_n2_at && String(m.received_by_n2_at) === String(m.r))
check('no se puede duplicar el número de solicitud', Boolean((await as('L', `insert into public.cases (request_id, application) values ('T-001','APP ALFA')`)).error))
check('una aplicación fuera del catálogo se rechaza', /no está en el catálogo/.test((await as('L', `insert into public.cases (request_id, application) values ('T-X','Inventada')`)).error ?? ''))
check('el líder no puede fijar origen ni marcar importación', Boolean((await as('L', `insert into public.cases (request_id, application, origin) values ('T-Y','APP ALFA','migracion')`)).error)
  && Boolean((await as('L', `insert into public.cases (request_id, application, import_bypass) values ('T-Z','APP ALFA',true)`)).error))
check('el analista no puede crear casos', Boolean((await as('A', `insert into public.cases (request_id, owner_id) values ('X',$1)`, [U.A])).error))

// ---------------------------------------------------------------------------
console.log('\n# 2. Visibilidad (RLS)')
const count = async (u, t = 'cases') => (await as(u, `select count(*)::int n from public.${t}`)).res?.rows[0].n
check('el analista A ve su caso', (await count('A')) === 1)
check('el analista B no ve el caso de A', (await count('B')) === 0)
check('el líder ve los casos del área', (await count('L')) === 1)
check('el administrador no ve casos', (await count('D')) === 0)
check('anon no puede leer casos', Boolean((await as('anon', 'select * from public.cases')).error))
check('B no ve la gestión ni el historial de A', (await count('B', 'case_management')) === 0 && (await count('B', 'case_audit_log')) === 0)
check('A ve el historial de su caso', (await count('A', 'case_audit_log')) === 2)
check('el administrador no ve gestión ni historial', (await count('D', 'case_management')) === 0 && (await count('D', 'case_audit_log')) === 0)

// ---------------------------------------------------------------------------
console.log('\n# 3. Gestión: quién edita y qué calcula la base')
r = await as('B', `update public.case_management set priority='Alta' where case_id=$1 returning case_id`, [caseId])
check('B no edita la gestión de A', !r.error && rowsOf(r).length === 0, r.error)
r = await as('A', `update public.case_management set priority='Alta', current_management_status='diagnostico sn2' where case_id=$1 returning current_management_status, management_status_id, last_managed_at, first_response_by_n2_at, updated_by`, [caseId])
check('A actualiza su gestión', !r.error && rowsOf(r).length === 1, r.error)
check('el estado se normaliza al nombre oficial y guarda su id', rowsOf(r)[0].current_management_status === 'Diagnostico SN2' && rowsOf(r)[0].management_status_id)
check('last_managed_at y updated_by los fija la base (auth.uid)', rowsOf(r)[0].last_managed_at && rowsOf(r)[0].updated_by === U.A)
check('la primera respuesta SN2 se fija sola en el primer cambio de un usuario', rowsOf(r)[0].first_response_by_n2_at)
check('el estado de la lista del caso sigue al de gestión', (await sudo(`select status from public.cases where id=$1`, [caseId])).rows[0].status === 'En gestión')
let ev = (await audit()).slice(2)
check('un evento por campo cambiado con el actor autenticado', ev.length === 2 && ev.every((x) => x.actor_name === 'Analista A'), JSON.stringify(ev))
check('STATUS_CHANGED y PRIORITY_CHANGED con valores anterior y nuevo',
  ev.some((x) => x.event_type === 'STATUS_CHANGED' && x.new_value === 'Diagnostico SN2') && ev.some((x) => x.event_type === 'PRIORITY_CHANGED' && x.old_value === null && x.new_value === 'Alta'))
check('un estado de gestión inexistente se rechaza', /no válido/.test((await as('A', `update public.case_management set current_management_status='Inventado' where case_id=$1`, [caseId])).error ?? ''))
check('un tipo de error inexistente se rechaza', /no válido/.test((await as('A', `update public.case_management set error_type='Inventado' where case_id=$1`, [caseId])).error ?? ''))
const before = (await audit()).length
const lm1 = (await sudo(`select last_managed_at from public.case_management where case_id=$1`, [caseId])).rows[0].last_managed_at
await as('A', `update public.case_management set priority='Alta', current_management_status='Diagnostico SN2' where case_id=$1`, [caseId])
check('guardar sin cambios no genera eventos ni mueve last_managed_at',
  (await audit()).length === before && String((await sudo(`select last_managed_at from public.case_management where case_id=$1`, [caseId])).rows[0].last_managed_at) === String(lm1))
for (const col of ['last_managed_at=now()', 'solution_minutes=5', "provider_name='X'", 'escalated_to_n3=true', "observations='x'",
  'first_response_by_n2_at=now()', "root_cause='x'", "root_cause_group='Tecnológico'", 'closed_at=now()', 'received_by_n2_at=now()', 'last_provider_response_at=now()']) {
  check(`A no puede escribir el campo calculado ${col.split('=')[0]}`, Boolean((await as('A', `update public.case_management set ${col} where case_id=$1`, [caseId])).error))
}
r = await as('L', `update public.case_management set priority='Media' where case_id=$1 returning case_id`, [caseId])
check('el líder sí puede editar la gestión de cualquier caso', !r.error && rowsOf(r).length === 1, r.error)

// ---------------------------------------------------------------------------
console.log('\n# 4. Novedades')
check('B no puede registrar novedades en un caso ajeno', /No tienes permiso/.test((await as('B', `select public.add_case_note($1,'hola')`, [caseId])).error ?? ''))
check('el administrador no puede registrar novedades', Boolean((await as('D', `select public.add_case_note($1,'hola')`, [caseId])).error))
check('una novedad vacía se rechaza', Boolean((await as('A', `select public.add_case_note($1,'   ')`, [caseId])).error))
check('una novedad de más de 1.000 caracteres se rechaza', /1\.000/.test((await as('A', `select public.add_case_note($1, repeat('x', 1001))`, [caseId])).error ?? ''))
r = await as('A', `select public.add_case_note($1,'Primera novedad')`, [caseId])
check('A registra una novedad', !r.error, r.error)
r = await as('L', `select public.add_case_note($1,'Comentario del líder')`, [caseId])
check('el líder también registra novedades', !r.error, r.error)
ev = (await audit()).filter((x) => x.event_type === 'NOVELTY')
check('cada novedad es un evento con autor y texto', ev.length === 2 && ev[0].new_value === 'Primera novedad' && ev[0].actor_name === 'Analista A' && ev[1].actor_name === 'Líder L')
check('la última novedad queda en observaciones', (await sudo(`select observations from public.case_management where case_id=$1`, [caseId])).rows[0].observations === 'Comentario del líder')
check('las observaciones migradas pueden pasar de 1.000 caracteres', await sudo(`update public.case_management set observations=repeat('y', 2500) where case_id=$1`, [caseId]).then(() => true, () => false))

// ---------------------------------------------------------------------------
console.log('\n# 5. Escalamiento al proveedor, respuesta y N3')
check('no se escala al proveedor sin ticket', /ticket del proveedor/.test((await as('A', `update public.case_management set current_management_status='Escalado Al Proveedor' where case_id=$1`, [caseId])).error ?? ''))
check('no se registra respuesta del proveedor si no está escalado', /no está escalado/.test((await as('A', `select public.register_provider_response($1)`, [caseId])).error ?? ''))
r = await as('A', `update public.cases set provider_service_number='TKT-1' where id=$1 returning id`, [caseId])
check('A registra el ticket del proveedor en su caso', !r.error && rowsOf(r).length === 1, r.error)
r = await as('A', `update public.case_management set current_management_status='Escalado Al Proveedor' where case_id=$1 returning provider_name`, [caseId])
check('con ticket se puede escalar y el proveedor se asigna según la aplicación', !r.error && rowsOf(r)[0].provider_name === 'PROVEEDOR UNO', r.error)
check('PROVIDER_ESCALATED registrado', (await audit()).some((x) => x.event_type === 'PROVIDER_ESCALATED'))
check('B no registra la respuesta del proveedor', Boolean((await as('B', `select public.register_provider_response($1)`, [caseId])).error))
r = await as('A', `select public.register_provider_response($1)`, [caseId])
check('A registra la respuesta del proveedor', !r.error, r.error)
check('la fecha de respuesta la pone la base y queda PROVIDER_RESPONSE',
  (await sudo(`select last_provider_response_at from public.case_management where case_id=$1`, [caseId])).rows[0].last_provider_response_at && (await audit()).some((x) => x.event_type === 'PROVIDER_RESPONSE'))
check('A cambia el ticket y queda FIELD_CHANGED con anterior y nuevo', (await as('A', `update public.cases set provider_service_number='TKT-2' where id=$1`, [caseId])).error === undefined
  && (await audit()).some((x) => x.event_type === 'FIELD_CHANGED' && x.old_value === 'TKT-1' && x.new_value === 'TKT-2'))
r = await as('A', `update public.case_management set current_management_status='Diagnostico SN2' where case_id=$1 returning provider_name`, [caseId])
check('al salir de "Escalado Al Proveedor" el proveedor queda vacío', rowsOf(r)[0]?.provider_name === null)
check('B no escala a N3', Boolean((await as('B', `select public.escalate_to_n3($1)`, [caseId])).error))
check('A escala a N3', !(await as('A', `select public.escalate_to_n3($1)`, [caseId])).error)
check('la fecha de N3 se fija sola y queda evento ESCALATED', (await sudo(`select escalated_to_n3, escalated_to_n3_at from public.case_management where case_id=$1`, [caseId])).rows[0].escalated_to_n3_at && (await audit()).some((x) => x.event_type === 'ESCALATED'))
check('no se escala dos veces a N3', /ya fue escalado/.test((await as('A', `select public.escalate_to_n3($1)`, [caseId])).error ?? ''))

// ---------------------------------------------------------------------------
console.log('\n# 6. Cierre: campos obligatorios y campos calculados')
const closeErr = async (user = 'A') => (await as(user, `update public.case_management set current_management_status='Cerrada' where case_id=$1`, [caseId])).error ?? ''
let e = await closeErr()
check('no se cierra sin los campos obligatorios y se dice cuáles faltan', /No se puede cerrar el caso\. Falta:.*tipo de error.*causa raíz.*afectó al cliente.*indisponibilidad.*corrección.*primera entrega/.test(e), e)
check('el líder tampoco puede cerrar sin los campos', /No se puede cerrar/.test(await closeErr('L')))
check('el caso sigue abierto tras el intento fallido', (await sudo(`select closed_at from public.case_management where case_id=$1`, [caseId])).rows[0].closed_at === null)
check('una causa raíz de otra aplicación también se acepta: el analista elige cualquier causa activa del catálogo', !(await as('A', `update public.case_management set root_cause_id=$2 where case_id=$1`, [caseId, await rc('BE1')])).error)
await sudo(`update public.root_cause_catalog set is_active = false where code = 'BE1'`)
await sudo(`update public.case_management set root_cause_id = null where case_id = $1`, [caseId])
check('una causa raíz desactivada se rechaza', /desactivada/.test((await as('A', `update public.case_management set root_cause_id=$2 where case_id=$1`, [caseId, await rc('BE1')])).error ?? ''))
await sudo(`update public.root_cause_catalog set is_active = true where code = 'BE1'`)
const appDeCausa = (await sudo(`select application_id from public.root_cause_catalog where code = 'AL1'`)).rows[0].application_id
check('el líder N2 crea causas raíz nuevas', !(await as('L', `insert into public.root_cause_catalog (application_id, code, group_name, final_cause) values ($1, 'LID1', 'Tecnológico', 'Causa creada por el líder') returning id`, [appDeCausa])).error)
check('el analista no crea causas raíz (solo elige las disponibles)', Boolean((await as('A', `insert into public.root_cause_catalog (application_id, code, group_name, final_cause) values ($1, 'ANA1', 'Tecnológico', 'Intento del analista') returning id`, [appDeCausa])).error))
check('el líder no activa ni desactiva causas (eso es del administrador)', ((await as('L', `update public.root_cause_catalog set is_active = false where code = 'LID1' returning id`)).rows ?? []).length === 0)
r = await as('A', `update public.case_management set error_type='error de usuario', root_cause_id=$2, customer_affected=false, caused_outage=true, correction_applied=false, resolved_on_first_delivery=true where case_id=$1 returning root_cause, root_cause_group, error_type`, [caseId, await rc('AL1')])
check('la causa raíz de la aplicación se acepta y la base fija texto y grupo', !r.error && rowsOf(r)[0].root_cause === 'Falla de aplicación - error de prueba' && rowsOf(r)[0].root_cause_group === 'Tecnológico', r.error)
check('si causó indisponibilidad exige los minutos', /minutos de indisponibilidad/.test(await closeErr()))
check('los minutos de indisponibilidad no pueden ser negativos', Boolean((await as('A', `update public.case_management set outage_minutes=-1 where case_id=$1`, [caseId])).error))
await as('A', `update public.case_management set outage_minutes=30 where case_id=$1`, [caseId])
r = await as('A', `update public.case_management set current_management_status='Cerrada' where case_id=$1 returning closed_at, solution_minutes`, [caseId])
check('con todo completo el caso se cierra', !r.error && rowsOf(r)[0].closed_at, r.error)
check('el tiempo de solución se calcula solo (minutos calendario, recepción hace 2 h)', Math.abs(Number(rowsOf(r)[0].solution_minutes) - 120) <= 2, JSON.stringify(rowsOf(r)))
check('CASE_CLOSED registrado y el estado de la lista pasa a Cerrado', (await audit()).some((x) => x.event_type === 'CASE_CLOSED')
  && (await sudo(`select status from public.cases where id=$1`, [caseId])).rows[0].status === 'Cerrado')
r = await as('A', `update public.case_management set priority='Baja' where case_id=$1 returning case_id`, [caseId])
check('el analista no edita un caso cerrado', !r.error && rowsOf(r).length === 0, r.error)
r = await as('A', `update public.cases set subject='cambio' where id=$1 returning id`, [caseId])
check('ni los datos del caso cerrado', !r.error && rowsOf(r).length === 0, r.error)
check('A no puede reabrirlo cambiando el estado', rowsOf(await as('A', `update public.case_management set current_management_status='Diagnostico SN2' where case_id=$1 returning case_id`, [caseId])).length === 0)
check('el líder no reabre con un UPDATE directo', /solo lo reabre el líder/.test((await as('L', `update public.case_management set current_management_status='Diagnostico SN2' where case_id=$1`, [caseId])).error ?? ''))
check('A no puede usar reopen_case', /Solo el líder/.test((await as('A', `select public.reopen_case($1,'quiero reabrir')`, [caseId])).error ?? ''))
check('reabrir exige un motivo', /motivo/.test((await as('L', `select public.reopen_case($1,'no')`, [caseId])).error ?? ''))
r = await as('L', `select public.reopen_case($1,'Falta documentar la causa')`, [caseId])
check('el líder reabre con motivo', !r.error, r.error)
m = (await sudo(`select closed_at, solution_minutes, current_management_status from public.case_management where case_id=$1`, [caseId])).rows[0]
check('al reabrir se limpia el cierre y vuelve a gestión', m.closed_at === null && m.solution_minutes === null && m.current_management_status === 'Diagnostico SN2')
const reopen = (await audit()).filter((x) => x.event_type === 'CASE_REOPENED')
check('un único evento de reapertura, con motivo y el cierre anterior conservado', reopen.length === 1 && /Falta documentar/.test(reopen[0].description) && reopen[0].metadata.previous_closure?.closed_at)
await as('A', `update public.case_management set root_cause_id=null where case_id=$1`, [caseId])
check('al cerrar de nuevo se valida otra vez', /causa raíz/.test(await closeErr()))

// ---------------------------------------------------------------------------
console.log('\n# 7. La validación de cierre no se puede saltar')
await sudo(`insert into public.cases (request_id, application, owner_id) values ('T-002','APP ALFA',$1)`, [U.A])
const c2 = (await sudo(`select id from public.cases where request_id='T-002'`)).rows[0].id
r = await sudo(`update public.case_management set current_management_status='Cerrada' where case_id=$1`, [c2]).then(() => '', (x) => x.message)
check('ni el propietario de la base cierra sin campos (sin marca de importación)', /No se puede cerrar/.test(r), r)
check('el cliente no puede activar la marca de importación', Boolean((await as('A', `update public.cases set import_bypass=true where id=$1`, [c2])).error))
await sudo(`update public.cases set import_bypass=true where id=$1`, [c2])
check('con un usuario conectado se valida aunque la marca esté activa', /No se puede cerrar/.test((await as('A', `update public.case_management set current_management_status='Cerrada' where case_id=$1`, [c2])).error ?? ''))
r = await sudo(`update public.case_management set current_management_status='Cerrada', last_managed_at='2025-01-10 10:00+00', closed_at='2025-01-10 10:00+00', solution_minutes=45 where case_id=$1 returning closed_at, solution_minutes`, [c2]).then((x) => x.rows[0], (x) => ({ error: x.message }))
check('una carga de histórico entra cerrada con sus valores originales', !r.error && String(r.solution_minutes) === '45' && String(r.closed_at).includes('2025'), JSON.stringify(r))
check('la carga de histórico no genera eventos de gestión (escribe el suyo)', (await audit(c2)).map((x) => x.event_type).join() === 'CASE_CREATED,ASSIGNED')
await sudo(`update public.cases set import_bypass=false where id=$1`, [c2])

// ---------------------------------------------------------------------------
console.log('\n# 8. Anulación, borrado y reasignación')
check('A no puede anular', /Solo el líder/.test((await as('A', `select public.void_case($1,'motivo largo')`, [c2])).error ?? ''))
check('anular exige motivo', /motivo/.test((await as('L', `select public.void_case($1,'x')`, [c2])).error ?? ''))
check('el líder anula con motivo', !(await as('L', `select public.void_case($1,'Duplicado de otro caso')`, [c2])).error)
check('queda CASE_VOIDED con motivo y estado Anulado', (await audit(c2)).some((x) => x.event_type === 'CASE_VOIDED' && /Duplicado/.test(x.description))
  && (await sudo(`select status from public.cases where id=$1`, [c2])).rows[0].status === 'Anulado')
check('un caso anulado no se edita', rowsOf(await as('L', `update public.cases set subject='x' where id=$1 returning id`, [c2])).length === 0)
check('nadie borra casos (ni siquiera el propietario de la base)', await sudo(`delete from public.cases`).then(() => false, (x) => /no se pueden eliminar/.test(x.message))
  && await sudo(`delete from public.case_management`).then(() => false, (x) => /no se pueden eliminar/.test(x.message)))
check('ni los vacía con TRUNCATE', await sudo(`truncate public.cases cascade`).then(() => false, () => true)
  && await sudo(`truncate public.case_management`).then(() => false, () => true))
check('A y el líder no tienen permiso de borrado', Boolean((await as('A', `delete from public.cases`)).error) && Boolean((await as('L', `delete from public.cases`)).error))
r = await as('L', `update public.cases set owner_id=$2 where id=$1 returning id`, [caseId, U.B])
check('el líder reasigna el caso', !r.error && rowsOf(r).length === 1, r.error)
check('REASSIGNED con anterior y nuevo y una sola asignación abierta', (await audit()).some((x) => x.event_type === 'REASSIGNED' && x.old_value === 'Analista A' && x.new_value === 'Analista B')
  && (await sudo(`select count(*) filter (where unassigned_at is null)::int o from public.case_assignments where case_id=$1`, [caseId])).rows[0].o === 1)
const sees = async (u) => (await as(u, `select count(*)::int n from public.cases where id=$1`, [caseId])).res?.rows[0].n
check('tras reasignar B ve el caso y A no', (await sees('B')) === 1 && (await sees('A')) === 0)
r = await as('B', `update public.cases set owner_id=$2 where id=$1 returning id`, [caseId, U.A])
check('B no puede reasignarse casos a otros', !r.error ? rowsOf(r).length === 0 : /Solo el líder/.test(r.error))

// ---------------------------------------------------------------------------
console.log('\n# 9. Historial inmutable')
check('nadie actualiza el historial', Boolean((await as('A', `update public.case_audit_log set description='x'`)).error) && Boolean((await as('L', `update public.case_audit_log set description='x'`)).error))
check('nadie borra el historial', Boolean((await as('A', `delete from public.case_audit_log`)).error) && Boolean((await as('L', `delete from public.case_audit_log`)).error))
check('nadie inserta eventos falsos', Boolean((await as('B', `insert into public.case_audit_log (case_id, actor_name, event_type, description) values ($1,'x','NOVELTY','x')`, [caseId])).error))
check('ni el propietario de la tabla altera eventos', await sudo(`update public.case_audit_log set description='x'`).then(() => false, (x) => /no se puede modificar/.test(x.message)))
check('ni los borra ni los trunca', await sudo(`delete from public.case_audit_log`).then(() => false, (x) => /no se puede modificar/.test(x.message))
  && await sudo(`truncate public.case_audit_log`).then(() => false, (x) => /no se puede modificar/.test(x.message)))
check('write_audit y write_audit_ex no son ejecutables por el cliente', Boolean((await as('B', `select public.write_audit($1,'NOVELTY',null,null,null,null,'x')`, [caseId])).error)
  && Boolean((await as('B', `select public.write_audit_ex($1,'NOVELTY',null,null,null,null,'x','{}')`, [caseId])).error))

// ---------------------------------------------------------------------------
console.log('\n# 10. Catálogos, parámetros, importaciones y cuentas')
check('el analista no crea ni edita catálogos', Boolean((await as('B', `insert into public.providers (name) values ('X')`)).error)
  && rowsOf(await as('B', `update public.error_types set is_active=false returning id`)).length === 0)
check('el líder tampoco', Boolean((await as('L', `insert into public.applications (name) values ('NUEVA')`)).error))
check('el administrador crea y desactiva en catálogos', !(await as('D', `insert into public.providers (name) values ('PROVEEDOR DOS')`)).error
  && rowsOf(await as('D', `update public.providers set is_active=false where name='PROVEEDOR DOS' returning id`)).length === 1)
check('nadie borra de los catálogos', Boolean((await as('D', `delete from public.providers`)).error) && Boolean((await as('D', `delete from public.root_cause_catalog`)).error))
check('un nombre repetido (aunque cambie mayúsculas o tildes) se rechaza', Boolean((await as('D', `insert into public.error_types (name) values ('ERROR DE USUARIO')`)).error))
check('los catálogos son legibles para cualquier usuario autenticado y no para anon',
  (await count('B', 'management_statuses')) === 8 && (await count('B', 'error_types')) === 6 && Boolean((await as('anon', 'select * from public.error_types')).error))
check('el catálogo base trae los 8 estados con su categoría', (await sudo(`select count(*)::int n from public.management_statuses where is_closing`)).rows[0].n === 1
  && (await sudo(`select category from public.management_statuses where name='Pendiente Ejecución Operadores'`)).rows[0].category === 'pendiente_tercero')
check('solo el administrador edita parámetros', rowsOf(await as('L', `update public.app_parameters set value='9' where key='days_without_management' returning key`)).length === 0
  && rowsOf(await as('D', `update public.app_parameters set value='9' where key='days_without_management' returning key`)).length === 1)
check('importaciones y reportes de Helpeople: solo el líder las consulta', (await count('A', 'imports')) === 0 && !(await as('L', 'select * from public.imports')).error)
check('los correos procesados no son accesibles desde el cliente', Boolean((await as('L', 'select * from public.processed_emails')).error))
check('un usuario normal no se asigna roles ni edita perfiles', Boolean((await as('A', `insert into public.user_roles select $1, id from public.roles where code='ADMIN'`, [U.A])).error)
  && Boolean((await as('A', `update public.profiles set is_active=true`)).error))
check('A ve solo su rol y el administrador ve todos', (await count('A', 'user_roles')) === 1 && (await count('D', 'user_roles')) === 4)
await sudo(`update public.profiles set is_active=false where id=$1`, [U.B])
check('un usuario desactivado no ve casos', (await count('B')) === 0)

// ---------------------------------------------------------------------------
console.log('\n# 11. Vista de bandejas (case_list): visibilidad y semáforo de plazo')
await sudo(`update public.profiles set is_active=true where id=$1`, [U.B])
await sudo(`insert into public.cases (request_id, application, owner_id, due_at, due_date) values
  ('V-VENCIDO','APP ALFA',$1,'2026-01-01T10:00:00Z',null),
  ('V-HOY','APP ALFA',$1,null,(now() at time zone 'America/Bogota')::date),
  ('V-DOS','APP ALFA',$1,null,(now() at time zone 'America/Bogota')::date + 2),
  ('V-AL-DIA','APP ALFA',$1,null,(now() at time zone 'America/Bogota')::date + 3),
  ('V-SIN','APP ALFA',$1,null,null)`, [U.A])
const dueOf = async (id) => (await sudo(`select due_status from public.case_list where request_id=$1`, [id])).rows[0].due_status
check('semáforo: vencido, vence hoy, vence en 2 días, al día y sin fecha',
  (await dueOf('V-VENCIDO')) === 'vencido' && (await dueOf('V-HOY')) === 'hoy' && (await dueOf('V-DOS')) === 'dos_dias'
  && (await dueOf('V-AL-DIA')) === 'al_dia' && (await dueOf('V-SIN')) === 'sin_fecha')
await sudo(`update public.case_management set current_management_status='Escalado Al Administrador' where case_id=(select id from public.cases where request_id='V-DOS')`)
check('el estado de la lista sigue al estado de gestión en la vista', (await sudo(`select status from public.case_list where request_id='V-DOS'`)).rows[0].status === 'Escalado')
check('un caso anulado no tiene plazo', await (async () => { await sudo(`update public.cases set voided_at=now(), void_reason='prueba', status='Anulado' where request_id='V-VENCIDO'`); return (await dueOf('V-VENCIDO')) === 'sin_fecha' })())
const listCount = async (u, where = 'true') => (await as(u, `select count(*)::int n from public.case_list where ${where}`)).res?.rows[0].n
check('el analista A ve en la vista solo sus casos', (await listCount('A', `owner_id='${U.A}'`)) === (await listCount('A')) && (await listCount('A')) > 0)
check('el analista B no ve casos de A en la vista', (await listCount('B', `request_id like 'V-%'`)) === 0)
check('el líder ve todos los casos del área en la vista', (await listCount('L')) === (await sudo(`select count(*)::int n from public.cases`)).rows[0].n)
check('el administrador no ve casos en la vista', (await listCount('D')) === 0)
check('anon no puede leer la vista', Boolean((await as('anon', 'select * from public.case_list')).error))
check('la vista permite filtrar, ordenar y paginar en el servidor', (await as('L', `select request_id from public.case_list where status = 'Asignado' order by priority_rank desc, request_id limit 2 offset 1`)).res?.rows.length === 2)

// ---------------------------------------------------------------------------
console.log('\n# 12. Importaciones (Helpeople y catálogo) y migración del histórico')
const rpc = async (u, fn, args) => as(u, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)
check('un analista no puede iniciar importaciones ni ejecutar lotes', Boolean((await rpc('A', 'start_import', ['helpeople', 'x.xlsx'])).error)
  && Boolean((await rpc('A', 'import_helpeople_batch', [crypto.randomUUID(), '[]'])).error))
check('el administrador tampoco importa', Boolean((await rpc('D', 'start_import', ['helpeople', 'x.xlsx'])).error))
check('un tipo de importación inventado se rechaza', /no válido/.test((await rpc('L', 'start_import', ['historico', 'x'])).error ?? ''))
const imp = rowsOf(await rpc('L', 'start_import', ['helpeople', 'reporte.xlsx']))[0].r
check('el líder inicia una importación y queda registrada', Boolean(imp) && (await count('L', 'imports')) === 1)
await sudo(`insert into public.cases (request_id, application, owner_id) values ('H-EXISTE','APP ALFA',$1)`, [U.A])
const rows = [
  { request_id: 'H-EXISTE', order_status: 'cerrada', helpeople_status: 'cerrada', due_at: '2026-12-01T10:00:00-05:00', sla_compliance: 'Cumple' },
  { request_id: 'H-N2', application: 'APP ALFA', filed_by: 'USER-A', order_status: 'Abierta', service: 'Servicio de prueba', due_at: '2026-12-02T10:00:00-05:00' },
  { request_id: 'H-OTRO', application: 'APP ALFA', filed_by: 'alguien-de-otra-area', order_status: 'Abierta' },
  { order_status: 'Abierta' },
]
let res = rowsOf(await rpc('L', 'import_helpeople_batch', [imp, JSON.stringify(rows)]))[0].r
check('el reporte actualiza el vencimiento y el SLA de un caso existente y NO sobrescribe ESTADO CASO (lo gestiona N2); el estado de SN1 queda en helpeople_requests', res.updated === 1 && (await sudo(`select m.case_status, c.sla_met, c.due_at is not null as due from public.cases c join public.case_management m on m.case_id = c.id where c.request_id='H-EXISTE'`)).rows[0].case_status === null
  && (await sudo(`select order_status from public.helpeople_requests where request_id='H-EXISTE'`)).rows[0].order_status === 'cerrada'
  && (await sudo(`select sla_met from public.cases where request_id='H-EXISTE'`)).rows[0].sla_met === true)
check('una solicitud de N2 que no existe queda «sin registrar» (parámetro por defecto) y la de otra área se omite', res.unregistered === 1 && res.skipped_not_n2 === 1
  && (await sudo(`select count(*)::int n from public.cases where request_id in ('H-N2','H-OTRO')`)).rows[0].n === 0)
check('una fila sin IDSOLICITUD se rechaza con su motivo', res.rejected === 1 && /IDSOLICITUD/.test(res.errors[0].reason))
check('toda solicitud queda en la copia de Helpeople', (await sudo(`select count(*)::int n from public.helpeople_requests where request_id in ('H-EXISTE','H-N2','H-OTRO')`)).rows[0].n === 3)
await sudo(`update public.app_parameters set value='crear' where key='helpeople_unregistered_mode'`)
res = rowsOf(await rpc('L', 'import_helpeople_batch', [imp, JSON.stringify([rows[1], { ...rows[1], request_id: 'H-APP-RARA', application: 'Aplicación inventada' }])]))[0].r
check('con el parámetro «crear» se crea el caso de N2 con su dueño, origen y estado de Helpeople', res.created === 1
  && (await sudo(`select c.origin, c.owner_id, m.case_status from public.cases c join public.case_management m on m.case_id = c.id where c.request_id='H-N2'`)).rows[0].origin === 'importacion_helpeople')
check('una aplicación fuera del catálogo se rechaza sin detener el lote', res.rejected === 1 && /catálogo/.test(res.errors[0].reason))
res = rowsOf(await rpc('L', 'import_helpeople_batch', [imp, JSON.stringify([rows[1]])]))[0].r
check('repetir el reporte no duplica el caso (idempotente)', res.created === 0 && res.updated === 1 && (await sudo(`select count(*)::int n from public.cases where request_id='H-N2'`)).rows[0].n === 1)
check('el registro de la importación suma los conteos de todos los lotes', await (async () => { const i = (await sudo(`select rows_read, rows_created, rows_updated, rows_rejected, rows_skipped from public.imports where id=$1`, [imp])).rows[0]; return i.rows_read === 7 && i.rows_created === 1 && i.rows_rejected === 2 && i.rows_updated === 2 && i.rows_skipped === 2 })())
check('terminar la importación impide mandar más lotes', !(await rpc('L', 'finish_import', [imp, 'terminada'])).error && /ya terminó/.test((await rpc('L', 'import_helpeople_batch', [imp, '[]'])).error ?? ''))
const imp2 = rowsOf(await rpc('L', 'start_import', ['catalogo_causa_raiz', 'causas.xlsx']))[0].r
res = rowsOf(await rpc('L', 'import_root_causes_batch', [imp2, JSON.stringify([
  { application: 'app alfa', code: 'AL9', group_name: 'Tecnológico', final_cause: 'Causa nueva de prueba' },
  { application: 'APP ALFA', code: 'AL9', group_name: 'Tecnológico', final_cause: 'Causa nueva de prueba' },
  { application: 'APP ALFA', code: 'AL8', group_name: 'No Tecnológico', detail2: 'Respaldo en detalle 2' },
  { application: 'App-Inexistente', code: 'X1', group_name: 'Tecnológico', final_cause: 'x' },
  { application: 'APP ALFA', code: 'AL7', group_name: 'otro', final_cause: 'x' },
])]))[0].r
check('catálogo: crea las nuevas, omite las repetidas y usa «detalle 2» como respaldo de la causa final', res.created === 2 && res.skipped_existing === 1
  && (await sudo(`select final_cause, group_name from public.root_cause_catalog where code='AL8'`)).rows[0].final_cause === 'Respaldo en detalle 2')
check('catálogo: rechaza aplicación inexistente y grupo inválido, con su motivo', res.rejected === 2 && res.errors.some((e) => /no existe/.test(e.reason)) && res.errors.some((e) => /grupo/.test(e.reason)))
check('migrate_historic_case solo la ejecuta el servidor, nunca un usuario', Boolean((await rpc('L', 'migrate_historic_case', ['{}'])).error))
const mig = (j) => sudo(`select public.migrate_historic_case($1::jsonb) as r`, [JSON.stringify(j)]).then((x) => x.rows[0].r, (x) => x.message)
check('migración: crea un caso cerrado en Helpeople sin estado de gestión como Cerrada «inferido» y no inventa fechas', await (async () => {
  const r = await mig({ request_id: 'M-1', application: 'APP ALFA', subject: 'Histórico', owner: 'user-a', helpeople_status: 'Cerrada', root_cause: 'Causa que no existe en el catálogo', observations: 'x'.repeat(2500), customer_affected: 'SI', correction_applied: 'NO TECNOLOGICO', dates_without_time: true })
  const q = (await sudo(`select c.origin, c.owner_id, c.received_at, c.migration_flags, m.current_management_status, m.closed_at, m.last_managed_at, m.root_cause_unmapped, m.root_cause, length(m.observations) len, m.customer_affected, m.correction_applied
    from public.cases c join public.case_management m on m.case_id = c.id where c.request_id='M-1'`)).rows[0]
  return r === 'created' && q.origin === 'migracion' && q.owner_id === U.A && q.received_at === null && q.closed_at === null && q.last_managed_at === null
    && q.current_management_status === 'Cerrada' && q.migration_flags.includes('estado_inferido_migracion') && q.migration_flags.includes('fechas_sin_hora')
    && q.root_cause_unmapped === true && q.root_cause === 'Causa que no existe en el catálogo' && q.len === 2500 && q.customer_affected === true && q.correction_applied === null
})())
check('migración: es idempotente y no sobrescribe un caso existente', (await mig({ request_id: 'M-1', subject: 'Otro asunto' })) === 'exists'
  && (await sudo(`select subject from public.cases where request_id='M-1'`)).rows[0].subject === 'Histórico')
check('migración: enlaza la causa raíz solo si coincide con la causa final de la aplicación (sin tildes ni mayúsculas)', await (async () => {
  await mig({ request_id: 'M-2', application: 'APP ALFA', helpeople_status: 'Cerrada', management_status: 'cerrada', root_cause: 'FALLA DE APLICACION - ERROR DE PRUEBA' })
  const q = (await sudo(`select m.root_cause_id is not null linked, m.root_cause_unmapped from public.cases c join public.case_management m on m.case_id = c.id where c.request_id='M-2'`)).rows[0]
  return q.linked && q.root_cause_unmapped === false
})())
check('migración: un dueño sin perfil queda sin asignar con su usuario original marcado', await (async () => {
  await mig({ request_id: 'M-3', application: 'APP ALFA', owner: 'usuario-sin-perfil' })
  const q = (await sudo(`select owner_id, legacy_owner, migration_flags from public.cases where request_id='M-3'`)).rows[0]
  return q.owner_id === null && q.legacy_owner === 'usuario-sin-perfil' && q.migration_flags.includes('dueno_sin_perfil')
})())
check('migración: el historial solo tiene la creación y el evento de importación con el texto original', (await sudo(`select string_agg(event_type, ',' order by id) e from public.case_audit_log where case_id = (select id from public.cases where request_id='M-1')`)).rows[0].e === 'CASE_CREATED,ASSIGNED,IMPORTED')
check('después de migrar, cerrar ese caso otra vez sí exige los campos obligatorios', /No se puede cerrar/.test((await as('L', `update public.case_management set current_management_status='Cerrada' where case_id=(select id from public.cases where request_id='M-3')`)).error ?? ''))

// ---------------------------------------------------------------------------
console.log('\n# 13. Administración: parámetros validados y catálogos protegidos')
const setParam = (u, key, value) => as(u, `update public.app_parameters set value=$2 where key=$1 returning value`, [key, value])
check('el administrador cambia un umbral válido', rowsOf(await setParam('D', 'days_without_management', '7')).length === 1)
check('un umbral inválido se rechaza con un mensaje claro', /entre 1 y 365/.test((await setParam('D', 'days_without_management', '0')).error ?? '') && /entre 1 y 365/.test((await setParam('D', 'days_without_provider_response', 'abc')).error ?? '') && /horas/.test((await setParam('D', 'hours_due_soon', '9999')).error ?? ''))
check('las opciones aún no implementadas no se pueden activar', /calendario/.test((await setParam('D', 'solution_time_mode', 'habil')).error ?? '') && /analista/.test((await setParam('D', 'priority_source', 'helpeople')).error ?? ''))
check('el modo de solicitudes sin registrar y la columna de Helpeople solo aceptan sus valores', rowsOf(await setParam('D', 'helpeople_unregistered_mode', 'crear')).length === 1 && Boolean((await setParam('D', 'helpeople_unregistered_mode', 'otro')).error) && Boolean((await setParam('D', 'helpeople_owner_column', 'OTRA')).error))
await sudo(`update public.app_parameters set value='5' where key='days_without_management'`)
await sudo(`update public.app_parameters set value='sin_registrar' where key='helpeople_unregistered_mode'`)
check('un estado de gestión del sistema no se renombra ni cambia de categoría, pero el administrador puede crear uno nuevo', Boolean((await as('D', `update public.management_statuses set name='Otro' where name='Cerrada'`)).error)
  && Boolean((await as('D', `update public.management_statuses set category='pendiente_tercero' where name='Diagnostico SN2'`)).error)
  && !(await as('D', `insert into public.management_statuses (name, category, sort_order) values ('Pendiente Prueba','pendiente_tercero',9)`)).error)
check('los estados que usan las reglas del sistema no se desactivan; los demás sí', /no se puede desactivar/.test((await as('D', `update public.management_statuses set is_active=false where name='Cerrada'`)).error ?? '')
  && /no se puede desactivar/.test((await as('D', `update public.management_statuses set is_active=false where name='Escalado Al Proveedor'`)).error ?? '')
  && rowsOf(await as('D', `update public.management_statuses set is_active=false where name='Pendiente Prueba' returning id`)).length === 1)
check('un estado desactivado deja de poder elegirse en la gestión', /no válido/.test((await as('L', `update public.case_management set current_management_status='Pendiente Prueba' where case_id=$1`, [caseId])).error ?? ''))
check('una causa raíz no se modifica (los casos ya la usan) pero sí se desactiva; renombrar tipos de error y aplicaciones se prueba en catalogos-editables-test', Boolean((await as('D', `update public.root_cause_catalog set final_cause='cambio' where code='BE1'`)).error)
  && rowsOf(await as('D', `update public.root_cause_catalog set is_active=false where code='BE1' returning id`)).length === 1)
await sudo(`insert into public.cases (request_id, application, owner_id) values ('R-2','APP BETA',$1)`, [U.A])
check('una causa raíz desactivada no se acepta para casos nuevos', /desactivada/.test((await as('A', `update public.case_management set root_cause_id=$1 where case_id=(select id from public.cases where request_id='R-2')`, [await rc('BE1')])).error ?? ''))
check('el administrador agrega una equivalencia de nombre de aplicación', !(await as('D', `insert into public.application_aliases (alias, application_id) select 'Alfa Antigua', id from public.applications where name='APP ALFA'`)).error
  && rowsOf(await as('L', `select public.resolve_application('alfa-antigua') as r`))[0].r !== null)

// ---------------------------------------------------------------------------
console.log('\n# 14. Correo de asignación de Helpeople (el lector de Outlook corre aparte)')
const ANA = '00000000-0000-0000-0000-0000000000e1'
await sudo(`insert into auth.users values ($1, 'ana@example.test')`, [ANA])
await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, 'analista-ana', 'Ana María Prueba Gómez', 'ana@example.test')`, [ANA])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'ANALYST_N2'`, [ANA])
const ingest = (o = {}) => {
  const d = { id: 'msg-1', at: '2026-10-23T15:19:00-05:00', subject: 'Asignación de Servicio No. 515752', req: '515752', order: '514911', user: 'user-a', name: null, to: 'user-a@example.test',
    who: 'Solicitante de prueba', phone: '1111 - EXT 1111', loc: 'Sede Principal', desc: 'Solicito apoyo con una operación de prueba.', cs: 'Solicito apoyo con una operación de prueba.', ...o }
  return sudo(`select public.ingest_assignment_email($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) as r`, [d.id, d.at, d.subject, d.req, d.order, d.user, d.name, d.to, d.who, d.phone, d.loc, d.desc, d.cs]).then((x) => x.rows[0].r, (x) => ({ error: x.message }))
}
let mail = await ingest()
const created = (await sudo(`select origin, order_number, subject, email_subject, assigned_recipient, affected_user, phone, location, description, owner_id, application, received_at from public.cases where request_id='515752'`)).rows[0]
check('un correo de asignación crea el caso con origen «correo», número de orden, datos del solicitante, dueño y fecha de recepción', mail.status === 'creado' && mail.assigned === true
  && created.origin === 'correo' && created.order_number === '514911' && created.affected_user === 'Solicitante de prueba' && created.phone === '1111 - EXT 1111'
  && created.location === 'Sede Principal' && created.owner_id === U.A && created.email_subject === 'Asignación de Servicio No. 515752' && created.assigned_recipient === 'user-a@example.test' && created.received_at)
check('la aplicación no viene en el correo: el caso queda sin aplicación hasta el reporte de Helpeople', created.application === null)
check('el mismo mensaje no se procesa dos veces', (await ingest()).status === 'duplicado' && (await sudo(`select count(*)::int n from public.cases where request_id='515752'`)).rows[0].n === 1)
mail = await ingest({ id: 'msg-2' })
check('otro mensaje con una solicitud existente no duplica el caso y queda registrado', mail.status === 'duplicado' && (await sudo(`select status from public.processed_emails where message_id='msg-2'`)).rows[0].status === 'duplicado')
mail = await ingest({ id: 'msg-3', req: null, subject: 'Otro asunto' })
check('un correo sin número de solicitud se rechaza con su motivo', mail.status === 'rechazado' && /número de solicitud/.test(mail.reason))
mail = await ingest({ id: 'msg-4', req: '600001', user: 'nadie-conocido', name: 'Ana María Prueba Gómez', to: null })
check('si el usuario del correo no coincide, el dueño se busca por el nombre del saludo contra el nombre del perfil', mail.status === 'creado' && (await sudo(`select owner_id from public.cases where request_id='600001'`)).rows[0].owner_id === ANA)
mail = await ingest({ id: 'msg-5', req: '600002', user: 'nadie-conocido', name: 'Persona Inexistente' })
check('sin coincidencia el caso queda sin asignar (no se adivina)', mail.status === 'creado' && mail.assigned === false)
await sudo(`insert into public.helpeople_requests (area_id, request_id, application) values (public.default_area_id(), '515752', 'App-Alfa')`)
const impHp = rowsOf(await rpc('L', 'start_import', ['helpeople', 'reporte.xlsx']))[0].r
await rpc('L', 'import_helpeople_batch', [impHp, JSON.stringify([{ request_id: '515752', application: 'APP ALFA', order_status: 'Abierta', order_number: '999', due_at: '2026-12-01T10:00:00-05:00' }])])
const filled = (await sudo(`select application, order_number from public.cases where request_id='515752'`)).rows[0]
check('el reporte de Helpeople completa la aplicación del caso creado por correo y conserva su número de orden', filled.application === 'APP ALFA' && filled.order_number === '514911')
check('los usuarios de la plataforma no pueden ejecutar la entrada de correo ni leer los correos', Boolean((await rpc('L', 'ingest_assignment_email', ['m', null, 's', 'C-1', null, null, null, null, null, null, null, null, null])).error) && Boolean((await as('L', 'select * from public.processed_emails')).error))

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
