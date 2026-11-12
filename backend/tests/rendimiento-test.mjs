// Prueba de rendimiento con 20.000 casos (y unos 100.000 eventos) en PostgreSQL local (PGlite), con RLS y como líder.
// PGlite es un solo hilo y más lento que Postgres real: los umbrales son holgados y solo detectan consultas que no escalan.
// Uso: node backend/tests/rendimiento-test.mjs [cantidad]
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const N = Number(process.argv[2] ?? 20000)
const db = new PGlite()
let failures = 0
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`) }

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
`)
for (const file of readdirSync(path.join(dir, '../supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(path.join(dir, '../supabase/migrations', file), 'utf8'))

const LEADER = '00000000-0000-0000-0000-0000000000f0'
const analysts = Array.from({ length: 6 }, (_, i) => `00000000-0000-0000-0000-0000000000a${i}`)
for (const [i, id] of [LEADER, ...analysts].entries()) {
  await db.query(`insert into auth.users values ($1,$2)`, [id, `u${i}@example.test`])
  await db.query(`insert into public.profiles (id, username, full_name, email) values ($1,$2,$3,$4)`, [id, `user-${i}`, i === 0 ? 'Líder' : `Analista ${i}`, `u${i}@example.test`])
  await db.query(`insert into public.user_roles select $1, id from public.roles where code = $2`, [id, i === 0 ? 'LEADER_N2' : 'ANALYST_N2'])
}

// Carga masiva con los triggers de usuario apagados (la lógica de los triggers ya está probada en otras pruebas).
let t = Date.now()
await db.exec('alter table public.cases disable trigger user; alter table public.case_management disable trigger user;')
await db.query(`
  insert into public.cases (request_id, application, application_id, subject, owner_id, affected_user, origin, received_at, due_at, status)
  select 'P-' || lpad(g::text, 6, '0'), a.name, a.id, 'Caso de rendimiento ' || g,
    (array[${analysts.map((id) => `'${id}'::uuid`).join(',')}])[1 + g % 6], 'Solicitante ' || (g % 500), 'migracion',
    now() - ((g % 400) || ' days')::interval, now() + (((g % 60) - 30) || ' days')::interval,
    (array['En gestión','Pendiente de tercero','Escalado','Cerrado','Cerrado','Cerrado'])[1 + g % 6]
  from generate_series(1, $1) g
  join lateral (select id, name from public.applications order by name offset (g % 20) limit 1) a on true`, [N])
await db.exec(`
  insert into public.case_management (case_id, current_management_status, case_status, priority, last_managed_at, closed_at, received_by_n2_at,
    customer_affected, caused_outage, correction_applied, resolved_on_first_delivery, error_type_id, root_cause_id, root_cause_group, root_cause)
  select c.id, case c.status when 'Cerrado' then 'Cerrada' when 'Escalado' then 'Escalado Al Proveedor' when 'Pendiente de tercero' then 'Pendiente Respuesta Usuario' else 'Diagnostico SN2' end,
    case when c.status = 'Cerrado' then 'Cerrada' else 'Abierta' end, (array['Alta','Media','Baja'])[1 + length(c.request_id) % 3],
    c.received_at + interval '2 days', case when c.status = 'Cerrado' then c.received_at + interval '3 days' end, c.received_at,
    case when c.status = 'Cerrado' then false end, case when c.status = 'Cerrado' then false end, case when c.status = 'Cerrado' then false end, case when c.status = 'Cerrado' then true end,
    case when c.status = 'Cerrado' then 1 end, rc.id, rc.group_name, rc.final_cause
  from public.cases c left join lateral (select id, group_name, final_cause from public.root_cause_catalog r where r.application_id = c.application_id order by code limit 1) rc on c.status = 'Cerrado' and c.request_id like '%5%' or false`)
await db.exec(`
  insert into public.case_audit_log (case_id, actor_name, event_type, description, created_at)
  select c.id, 'Analista', (array['STATUS_CHANGED','NOVELTY','ASSIGNED','PRIORITY_CHANGED','CASE_CREATED'])[1 + e], 'Evento de rendimiento', c.received_at + (e || ' hours')::interval
  from public.cases c, generate_series(0, 4) e`)
await db.exec('alter table public.cases enable trigger user; alter table public.case_management enable trigger user; analyze;')
console.log(`Carga de ${N} casos y ${N * 5} eventos: ${((Date.now() - t) / 1000).toFixed(1)} s`)

async function asLeader(sql, params = []) {
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [LEADER])
  try { return await db.query(sql, params) } finally { await db.exec('reset role') }
}
async function timed(name, limitMs, sql) {
  const start = Date.now()
  const r = await asLeader(sql)
  const ms = Date.now() - start
  check(`${name}: ${ms} ms (límite ${limitMs})`, ms < limitMs)
  return r
}

check(`el líder ve los ${N} casos (RLS)`, (await asLeader('select count(*)::int n from public.case_list')).rows[0].n === N)
await timed('bandeja: página 1 de «Mis casos asignados» ordenada por última gestión', 3000, `select * from public.case_list where status in ('Asignado','En gestión') order by last_managed_at desc nulls last, request_id limit 10`)
await timed('bandeja: total exacto de la vista', 3000, `select count(*) from public.case_list where status in ('Asignado','En gestión')`)
await timed('bandeja: página profunda (offset 5.000)', 4000, `select * from public.case_list where status in ('Asignado','En gestión','Pendiente de tercero','Escalado') order by due_eff asc nulls last, request_id limit 10 offset 5000`)
await timed('bandeja: búsqueda de texto en 4 columnas', 4000, `select * from public.case_list where request_id ilike '%00123%' or subject ilike '%00123%' or application ilike '%00123%' or affected_user ilike '%00123%' limit 10`)
await timed('bandeja: filtro por plazo vencido + conteo', 4000, `select count(*) from public.case_list where due_status = 'vencido'`)
await timed('resumen del menú: conteos por vista', 4000, `select (select count(*) from public.case_list where status = 'Pendiente de tercero'), (select count(*) from public.case_list where status = 'Escalado'), (select count(*) from public.case_list where status in ('Cerrado','Anulado'))`)
await timed('vista completa: filtro por aplicación, orden y página', 4000, `select * from public.case_full where application ilike '%a%' and voided_at is null order by received_by_n2_at desc nulls last, request_id limit 20`)
await timed('inconsistencias: total', 12000, `select count(*) from public.case_inconsistencies`)
await timed('inconsistencias: una página filtrada por motivo', 12000, `select * from public.case_inconsistencies where reason_code = 'vencido_abierto' order by due_eff, request_id limit 20`)
const metrics = await timed('tablero: todos los indicadores y gráficos', 12000, `select public.dashboard_metrics() as m`)
check('el tablero coincide con los datos cargados', metrics.rows[0].m.closed + metrics.rows[0].m.open === N)
await timed('trazabilidad: página de eventos más recientes con conteo', 4000, `select * from public.case_audit_log order by created_at desc, id desc limit 20`)
await timed('historial de un caso', 1500, `select * from public.case_audit_log where case_id = (select id from public.cases where request_id = 'P-000100') order by created_at, id`)

console.log(failures === 0 ? '\nRendimiento dentro de los límites.' : `\n${failures} consulta(s) fuera de los límites.`)
process.exit(failures === 0 ? 0 : 1)
