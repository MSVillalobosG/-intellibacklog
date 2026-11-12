// Carga los lotes generados por backend/scripts/migrar_historico.py en PostgreSQL local (PGlite) y comprueba el resultado.
// Se omite si no existen los lotes (dependen del Excel real, que no está en el repositorio). Los datos reales solo viven en memoria.
import { PGlite } from '@electric-sql/pglite'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const salida = path.join(dir, '../scripts/salida-migracion')
if (!existsSync(path.join(salida, 'informe-previo.json'))) {
  console.log('Migración del histórico: sin lotes generados (falta el Excel); prueba omitida.')
  process.exit(0)
}
const informe = JSON.parse(readFileSync(path.join(salida, 'informe-previo.json'), 'utf8'))
const db = new PGlite()
let failures = 0
let total = 0
const check = (name, ok, extra = '') => { total++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`) }
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
`)
for (const file of readdirSync(path.join(dir, '../supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(path.join(dir, '../supabase/migrations', file), 'utf8'))

// Perfiles de los analistas que aparecen como DUEÑO DEL CASO (solo los que pidió el informe; sin datos fijos en el repositorio).
const owners = informe.duenos_distintos.slice(0, -1) // el último queda sin perfil a propósito, para probar "dueño sin perfil"
for (const [i, username] of owners.entries()) {
  const id = `00000000-0000-0000-0000-0000000001${String(i).padStart(2, '0')}`
  await db.query(`insert into auth.users values ($1,$2)`, [id, `${username}@example.test`])
  await db.query(`insert into public.profiles (id, username, full_name, email) values ($1,$2,$3,$4)`, [id, username.toLowerCase(), `Analista ${i + 1}`, `${username}@example.test`])
}
const lotes = readdirSync(salida).filter((f) => /^lote-\d+\.sql$/.test(f)).sort()
const start = Date.now()
for (const lote of lotes) await db.exec(readFileSync(path.join(salida, lote), 'utf8'))
console.log(`${lotes.length} lotes cargados en ${((Date.now() - start) / 1000).toFixed(1)} s`)

const n = async (sql, params) => (await one(sql, params)).n
check(`se migraron los ${informe.casos_a_migrar} casos únicos (el ID repetido se rechazó en el informe)`, (await n(`select count(*)::int n from public.cases where origin = 'migracion'`)) === informe.casos_a_migrar && informe.rechazados.length === 1)
await db.exec(readFileSync(path.join(salida, 'lote-001.sql'), 'utf8'))
check('es idempotente: volver a ejecutar un lote no duplica nada', (await n(`select count(*)::int n from public.cases`)) === informe.casos_a_migrar)
check('cada caso tiene su gestión y un único evento de importación con las observaciones originales', (await n(`select count(*)::int n from public.case_management`)) === informe.casos_a_migrar
  && (await n(`select count(*)::int n from public.case_audit_log where event_type = 'IMPORTED'`)) === informe.casos_a_migrar
  && (await n(`select count(*)::int n from public.case_audit_log where event_type not in ('CASE_CREATED','ASSIGNED','IMPORTED')`)) === 0)
check('las observaciones largas se conservan completas (más de 1.000 caracteres)', (await n(`select count(*)::int n from public.case_management where length(observations) > 1000`)) > 150
  && (await n(`select max(length(observations))::int n from public.case_management`)) > 12000)
check('los casos sin dueño en el Excel quedan sin asignar', (await n(`select count(*)::int n from public.cases where owner_id is null and legacy_owner is null`)) === informe.sin_dueno)
check('el dueño sin perfil queda sin asignar con su usuario original guardado y marcado', (await n(`select count(*)::int n from public.cases where owner_id is null and legacy_owner is not null and 'dueno_sin_perfil' = any(migration_flags)`)) > 0)
check('los casos con dueño con perfil quedan asignados (con su asignación abierta)', (await n(`select count(*)::int n from public.cases where owner_id is not null`)) === (await n(`select count(*)::int n from public.case_assignments where unassigned_at is null`)))
check('los cerrados en Helpeople sin estado de gestión se migran como Cerrada con la marca «estado inferido»', (await n(`select count(*)::int n from public.cases where 'estado_inferido_migracion' = any(migration_flags)`)) >= 520
  && (await n(`select count(*)::int n from public.cases c join public.case_management m on m.case_id = c.id where 'estado_inferido_migracion' = any(c.migration_flags) and m.current_management_status = 'Cerrada'`)) === (await n(`select count(*)::int n from public.cases where 'estado_inferido_migracion' = any(migration_flags)`)))
check('los cierres migrados entran aunque falten campos (la validación de cierre solo aplica a cierres nuevos)', (await n(`select count(*)::int n from public.case_management where current_management_status = 'Cerrada' and root_cause_id is null and root_cause is null`)) > 100)
check('la causa raíz original se guarda siempre; se enlaza al catálogo solo si coincide y el resto queda «sin mapear»',
  (await n(`select count(*)::int n from public.case_management where root_cause_unmapped`)) > 0 && (await n(`select count(*)::int n from public.case_management where root_cause_id is not null`)) > 0
  && (await n(`select count(*)::int n from public.case_management where root_cause_id is null and not root_cause_unmapped and root_cause_original is not null`)) === 0
  && (await n(`select count(*)::int n from public.case_management where root_cause_original is not null and coalesce(root_cause, '') = '' `)) === 0)
check('lo enlazado coincide con la aplicación del caso', (await n(`select count(*)::int n from public.case_management m join public.cases c on c.id = m.case_id join public.root_cause_catalog r on r.id = m.root_cause_id where r.application_id is distinct from c.application_id`)) === 0)
check('no se inventan fechas: sin recepción en el Excel queda vacía, y no hay cierres ni gestiones con fecha de hoy', (await n(`select count(*)::int n from public.case_management where closed_at > now() - interval '1 day' or last_managed_at > now() - interval '1 day' or received_by_n2_at > now() - interval '1 day'`)) === 0
  && (await n(`select count(*)::int n from public.cases where received_at is null`)) > 0)
check('los casos con fechas sin hora quedan marcados para mostrarlas solo como fecha', (await n(`select count(*)::int n from public.cases where 'fechas_sin_hora' = any(migration_flags)`)) === informe.con_fechas_sin_hora)
check('los valores Sí/No en cualquier grafía se normalizan y lo que no se entiende queda vacío', (await n(`select count(*)::int n from public.case_management where correction_applied is not null`)) > 1900
  && (await n(`select count(*)::int n from public.case_management where caused_outage is true`)) >= 40)
check('los estados de Helpeople migrados usan el catálogo', (await n(`select count(*)::int n from public.case_management where case_status is not null and case_status not in (select name from public.helpeople_statuses)`)) === 0)
check('el estado de la lista sigue al estado de gestión', (await n(`select count(*)::int n from public.cases where status = 'Cerrado'`)) === (await n(`select count(*)::int n from public.case_management where current_management_status = 'Cerrada'`)))
check('el tipo de error se normaliza al catálogo ("Error De Usuario" y variantes)', (await n(`select count(*)::int n from public.case_management where error_type is not null and error_type_id is null`)) === 0)
const rep = (await db.query(`select reason_code, count(*)::int n from public.case_inconsistencies group by 1 order by 2 desc`)).rows
console.log('Inconsistencias:', rep.map((r) => `${r.reason_code}=${r.n}`).join(', '))
check('la bandeja de inconsistencias recoge sin dueño, cerrados sin causa y sin mapear', ['sin_dueno', 'cerrado_sin_causa_raiz', 'causa_sin_mapear', 'estado_inferido_migracion'].every((code) => rep.some((r) => r.reason_code === code && r.n > 0)))
const resumen = await one(`select
  count(*)::int total,
  count(*) filter (where c.status = 'Cerrado')::int cerrados,
  count(*) filter (where m.case_status = 'Cerrada')::int hp_cerrada,
  count(*) filter (where m.root_cause_id is not null)::int enlazadas,
  count(*) filter (where m.root_cause_unmapped)::int sin_mapear
  from public.cases c join public.case_management m on m.case_id = c.id`)
console.log('Resumen:', JSON.stringify(resumen))

console.log(failures === 0 ? `\nTodas las comprobaciones pasaron (${total}).` : `\n${failures} de ${total} comprobación(es) fallaron.`)
process.exit(failures === 0 ? 0 : 1)
