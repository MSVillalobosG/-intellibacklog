// Prueba local de la migración (esquema, RLS, triggers y auditoría) con PostgreSQL en WASM.
// Uso:  npm i --no-save @electric-sql/pglite  &&  node supabase/tests/local-rls-test.mjs
// Simula auth.uid() con el claim `request.jwt.claim.sub`. NO sustituye una prueba en un proyecto Supabase real.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const db = new PGlite()
let failures = 0
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`) }

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`)
const migrations = readdirSync(path.join(dir, '../migrations')).filter((f) => f.endsWith('.sql')).sort()
for (const file of migrations) await db.exec(readFileSync(path.join(dir, '../migrations', file), 'utf8'))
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
const sudo = (sql, params = []) => db.query(sql, params)

// 1. El líder crea un caso asignado al analista A.
let r = await as('L', `insert into public.cases (request_id, subject, application, owner_id, is_demo) values ('T-001','Asunto','Atlas',$1,true) returning id`, [U.A])
check('el líder puede crear y asignar un caso', !r.error, r.error)
const caseId = r.res.rows[0].id
const audit = async () => (await sudo(`select event_type, field, old_value, new_value, actor_name from public.case_audit_log where case_id=$1 order by id`, [caseId])).rows
let rows = await audit()
check('creación y asignación quedan en auditoría', rows.map((x) => x.event_type).join() === 'CASE_CREATED,ASSIGNED', JSON.stringify(rows))
check('se creó la fila de gestión y la asignación abierta', (await sudo(`select (select count(*) from public.case_management where case_id=$1) m, (select count(*) from public.case_assignments where case_id=$1 and unassigned_at is null) a`, [caseId])).rows[0].m == 1)

// 2. Visibilidad.
const count = async (u, t = 'cases') => (await as(u, `select count(*)::int n from public.${t}`)).res?.rows[0].n
check('analista A ve su caso', (await count('A')) === 1)
check('analista B no ve el caso de A', (await count('B')) === 0)
check('líder ve el caso del equipo', (await count('L')) === 1)
check('admin no ve casos por defecto', (await count('D')) === 0)
check('anon no puede leer casos', Boolean((await as('anon', 'select * from public.cases')).error))
check('B no ve auditoría ajena', (await count('B', 'case_audit_log')) === 0)
check('A ve la auditoría de su caso', (await count('A', 'case_audit_log')) === 2)

// 3. Escritura.
r = await as('B', `update public.case_management set priority='Alta' where case_id=$1 returning case_id`, [caseId])
check('B no puede modificar la gestión de A', !r.error && r.res.rows.length === 0, r.error)
r = await as('L', `update public.case_management set priority='Alta' where case_id=$1 returning case_id`, [caseId])
check('el líder no modifica la gestión (solo consulta)', !r.error && r.res.rows.length === 0, r.error)
r = await as('A', `update public.case_management set priority='Alta', current_management_status='En análisis', case_status='Aceptada', observations='Primera novedad' where case_id=$1 returning last_managed_at, updated_by`, [caseId])
check('A actualiza su gestión', !r.error && r.res.rows.length === 1, r.error)
check('last_managed_at lo fija el trigger y updated_by sale de auth.uid()', r.res?.rows[0].last_managed_at && r.res.rows[0].updated_by === U.A)
rows = (await audit()).slice(2)
check('un evento por campo cambiado, con el actor autenticado', rows.length === 4 && rows.every((x) => x.actor_name === 'Analista A'), JSON.stringify(rows))
check('evento NOVELTY con valor nuevo', rows.some((x) => x.event_type === 'NOVELTY' && x.new_value === 'Primera novedad'))
check('evento PRIORITY_CHANGED con anterior y nuevo', rows.some((x) => x.event_type === 'PRIORITY_CHANGED' && x.old_value === null && x.new_value === 'Alta'))

const before = (await audit()).length
const lm1 = (await sudo(`select last_managed_at from public.case_management where case_id=$1`, [caseId])).rows[0].last_managed_at
await as('A', `update public.case_management set priority='Alta', observations='Primera novedad' where case_id=$1`, [caseId])
const lm2 = (await sudo(`select last_managed_at from public.case_management where case_id=$1`, [caseId])).rows[0].last_managed_at
check('guardar sin cambios no genera eventos ni cambia last_managed_at', (await audit()).length === before && String(lm1) === String(lm2))

await as('A', `update public.case_management set case_status='Cerrada' where case_id=$1`, [caseId])
let m = (await sudo(`select closed_at from public.case_management where case_id=$1`, [caseId])).rows[0]
check('cerrar fija closed_at y registra CASE_CLOSED', m.closed_at && (await audit()).some((x) => x.event_type === 'CASE_CLOSED'))
await as('A', `update public.case_management set case_status='Abierta' where case_id=$1`, [caseId])
m = (await sudo(`select closed_at from public.case_management where case_id=$1`, [caseId])).rows[0]
check('reabrir limpia closed_at y registra CASE_REOPENED', !m.closed_at && (await audit()).some((x) => x.event_type === 'CASE_REOPENED'))

// 4. Operaciones no permitidas.
check('A no puede actualizar la auditoría', Boolean((await as('A', `update public.case_audit_log set description='x'`)).error))
check('A no puede borrar la auditoría', Boolean((await as('A', `delete from public.case_audit_log`)).error))
check('A no puede insertar eventos falsos', Boolean((await as('A', `insert into public.case_audit_log (case_id, actor_name, event_type, description) values ($1,'x','NOVELTY','x')`, [caseId])).error))
check('ni siquiera el propietario de la tabla altera eventos', await db.query(`update public.case_audit_log set description='x'`).then(() => false, (e) => /no se puede modificar/.test(e.message)))
check('ni lo trunca', await db.query(`truncate public.case_audit_log`).then(() => false, (e) => /no se puede modificar/.test(e.message)))
check('A no puede editar columnas protegidas de cases', Boolean((await as('A', `update public.cases set subject='hack' where id=$1`, [caseId])).error))
r = await as('A', `update public.cases set owner_id=$2 where id=$1 returning id`, [caseId, U.B])
check('A no puede reasignarse casos', !r.error && r.res.rows.length === 0, r.error)
check('A no puede escribir last_managed_at directamente', Boolean((await as('A', `update public.case_management set last_managed_at=now() where case_id=$1`, [caseId])).error))
check('A no puede asignarse roles', Boolean((await as('A', `insert into public.user_roles select $1, id from public.roles where code='ADMIN'`, [U.A])).error))
check('A no puede editar perfiles', Boolean((await as('A', `update public.profiles set is_active=true`)).error))
check('A no puede crear casos', Boolean((await as('A', `insert into public.cases (request_id, owner_id) values ('X',$1)`, [U.A])).error))
check('A no puede borrar casos', Boolean((await as('A', `delete from public.cases`)).error))
check('A no ve los roles de otros', (await count('A', 'user_roles')) === 1)
check('admin ve todos los user_roles', (await count('D', 'user_roles')) === 4)
check('A no puede ejecutar write_audit', Boolean((await as('A', `select public.write_audit($1,'NOVELTY',null,null,null,null,'x')`, [caseId])).error))

// 5. Reasignación por el líder.
r = await as('L', `update public.cases set owner_id=$2 where id=$1 returning id`, [caseId, U.B])
check('el líder reasigna el caso', !r.error && r.res.rows.length === 1, r.error)
check('REASSIGNED registrado con anterior y nuevo', (await audit()).some((x) => x.event_type === 'REASSIGNED' && x.old_value === 'Analista A' && x.new_value === 'Analista B'))
check('asignación anterior cerrada y una sola abierta', (await sudo(`select count(*) filter (where unassigned_at is null)::int open, count(*)::int total from public.case_assignments where case_id=$1`, [caseId])).rows[0].open === 1)
check('tras reasignar: B ve el caso y A no', (await count('B')) === 1 && (await count('A')) === 0)

// 6. Cuenta desactivada.
await sudo(`update public.profiles set is_active=false where id=$1`, [U.B])
check('un usuario desactivado no ve casos', (await count('B')) === 0)

console.log(failures === 0 ? '\nTodas las comprobaciones pasaron.' : `\n${failures} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
