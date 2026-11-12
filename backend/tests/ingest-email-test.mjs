// Prueba local de la entrada de correo con validación contra Base SN1 (migración 20261111000000_correo_validacion_sn1.sql),
// en PostgreSQL WASM con auth.uid() simulado. Lo ya cubierto en local-rls-test.mjs (mensaje duplicado, solicitud existente, correo sin
// número, dueño por saludo) no se repite aquí. NO sustituye una prueba en un proyecto Supabase real.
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

const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const sudo = async (sql, params = []) => { await db.query(`select set_config('request.jwt.claim.sub', '', false)`); return db.query(sql, params) }
async function as(user, sql, params = []) {
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  try { return { rows: (await db.query(sql, params)).rows } } catch (error) { return { error: error.message } } finally { await db.exec('reset role') }
}
for (const [id, user, name] of [[A, 'user-a', 'Analista A'], [B, 'user-b', 'Analista B']]) {
  await sudo(`insert into auth.users values ($1, $2)`, [id, `${user}@example.test`])
  await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, $2, $3, $4)`, [id, user, name, `${user}@example.test`])
  await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'ANALYST_N2'`, [id])
}
await sudo(`insert into public.applications (name) values ('APP ALFA')`)
await sudo(`insert into public.application_aliases (alias, application_id) select 'App-Alfa', id from public.applications where name = 'APP ALFA'`)

// Copia de Base SN1 (lo que deja la importación del reporte de Helpeople). Datos ficticios.
const sn1 = (rid, order, extra = {}) => sudo(`insert into public.helpeople_requests (area_id, request_id, order_number, order_status, application, due_at)
  values (public.default_area_id(), $1, $2, $3, $4, $5)`, [rid, order, extra.status ?? 'Abierta', extra.app ?? 'App-Alfa', extra.due ?? '2026-12-01T17:00:00-05:00'])
await sn1('700100', '699300')
await sn1('700200', '699999')
await sn1('700300', '701000')   // la orden 701000 de esta solicitud servirá para el caso «intercambiado»

const DESC = 'Estimados cordial saludo\n\n\nSolicito apoyo con el cambio del precio promedio de la operación de referencia RF000001.\n\nPrecio a modificar: 5,3262 USD'
const META = { mailbox: 'buzon-de-prueba', folder: 'Prueba correos', entry_id: 'ENTRY-1', store_id: 'STORE-1', internet_message_id: '<abc@x>', sender: 'helpeople@example.test', assignment_number: '700100', business_refs: ['RF000001'], phone_extension: '1111' }
const ingest = (o = {}) => {
  const d = { id: 'm-1', at: '2026-11-10T09:00:00-05:00', subject: 'Asignación de Servicio No. 700100', req: '700100', order: '699300', user: 'user-a', name: null, to: 'user-a@example.test',
    who: 'Solicitante de prueba', phone: '1111 - EXT 1111', loc: 'Sede Principal', desc: DESC, cs: 'Solicito apoyo con el cambio del precio promedio', meta: META, ...o }
  return sudo(`select public.ingest_assignment_email($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as r`,
    [d.id, d.at, d.subject, d.req, d.order, d.user, d.name, d.to, d.who, d.phone, d.loc, d.desc, d.cs, JSON.stringify(d.meta)]).then((x) => x.rows[0].r, (x) => ({ error: x.message }))
}
const caseOf = async (rid) => (await sudo(`select c.*, cm.case_status from public.cases c join public.case_management cm on cm.case_id = c.id where c.request_id = $1`, [rid])).rows[0]
const mailOf = async (id) => (await sudo(`select status, error, case_id, payload from public.processed_emails where message_id = $1`, [id])).rows[0]

console.log('# Solicitud que coincide con Base SN1')
let r = await ingest()
let c = await caseOf('700100')
check('crea el caso y Base SN1 completa aplicación (catálogo), vencimiento y estado de Helpeople', r.status === 'creado' && r.sn1 === 'coincide'
  && c.application === 'APP ALFA' && c.due_at && c.case_status === 'Abierta', JSON.stringify(r))
check('conserva los datos del correo: ID, orden, asunto original, solicitante, teléfono, ubicación y descripción completa',
  c.order_number === '699300' && c.email_subject === 'Asignación de Servicio No. 700100' && c.affected_user === 'Solicitante de prueba'
  && c.phone === '1111 - EXT 1111' && c.location === 'Sede Principal' && c.description === DESC)
check('sin marca de validación pendiente', !c.migration_flags.includes('pendiente_validacion_sn1'))
let m = await mailOf('m-1')
check('el mensaje queda registrado con sus metadatos originales (buzón, carpeta, EntryID, StoreID, número de asignación, referencias)',
  m.status === 'creado' && m.payload.metadata.folder === 'Prueba correos' && m.payload.metadata.entry_id === 'ENTRY-1' && m.payload.metadata.store_id === 'STORE-1'
  && m.payload.metadata.assignment_number === '700100' && m.payload.metadata.business_refs[0] === 'RF000001' && m.payload.description === DESC && m.payload.sn1 === 'coincide')
const inbox = await as(A, `select request_id, subject, origin from public.case_list where request_id = '700100'`)
check('el caso aparece en la bandeja de su analista con ID y asunto', inbox.rows?.length === 1 && inbox.rows[0].subject.startsWith('Solicito apoyo') && inbox.rows[0].origin === 'correo', JSON.stringify(inbox))
check('otro analista no lo ve (RLS)', (await as(B, `select 1 from public.case_list where request_id = '700100'`)).rows?.length === 0)
check('el analista no puede leer el mensaje original guardado', Boolean((await as(A, `select payload from public.processed_emails`)).error))

console.log('\n# Identificadores contradictorios: revisión, sin caso')
r = await ingest({ id: 'm-2', subject: 'Asignación de Servicio No. 700200', req: '700200', order: '123456' })
check('la orden del correo no coincide con la de Base SN1 → revisión con motivo y sin caso', r.status === 'revision' && /no coincide/.test(r.reason) && !(await caseOf('700200')), JSON.stringify(r))
r = await ingest({ id: 'm-3', subject: 'Asignación de Servicio No. 701000', req: '701000', order: '700300' })
check('los números parecen intercambiados (el del asunto es una orden en Base SN1) → revisión, sin caso', r.status === 'revision' && /intercambiados/.test(r.reason) && !(await caseOf('701000')), JSON.stringify(r))
m = await mailOf('m-3')
check('el correo en revisión se conserva con su contenido', m.status === 'revision' && m.payload.description === DESC && m.case_id === null)

console.log('\n# Sin coincidencia en Base SN1')
r = await ingest({ id: 'm-4', subject: 'Asignación de Servicio No. 515752', req: '515752', order: '514911' })
c = await caseOf('515752')
check('crea el caso marcado «pendiente_validacion_sn1», sin aplicación ni vencimiento inventados', r.status === 'creado' && r.sn1 === 'sin_coincidencia'
  && c.migration_flags.includes('pendiente_validacion_sn1') && c.application === null && c.due_at === null && c.order_number === '514911', JSON.stringify(r))
await sn1('515752', '514911')
c = await caseOf('515752')
check('cuando el reporte de Helpeople trae la solicitud, la marca se quita', !c.migration_flags.includes('pendiente_validacion_sn1'))
await ingest({ id: 'm-5', subject: 'Asignación de Servicio No. 515800', req: '515800', order: '514950' })
await sn1('515800', '999999')
c = await caseOf('515800')
check('si Base SN1 trae otra orden, el caso queda marcado «orden_distinta_sn1» y conserva la del correo', c.migration_flags.includes('orden_distinta_sn1')
  && !c.migration_flags.includes('pendiente_validacion_sn1') && c.order_number === '514950')

console.log('\n# Reenvío')
await sudo(`update public.helpeople_requests set order_number = '123456' where request_id = '700200'`)
r = await ingest({ id: 'm-2', subject: 'Asignación de Servicio No. 700200', req: '700200', order: '123456' })
check('un mensaje en revisión se reevalúa al reenviarlo (ya corregido Base SN1) y crea el caso una sola vez', r.status === 'creado'
  && (await sudo(`select count(*)::int n from public.processed_emails where message_id = 'm-2'`)).rows[0].n === 1
  && (await sudo(`select count(*)::int n from public.cases where request_id = '700200'`)).rows[0].n === 1, JSON.stringify(r))
check('un mensaje ya creado no se reevalúa', (await ingest({ id: 'm-2', subject: 'x', req: '700200', order: '123456' })).status === 'duplicado')

// ---------------------------------------------------------------------------
console.log('\n# Asignación automática por el nombre completo del saludo (migración 20261112000000_asignacion_por_nombre.sql)')
const JF = '00000000-0000-0000-0000-0000000000f1'
const JF2 = '00000000-0000-0000-0000-0000000000f2'
const L = '00000000-0000-0000-0000-0000000000f3'
await sudo(`insert into auth.users values ($1, 'jfpitto@example.test')`, [JF])
await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, 'jfpitto', 'Johann Fernando Pitto Giraldo', 'jfpitto@example.test')`, [JF])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'ANALYST_N2'`, [JF])
await sudo(`insert into auth.users values ($1, 'lider@example.test')`, [L])
await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, 'lider-n2', 'Líder de Prueba', 'lider@example.test')`, [L])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'LEADER_N2'`, [L])
const byName = (n, name, extra = {}) => ingest({ id: `n-${n}`, subject: `Asignación de Servicio No. ${800000 + n}`, req: String(800000 + n), order: null, user: null, to: 'otra.persona@example.test', name, ...extra })
const ownerOf = (n) => caseOf(String(800000 + n))
const NOMBRE = 'Johann Fernando Pitto Giraldo'

r = await byName(1, NOMBRE)
const c1 = await ownerOf(1)
check('caso 1: el nombre completo del saludo asigna el caso al perfil jfpitto (owner_id real)', r.status === 'creado' && r.assigned === true && r.owner_result === 'asignado' && c1.owner_id === JF, JSON.stringify(r))
check('caso 1: el destinatario del correo es otra persona y no cambia el analista (se conserva como metadato)', c1.assigned_recipient === 'otra.persona@example.test' && c1.owner_id === JF)
check('caso 1: el caso asignado no queda marcado como pendiente; el nombre del saludo se conserva aparte y el dueño histórico (legacy_owner) no se toca', !c1.migration_flags.includes('analista_sin_identificar') && c1.legacy_owner === null && c1.email_owner_name === NOMBRE)
const ev1 = (await sudo(`select event_type from public.case_audit_log where case_id = $1`, [c1.id])).rows.map((x) => x.event_type)
check('caso 1: el historial de la trazabilidad registra la creación y la asignación', ev1.includes('CASE_CREATED') && (ev1.includes('ASSIGNED') || ev1.includes('REASSIGNED')), JSON.stringify(ev1))
check('caso 1: el caso aparece en la bandeja del analista (RLS) y no en la de otro', (await as(JF, `select id from public.cases where id = $1`, [c1.id])).rows?.length === 1 && (await as(B, `select id from public.cases where id = $1`, [c1.id])).rows?.length === 0)
check('caso 1: la resolución queda registrada en el correo procesado', (await mailOf('n-1')).payload.owner_resolution.result === 'asignado' && (await mailOf('n-1')).payload.owner_resolution.owner_id === JF)

r = await byName(2, 'JOHANN FERNANDO PITTO GIRALDO')
check('caso 2: mayúsculas distintas → mismo perfil', r.assigned === true && (await ownerOf(2)).owner_id === JF)
r = await byName(3, 'Johann   Fernando   Pitto   Giraldo')
check('caso 3: espacios adicionales → mismo perfil', r.assigned === true && (await ownerOf(3)).owner_id === JF)
r = await byName(31, 'johann fernando pitto giraldo')
check('minúsculas → mismo perfil', r.assigned === true && (await ownerOf(31)).owner_id === JF)

r = await byName(4, 'Johann')
const c4 = await ownerOf(4)
check('caso 4: un nombre parcial NO asigna; el caso ingresa pendiente, con el nombre conservado y el motivo', r.status === 'creado' && r.assigned === false && r.owner_result === 'sin_coincidencia'
  && c4.owner_id === null && c4.email_owner_name === 'Johann' && c4.legacy_owner === null && c4.migration_flags.includes('analista_sin_identificar'), JSON.stringify(r))
r = await byName(41, 'Johann Fernando')
check('nombre y segundo nombre sin apellidos tampoco asigna (no hay coincidencias parciales)', r.assigned === false && (await ownerOf(41)).owner_id === null)

r = await byName(5, 'Analista No Registrado')
const c5 = await ownerOf(5)
check('caso 5: analista inexistente → caso pendiente, nombre extraído conservado y motivo registrado', r.status === 'creado' && r.assigned === false && c5.owner_id === null
  && c5.email_owner_name === 'Analista No Registrado' && c5.legacy_owner === null && (await mailOf('n-5')).payload.owner_resolution.result === 'sin_coincidencia' && (await mailOf('n-5')).payload.owner_resolution.name === 'Analista No Registrado')
check('caso 5: el caso pendiente aparece como inconsistencia «Sin responsable asignado» para el líder',
  ((await as(L, `select reason from public.case_inconsistencies where request_id = '800005'`)).rows ?? []).some((x) => /Sin responsable/.test(x.reason)))

await sudo(`insert into auth.users values ($1, 'jfpitto2@example.test')`, [JF2])
await sudo(`insert into public.profiles (id, username, full_name, email) values ($1, 'jfpitto-otro', 'JOHANN  FERNANDO Pitto Giraldo', 'jfpitto2@example.test')`, [JF2])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'ANALYST_N2'`, [JF2])
r = await byName(6, NOMBRE)
const c6 = await ownerOf(6)
check('caso 6: con dos perfiles coincidentes NO se elige ninguno', r.status === 'creado' && r.assigned === false && r.owner_result === 'ambiguo' && c6.owner_id === null && c6.email_owner_name === NOMBRE && c6.legacy_owner === null, JSON.stringify(r))
await sudo(`update public.profiles set is_active = false where id = $1`, [JF2])
r = await byName(61, NOMBRE)
check('un perfil inactivo no cuenta: el otro queda como único coincidente y se asigna', r.assigned === true && (await ownerOf(61)).owner_id === JF)
await sudo(`update public.profiles set is_active = true where id = $1`, [JF2])
await sudo(`delete from public.user_roles where user_id = $1`, [JF2])
await sudo(`insert into public.user_roles select $1, id from public.roles where code = 'LEADER_N2'`, [JF2])
r = await byName(62, NOMBRE)
check('un perfil sin rol de analista no cuenta como coincidencia', r.assigned === true && (await ownerOf(62)).owner_id === JF)

r = await ingest({ id: 'n-8', subject: 'Asignación de Servicio No. 800008', req: '800008', order: null, name: NOMBRE, user: 'user-a', to: 'user-a@example.test', meta: { ...META, sender: 'user-b@example.test' } })
const c8 = await ownerOf(8)
check('caso 8: aunque remitente y destinatario (user-a) sean otras personas, el caso va al analista del saludo, no a user-a', r.assigned === true && c8.owner_id === JF && c8.owner_id !== A, JSON.stringify(r))
r = await ingest({ id: 'n-81', subject: 'Asignación de Servicio No. 800081', req: '800081', order: null, name: 'Nombre Que No Existe', user: 'user-a', to: 'user-a@example.test' })
check('un usuario enviado NO rescata un nombre sin coincidencia (no se asigna a otro analista)', r.assigned === false && (await ownerOf(81)).owner_id === null)
r = await ingest({ id: 'n-82', subject: 'Asignación de Servicio No. 800082', req: '800082', order: null, name: null, user: 'user-b', to: null })
check('sin nombre en el correo, el usuario fijado a propósito (--dueno-fijo) sí se acepta', r.assigned === true && r.owner_result === 'asignado_por_usuario' && (await ownerOf(82)).owner_id === B)
r = await ingest({ id: 'n-83', subject: 'Asignación de Servicio No. 800083', req: '800083', order: null, name: null, user: null, to: 'user-a@example.test' })
check('sin nombre ni usuario fijado el caso queda pendiente aunque el destinatario sea un analista', r.assigned === false && r.owner_result === 'sin_nombre' && (await ownerOf(83)).owner_id === null)

const x9 = await ingest({ id: 'n-9', subject: 'Asignación de Servicio No. 800009', req: '800009', order: '799111', name: NOMBRE })
const c9 = await ownerOf(9)
check('solicitud y orden siguen siendo campos independientes y los datos originales del correo se conservan',
  x9.status === 'creado' && c9.request_id === '800009' && c9.order_number === '799111' && c9.email_subject === 'Asignación de Servicio No. 800009' && c9.description === DESC && c9.owner_id === JF)
check('el mismo correo reenviado no duplica el caso ni reasigna', (await byName(1, 'Analista No Registrado')).status === 'duplicado' && (await ownerOf(1)).owner_id === JF)

const asg = await as(L, `update public.cases set owner_id = $1 where request_id = '800005'`, [JF])
const c5b = await ownerOf(5)
check('al asignar manualmente un caso pendiente se retira la marca «analista_sin_identificar»', !asg.error && c5b.owner_id === JF && !c5b.migration_flags.includes('analista_sin_identificar'), asg.error ?? '')
check('los usuarios de la plataforma no pueden usar la función de resolución', Boolean((await as(L, `select * from public.resolve_analyst_by_name('x')`)).error))

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
