// Prueba local de las listas administrables (migración 20261117000000_catalogos_editables.sql) en PostgreSQL WASM (PGlite) con auth.uid() simulado:
// renombrar y propagar a los casos, valores protegidos, estados del caso, grupos de causa raíz ampliables y su efecto en el tablero,
// historial inmutable y permisos. NO sustituye una prueba en un proyecto Supabase real. Todos los datos son ficticios.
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

const A = '00000000-0000-0000-0000-00000000000a'   // analista
const L = '00000000-0000-0000-0000-00000000000c'   // líder
const D = '00000000-0000-0000-0000-00000000000d'   // administrador
const sudo = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claim.sub', '', false)`); return db.query(sql, params) }
async function as(user, sql, params = []) {
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  try { return { rows: (await db.query(sql, params)).rows } } catch (error) { return { error: error.message } } finally { await db.exec('reset role') }
}
const rpc = (u, fn, args) => as(u, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)
for (const [id, username, name, role] of [[A, 'user-a', 'Analista A', 'ANALYST_N2'], [L, 'lider-l', 'Líder L', 'LEADER_N2'], [D, 'admin-d', 'Admin D', 'ADMIN']]) {
  await sudo(`insert into auth.users values ($1, $2)`, [id, `${username}@example.test`])
  await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, $2, $3, $4)`, [id, username, name, `${username}@example.test`])
  await sudo(`insert into public.user_roles select $1, id from public.roles where code = $2`, [id, role])
}
await sudo(`insert into public.providers (name) values ('PROVEEDOR UNO')`)
await sudo(`insert into public.applications (name, provider_id) values ('APP ALFA', (select id from public.providers where name = 'PROVEEDOR UNO'))`)
const appId = (await sudo(`select id from public.applications where name = 'APP ALFA'`)).rows[0].id
const newCase = async (rid) => (await as(L, `insert into public.cases (request_id, application, owner_id, received_at) values ($1, 'APP ALFA', $2, now() - interval '1 day') returning id`, [rid, A])).rows[0].id
const cm = async (id) => (await sudo(`select * from public.case_management where case_id = $1`, [id])).rows[0]
const rowsCount = (x) => (x.rows ?? []).length
const eventos = async () => (await sudo(`select count(*)::int n from public.case_audit_log`)).rows[0].n
const cat = async (catalog) => (await sudo(`select action, old_value, new_value, actor_name from public.catalog_audit_log where catalog = $1 order by id`, [catalog])).rows

// ---------------------------------------------------------------------------
console.log('\n# 1. Estados de gestión: renombrar sin afectar la gestión de los casos')
const c1 = await newCase('CE-1')
await as(A, `update public.case_management set current_management_status = 'Pendiente Respuesta Usuario' where case_id = $1`, [c1])
const antes = await cm(c1); const ev0 = await eventos()
let r = await as(D, `update public.management_statuses set name = 'Esperando al usuario' where name = 'Pendiente Respuesta Usuario' returning id`)
check('el administrador renombra un estado que no es del sistema', !r.error && r.rows.length === 1, r.error)
const despues = await cm(c1)
check('el nombre se propaga al caso y conserva su id', despues.current_management_status === 'Esperando al usuario' && despues.management_status_id === antes.management_status_id)
check('renombrar no cuenta como gestión: no cambia la última gestión, la primera respuesta ni la fecha de actualización', String(despues.last_managed_at) === String(antes.last_managed_at)
  && String(despues.first_response_by_n2_at) === String(antes.first_response_by_n2_at) && String(despues.updated_at) === String(antes.updated_at))
check('renombrar no llena el historial de cada caso con eventos', (await eventos()) === ev0)
check('el cambio queda en el historial de listas con autor y nombres anterior y nuevo', (await cat('management_statuses')).some((x) => x.action === 'renombrado'
  && x.old_value === 'Pendiente Respuesta Usuario' && x.new_value === 'Esperando al usuario' && x.actor_name === 'Admin D'))
check('con el nombre nuevo el analista puede elegirlo y el viejo ya no es válido', !(await as(A, `update public.case_management set current_management_status = 'Esperando al usuario' where case_id = $1`, [c1])).error
  && /no válido/.test((await as(A, `update public.case_management set current_management_status = 'Pendiente Respuesta Usuario' where case_id = $1`, [c1])).error ?? ''))
for (const [nombre, otraCategoria] of [['Cerrada', 'escalado'], ['Escalado Al Proveedor', 'pendiente_tercero'], ['Diagnostico SN2', 'escalado']]) {   // siempre una categoría distinta de la actual
  check(`el estado del sistema «${nombre}» no se renombra ni cambia de categoría`, /reglas del sistema/.test((await as(D, `update public.management_statuses set name = 'Otro' where name = $1`, [nombre])).error ?? '')
    && /reglas del sistema/.test((await as(D, `update public.management_statuses set category = $2 where name = $1`, [nombre, otraCategoria])).error ?? ''))
}
check('un nombre repetido (sin distinguir mayúsculas ni tildes) se rechaza', Boolean((await as(D, `update public.management_statuses set name = 'ESPERANDO AL USUARIO' where name = 'Pendiente Respuesta Infraestructura'`)).error))
check('el líder y el analista no pueden renombrar', ((await as(L, `update public.management_statuses set name = 'X' where name = 'Esperando al usuario' returning id`)).rows ?? []).length === 0
  && ((await as(A, `update public.management_statuses set name = 'X' where name = 'Esperando al usuario' returning id`)).rows ?? []).length === 0)
r = await as(D, `update public.management_statuses set category = 'en_gestion' where name = 'Esperando al usuario' returning id`)
check('cambiar la categoría de un estado que no es del sistema reajusta el estado de lista de sus casos', !r.error && (await sudo(`select status from public.cases where id = $1`, [c1])).rows[0].status === 'En gestión')
check('cambiar de categoría tampoco cuenta como gestión del analista', String((await cm(c1)).last_managed_at) === String(antes.last_managed_at))

// ---------------------------------------------------------------------------
console.log('\n# 2. Tipos de error, aplicaciones y proveedores')
const c2 = await newCase('CE-2')
await as(A, `update public.case_management set error_type = 'Requerimiento' where case_id = $1`, [c2])
const idErr = (await cm(c2)).error_type_id
r = await as(D, `update public.error_types set name = 'Solicitud de servicio' where name = 'Requerimiento' returning id`)
check('un tipo de error se renombra y el caso conserva su id y toma el nombre nuevo', !r.error && (await cm(c2)).error_type === 'Solicitud de servicio' && (await cm(c2)).error_type_id === idErr, r.error)
await sudo(`update public.cases set provider_service_number = 'TK-1' where id = $1`, [c2])
await as(A, `update public.case_management set current_management_status = 'Escalado Al Proveedor' where case_id = $1`, [c2])
check('el caso escalado muestra el proveedor de su aplicación', (await cm(c2)).provider_name === 'PROVEEDOR UNO')
await as(D, `update public.providers set name = 'PROVEEDOR UNO S.A.' where name = 'PROVEEDOR UNO'`)
check('al renombrar un proveedor se actualiza el nombre en los casos escalados', (await cm(c2)).provider_name === 'PROVEEDOR UNO S.A.')
r = await as(D, `update public.applications set name = 'APP ALFA 2' where name = 'APP ALFA' returning id`)
check('una aplicación se renombra y sus casos toman el nombre nuevo', !r.error && (await sudo(`select application from public.cases where id = $1`, [c2])).rows[0].application === 'APP ALFA 2'
  && (await sudo(`select count(*)::int n from public.cases where application_id = $1 and application <> 'APP ALFA 2'`, [appId])).rows[0].n === 0, r.error)
check('el nombre anterior queda como equivalencia y las importaciones con él siguen resolviendo', (await sudo(`select public.resolve_application('APP ALFA') as r`)).rows[0].r === appId)
check('renombrar no creó eventos de auditoría en los casos por la aplicación ni el proveedor', (await sudo(`select count(*)::int n from public.case_audit_log where field in ('application', 'provider_name') and description like '%actualizado'`)).rows[0].n === 0)
await as(D, `update public.applications set name = 'APP ALFA' where name = 'APP ALFA 2'`)

// ---------------------------------------------------------------------------
console.log('\n# 3. Estados del caso (ESTADO CASO)')
r = await as(D, `insert into public.helpeople_statuses (name, sort_order) values ('En revisión', 7) returning name`)
check('el administrador agrega un estado del caso', !r.error && r.rows.length === 1, r.error)
for (const nombre of ['Cerrada', 'Abierta', 'Anulada', 'Aceptada', 'Suspendida', 'Pendiente por Aceptación']) {
  check(`el estado del caso «${nombre}» lo usan la importación y las reglas: no se renombra`, /no se puede renombrar/.test((await as(D, `update public.helpeople_statuses set name = 'Otro' where name = $1`, [nombre])).error ?? ''))
}
const c3 = await newCase('CE-3')
await as(A, `update public.case_management set case_status = 'En revisión' where case_id = $1`, [c3])
const antes3 = await cm(c3)
r = await as(D, `update public.helpeople_statuses set name = 'En revisión interna' where name = 'En revisión' returning name`)
check('un estado del caso nuevo sí se renombra y el cambio llega a los casos', !r.error && (await cm(c3)).case_status === 'En revisión interna', r.error)
check('el renombrado tampoco cuenta como gestión del analista', String((await cm(c3)).last_managed_at) === String(antes3.last_managed_at))
r = await as(D, `update public.helpeople_statuses set is_active = false where name = 'En revisión interna' returning name`)
check('un estado del caso desactivado ya no se puede elegir', !r.error && /no válido/.test((await as(A, `update public.case_management set case_status = 'En revisión interna' where case_id = $1`, [await newCase('CE-3B')])).error ?? ''))
check('un caso que ya lo tenía conserva el valor y puede seguir gestionándose', !(await as(A, `update public.case_management set priority = 'Alta' where case_id = $1`, [c3])).error && (await cm(c3)).case_status === 'En revisión interna')
check('un estado del caso desactivado se puede volver a activar', rowsCount(await as(D, `update public.helpeople_statuses set is_active = true where name = 'En revisión interna' returning name`)) === 1)
check('solo el administrador escribe en el catálogo de estados del caso', Boolean((await as(A, `insert into public.helpeople_statuses (name, sort_order) values ('Intruso', 9)`)).error)
  && Boolean((await as(L, `insert into public.helpeople_statuses (name, sort_order) values ('Intruso', 9)`)).error))

// ---------------------------------------------------------------------------
console.log('\n# 4. Grupos de causa raíz ampliables y su indicador en el tablero')
check('los dos grupos base existen, cuentan a su indicador y no se desactivan', (await sudo(`select name, bucket, is_base from public.root_cause_groups order by id`)).rows.map((g) => `${g.name}:${g.bucket}:${g.is_base}`).join() === 'Tecnológico:tecnologico:true,No tecnológico:no_tecnologico:true'
  && /no se puede desactivar/.test((await as(D, `update public.root_cause_groups set is_active = false where name = 'Tecnológico'`)).error ?? ''))
check('el administrador crea un grupo nuevo indicando a qué indicador cuenta', rowsCount(await as(D, `insert into public.root_cause_groups (name, bucket, sort_order) values ('Operativo', 'otro', 3), ('Infraestructura', 'tecnologico', 4) returning id`)) === 2)
for (const [code, grupo] of [['T1', 'Tecnológico'], ['N1', 'No tecnológico'], ['O1', 'Operativo'], ['I1', 'Infraestructura']]) {
  await as(D, `insert into public.root_cause_catalog (application_id, code, group_name, final_cause) values ($1, $2, $3, $4)`, [appId, code, grupo, `Causa ${code}`])
}
check('una causa con un grupo inexistente se rechaza', Boolean((await as(D, `insert into public.root_cause_catalog (application_id, code, group_name, final_cause) values ($1, 'X1', 'Inventado', 'Causa X1')`, [appId])).error))
const cerrarCon = async (rid, code) => {
  const id = await newCase(rid)
  const cause = (await sudo(`select id from public.root_cause_catalog where code = $1`, [code])).rows[0].id
  const x = await as(A, `update public.case_management set error_type = 'Error de Usuario', root_cause_id = $2, customer_affected = false, caused_outage = false, correction_applied = false,
    resolved_on_first_delivery = true, current_management_status = 'Cerrada' where case_id = $1`, [id, cause])
  return { id, error: x.error }
}
const cierres = []
for (const [rid, code] of [['CG-T', 'T1'], ['CG-N', 'N1'], ['CG-O', 'O1']]) cierres.push(await cerrarCon(rid, code))
check('los casos se cierran con causas de grupos base y de un grupo nuevo, y el grupo queda en el caso', cierres.every((x) => !x.error)
  && (await cm(cierres[2].id)).root_cause_group === 'Operativo', JSON.stringify(cierres.map((x) => x.error)))
let m = (await rpc(L, 'dashboard_metrics', [null, null, null, null])).rows[0].r
check('el tablero cuenta cada grupo en su indicador y un grupo «otro» no cuenta en ninguno de los dos', Number(m.technological_pct) === 33.3 && Number(m.non_technological_pct) === 33.3, JSON.stringify([m.technological_pct, m.non_technological_pct]))
cierres.push(await cerrarCon('CG-I', 'I1'))
m = (await rpc(L, 'dashboard_metrics', [null, null, null, null])).rows[0].r
check('un grupo nuevo declarado «tecnológico» suma al indicador tecnológico', Number(m.technological_pct) === 50 && Number(m.non_technological_pct) === 25, JSON.stringify([m.technological_pct, m.non_technological_pct]))
check('un grupo con causas no cambia el indicador al que cuenta', /no se cambia/.test((await as(D, `update public.root_cause_groups set bucket = 'no_tecnologico' where name = 'Operativo'`)).error ?? ''))
r = await as(D, `update public.root_cause_groups set name = 'Tecnología' where name = 'Tecnológico' returning id`)
check('renombrar un grupo cambia las causas y los casos que lo usan', !r.error && (await sudo(`select count(*)::int n from public.root_cause_catalog where group_name = 'Tecnológico'`)).rows[0].n === 0
  && (await cm(cierres[0].id)).root_cause_group === 'Tecnología', r.error)
m = (await rpc(L, 'dashboard_metrics', [null, null, null, null])).rows[0].r
check('el tablero sigue contando igual tras renombrar un grupo (cuenta por indicador, no por texto)', Number(m.technological_pct) === 50 && Number(m.non_technological_pct) === 25)
const imp = (await rpc(L, 'start_import', ['catalogo_causa_raiz', 'catalogo.xlsx'])).rows[0].r
const res = (await rpc(L, 'import_root_causes_batch', [imp, JSON.stringify([
  { application: 'APP ALFA', code: 'IM1', group_name: 'TECNOLOGICO', final_cause: 'Causa importada 1' },
  { application: 'APP ALFA', code: 'IM2', group_name: 'Operativo', final_cause: 'Causa importada 2' },
  { application: 'APP ALFA', code: 'IM3', group_name: 'Grupo que no existe', final_cause: 'Causa importada 3' }])])).rows[0].r
check('la importación del catálogo traduce el grupo clásico al grupo base renombrado y a un grupo nuevo; rechaza uno inexistente', res.created === 2 && res.rejected === 1
  && (await sudo(`select group_name from public.root_cause_catalog where code = 'IM1'`)).rows[0].group_name === 'Tecnología'
  && (await sudo(`select group_name from public.root_cause_catalog where code = 'IM2'`)).rows[0].group_name === 'Operativo' && /no existe en la lista de grupos/.test(JSON.stringify(res.errors)), JSON.stringify(res))
check('el analista y el líder no escriben en los grupos', Boolean((await as(A, `insert into public.root_cause_groups (name, bucket) values ('Intruso', 'otro')`)).error)
  && Boolean((await as(L, `insert into public.root_cause_groups (name, bucket) values ('Intruso', 'otro')`)).error))
check('no se puede alterar la marca de grupo base por la API (solo nombre, indicador, orden y activo)', Boolean((await as(D, `update public.root_cause_groups set is_base = false where name = 'Operativo'`)).error))

// ---------------------------------------------------------------------------
console.log('\n# 5. Historial de cambios de las listas')
check('las altas, renombres y activaciones de las listas quedaron registrados', (await cat('helpeople_statuses')).some((x) => x.action === 'creado') && (await cat('helpeople_statuses')).some((x) => x.action === 'desactivado') && (await cat('helpeople_statuses')).some((x) => x.action === 'activado')
  && (await cat('root_cause_groups')).filter((x) => x.action === 'creado').length >= 2 && (await cat('error_types')).some((x) => x.action === 'renombrado')
  && (await cat('applications')).some((x) => x.action === 'renombrado') && (await cat('providers')).some((x) => x.action === 'renombrado'))
check('el cambio de categoría queda como «modificado» con el valor anterior y el nuevo', (await sudo(`select details from public.catalog_audit_log where catalog = 'management_statuses' and action = 'modificado' order by id desc limit 1`)).rows[0]?.details?.category?.despues === 'en_gestion')
check('el historial de listas no se puede modificar ni borrar, ni siquiera como servidor', await db.query(`update public.catalog_audit_log set action = 'creado'`).then(() => false, () => true)
  && await db.query(`delete from public.catalog_audit_log`).then(() => false, () => true) && await db.query(`truncate public.catalog_audit_log`).then(() => false, () => true))
check('solo el administrador lee el historial de listas', rowsCount(await as(D, `select 1 from public.catalog_audit_log`)) > 0 && rowsCount(await as(L, `select 1 from public.catalog_audit_log`)) === 0 && rowsCount(await as(A, `select 1 from public.catalog_audit_log`)) === 0)
check('el historial de los casos sigue inmutable y no se llenó de eventos por los renombres', Boolean((await as(D, `update public.case_audit_log set description = 'x'`)).error))

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
