// Prueba local del catálogo base (generado desde el Excel) y de los casos de demostración, con PostgreSQL en WASM.
// NO sustituye una prueba en un proyecto Supabase real.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const db = new PGlite()
let failures = 0
let total = 0
const check = (name, ok, extra = '') => { total++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`) }
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]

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
const catalogSql = readFileSync(path.join(dir, '../supabase/migrations/20261105010000_catalogo_base.sql'), 'utf8')
const header = catalogSql.match(/Aplicaciones: (\d+) · Proveedores: (\d+) · Equivalencias: (\d+) · Causas raíz cargadas: (\d+)/)
const [apps, providers, aliases, causes] = header.slice(1).map(Number)

console.log('\n# Catálogo base')
check('proveedores cargados', (await one(`select count(*)::int n from public.providers`)).n === providers && providers === 7)
check('aplicaciones cargadas (incluye PIP Corfi y SET-FX Corfi)', (await one(`select count(*)::int n from public.applications`)).n === apps
  && (await one(`select count(*)::int n from public.applications where name in ('PIP Corfi','SET-FX Corfi')`)).n === 2)
check('equivalencias cargadas', (await one(`select count(*)::int n from public.application_aliases`)).n === aliases)
check('causas raíz cargadas (903 filas reales de las 905 del Excel: sin encabezado ni fila vacía)', (await one(`select count(*)::int n from public.root_cause_catalog`)).n === causes && causes === 903)
check('todas las causas tienen aplicación, código, grupo válido y causa final', (await one(`select count(*)::int n from public.root_cause_catalog
  where application_id is null or code = '' or final_cause = '' or group_name not in ('Tecnológico','No tecnológico')`)).n === 0)
const resolve = async (name) => (await one(`select public.resolve_application($1) id`, [name])).id
const same = async (a, b) => { const x = await resolve(a); return x !== null && x === (await resolve(b)) }
check('E-TRADING = Etrading = ETRADING', await same('E-TRADING', 'Etrading') && await same('ETRADING', 'E-TRADING'))
check('ORION = Orion, NEFFI = Neffi, SET-FX = Set Fx', await same('ORION', 'Orion') && await same('NEFFI', 'Neffi') && await same('SET-FX', 'Set Fx'))
check('CALYPSO Corfi = Calypso, X-TREAM = XSTREAM, LINKWORK = LinkWord', await same('CALYPSO Corfi', 'Calypso') && await same('X-TREAM', 'XSTREAM') && await same('LINKWORK', 'LinkWord'))
check('una aplicación desconocida no se resuelve', (await resolve('Inventada')) === null)
const providerOf = async (app) => (await one(`select p.name from public.applications a left join public.providers p on p.id = a.provider_id where a.name = $1`, [app]))?.name ?? null
const expected = { 'CALYPSO Corfi': 'NASDAQ', SIFI: 'ITC', PROMETEO: 'SCRIPTIA', 'COR INTERNO': 'DATA IFX', 'E-TRADING': 'DATA IFX', LINKWORK: 'LINKPORT', NEFFI: 'IDEA', 'ONE ID': 'DAVINCI' }
check('proveedor por aplicación según la hoja parametros', (await Promise.all(Object.entries(expected).map(async ([a, p]) => (await providerOf(a)) === p))).every(Boolean))
check('las demás aplicaciones quedan sin proveedor (se configuran desde administración)', (await providerOf('GESTOR')) === null && (await providerOf('PROMETEO Corfi')) === null)
check('no hay causas con la misma (aplicación, código, causa final)', (await one(`select count(*)::int n from (select 1 from public.root_cause_catalog group by application_id, code, final_cause having count(*) > 1) d`)).n === 0)
await db.exec(catalogSql)
check('el catálogo es idempotente: volver a cargarlo no duplica nada', (await one(`select (select count(*) from public.applications)::int a, (select count(*) from public.root_cause_catalog)::int c, (select count(*) from public.application_aliases)::int l, (select count(*) from public.providers)::int p`)).c === causes
  && (await one(`select count(*)::int n from public.applications`)).n === apps && (await one(`select count(*)::int n from public.providers`)).n === providers)

console.log('\n# Casos de demostración')
for (const [i, k] of ['a', 'b'].entries()) {
  const id = `00000000-0000-0000-0000-00000000000${k}`
  await db.query(`insert into auth.users values ($1,$2)`, [id, `analista${i + 1}@ejemplo.com`])
  await db.query(`insert into public.profiles (id, username, full_name, email) values ($1,$2,$3,$4)`, [id, `analista-${i + 1}`, `Analista Demo ${i + 1}`, `analista${i + 1}@ejemplo.com`])
  await db.query(`insert into public.user_roles select $1, id from public.roles where code='ANALYST_N2'`, [id])
}
const seed = readFileSync(path.join(dir, '../scripts/seed_demo_cases.sql'), 'utf8')
await db.exec(seed)
const n = async (where) => (await one(`select count(*)::int n from public.cases c join public.case_management m on m.case_id = c.id where ${where}`)).n
check('se crean 40 casos de demostración marcados como demo', (await n(`c.is_demo and c.origin = 'demo'`)) === 40)
check('cubre los 8 estados de gestión', (await one(`select count(distinct current_management_status)::int n from public.case_management where current_management_status is not null`)).n === 8)
check('hay casos recién asignados (sin estado de gestión)', (await n(`m.current_management_status is null and c.status = 'Asignado'`)) === 3)
check('el estado de la lista sale del estado de gestión', (await n(`c.status = 'Cerrado'`)) === 19 && (await n(`c.status = 'Escalado'`)) === 5 && (await n(`c.status = 'Anulado'`)) === 1)
check('cubre las 15 aplicaciones principales', (await one(`select count(distinct application_id)::int n from public.cases`)).n >= 15)
check('escalamientos: 4 al proveedor (con proveedor calculado), 1 al administrador y 2 a N3', (await n(`m.provider_name is not null`)) === 4
  && (await n(`m.current_management_status = 'Escalado Al Administrador'`)) === 1 && (await n(`m.escalated_to_n3`)) === 2)
check('cierres completos con causa raíz del catálogo de su aplicación', (await one(`select count(*)::int n from public.cases c join public.case_management m on m.case_id = c.id
  join public.root_cause_catalog rc on rc.id = m.root_cause_id where rc.application_id = c.application_id and m.closed_at is not null and m.solution_minutes >= 0`)).n === 16)
check('cierres incompletos: 3 sin causa raíz (2 sin causa y 1 sin datos de cierre)', (await n(`m.current_management_status = 'Cerrada' and m.root_cause_id is null`)) === 3)
check('inconsistencias con Helpeople en ambos sentidos (cerrado↔abierto/suspendido)', (await n(`m.current_management_status = 'Cerrada' and m.case_status <> 'Cerrada'`)) === 2
  && (await n(`m.current_management_status <> 'Cerrada' and m.case_status = 'Cerrada'`)) === 2)
check('vencidos aún abiertos, abiertos sin gestión y escalados sin respuesta reciente', (await n(`c.due_at < now() - interval '1 day' and m.current_management_status <> 'Cerrada'`)) === 2
  && (await n(`m.last_managed_at < now() - interval '10 days' and m.current_management_status not in ('Cerrada')`)) >= 2
  && (await n(`m.current_management_status = 'Escalado Al Proveedor' and (m.last_provider_response_at is null or m.last_provider_response_at < now() - interval '5 days')`)) === 2)
check('casos sin dueño asignado', (await n(`c.owner_id is null`)) === 2)
check('un caso anulado con su motivo', (await n(`c.voided_at is not null and c.void_reason is not null`)) === 1)
check('el historial solo tiene eventos reales (creación y asignación), sin eventos inventados', (await one(`select count(*)::int n from public.case_audit_log where event_type not in ('CASE_CREATED','ASSIGNED')`)).n === 0)
check('la marca de importación queda apagada en todos los casos', (await n(`c.import_bypass`)) === 0)
await db.exec(seed)
check('el seed es idempotente: volver a ejecutarlo no duplica casos', (await n(`c.is_demo`)) === 40)

console.log('\n# Herramientas del líder sobre los casos de demostración')
const LEADER = '00000000-0000-0000-0000-00000000000c'
await db.query(`insert into auth.users values ($1,'lider@ejemplo.com')`, [LEADER])
await db.query(`insert into public.profiles (id, username, full_name, email) values ($1,'lider','Líder Demo','lider@ejemplo.com')`, [LEADER])
await db.query(`insert into public.user_roles select $1, id from public.roles where code='LEADER_N2'`, [LEADER])
async function asLeader(sql, params = []) {
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [LEADER])
  try { return (await db.query(sql, params)).rows } finally { await db.exec('reset role') }
}
const reasons = async (code) => (await asLeader(`select count(*)::int n from public.case_inconsistencies where reason_code=$1`, [code]))[0].n
check('inconsistencia: cerrado en la plataforma y abierto/suspendido en Helpeople (2)', (await reasons('cerrado_helpeople_abierto')) === 2)
check('inconsistencia: abierto en la plataforma y cerrado en Helpeople (2)', (await reasons('abierto_helpeople_cerrado')) === 2)
check('inconsistencia: cerrado sin causa raíz (3) y con cierre incompleto (1)', (await reasons('cerrado_sin_causa_raiz')) === 3 && (await reasons('cierre_incompleto')) === 1)
const noCumplenAbiertos = (await asLeader(`select count(*)::int n from public.cases where voided_at is null and sla_met = false and status in ('Asignado','En gestión','Pendiente de tercero','Escalado')`))[0].n
check('inconsistencia: abiertos que no cumplen SLA según Helpeople (uno por caso), sin gestión (más de 5 días) y sin responsable (2); ya no hay motivo por vencimiento',
  (await reasons('sla_no_cumple')) === noCumplenAbiertos && (await reasons('vencido_abierto')) === 0 && (await reasons('sin_gestion')) >= 2 && (await reasons('sin_dueno')) === 2,
  JSON.stringify([await reasons('sla_no_cumple'), noCumplenAbiertos]))
check('inconsistencia: escalado al proveedor sin respuesta reciente (2)', (await reasons('proveedor_sin_respuesta')) === 2)
check('los casos anulados no aparecen en inconsistencias', (await asLeader(`select count(*)::int n from public.case_inconsistencies where request_id = 'DEMO-2026-040'`))[0].n === 0)
await db.query(`update public.app_parameters set value='30' where key='days_without_management'`)
check('el umbral de días sin gestión sale de los parámetros', (await reasons('sin_gestion')) === 0)
await db.query(`update public.app_parameters set value='5' where key='days_without_management'`)
const m = (await asLeader(`select public.dashboard_metrics() as m`))[0].m
check('tablero: abiertos, vencidos y cerrados', m.open === 20 && m.overdue === 3 && m.closed === 19, JSON.stringify(m))
check('tablero: primera entrega, grupos de causa raíz y sin causa raíz', m.first_delivery_pct !== null && m.technological_pct !== null && Math.round(m.without_root_cause_pct) === 16, JSON.stringify(m))
check('tablero: afectaciones al cliente e indisponibilidad', m.customer_affected === 2 && Number(m.outage_minutes) === 65, JSON.stringify(m))
check('tablero: carga por analista, casos por aplicación, top causas y tendencia', m.load_by_analyst.length >= 2 && m.by_application.length >= 15 && m.top_root_causes.length > 0 && m.monthly_trend.length > 0)
const f = (await asLeader(`select public.dashboard_metrics(null, null, 'GESTOR', null) as m`))[0].m
check('tablero: el filtro por aplicación se aplica en la base', f.by_application.length === 1 && f.by_application[0].name === 'GESTOR')
check('tablero: el filtro por fechas se aplica en la base', (await asLeader(`select public.dashboard_metrics('2000-01-01', '2000-12-31', null, null) as m`))[0].m.open === 0)
check('vista completa: 40 casos con las columnas del Excel', (await asLeader(`select count(*)::int n from public.case_full where request_id like 'DEMO-%'`))[0].n === 40)
check('analistas asignables: solo analistas activos del área', (await asLeader(`select count(*)::int n from public.list_assignable_analysts()`))[0].n === 2)
await db.exec('set role authenticated'); await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, ['00000000-0000-0000-0000-00000000000a'])
const noList = await db.query(`select count(*)::int n from public.list_assignable_analysts()`).then((r) => r.rows[0].n, () => -1)
const noMetrics = await db.query(`select public.dashboard_metrics() as m`).then((r) => r.rows[0].m.open, () => -1)
await db.exec('reset role')
const ownOpen = (await one(`select count(*)::int n from public.cases where owner_id = '00000000-0000-0000-0000-00000000000a' and status in ('Asignado','En gestión','Pendiente de tercero','Escalado')`)).n
check('un analista no puede listar analistas y el tablero solo le muestra lo suyo', noList === 0 && noMetrics === ownOpen && ownOpen > 0 && ownOpen < 20, `${noList} ${noMetrics} ${ownOpen}`)

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
