// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
const b = await chromium.launch(); const errs = []
const jwt = (sub) => 'x.' + Buffer.from(JSON.stringify({ sub, role: 'authenticated', exp: 4102444800 })).toString('base64url') + '.y'
const UID = '11111111-1111-1111-1111-111111111111'
const calls = []
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } })
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
const row = (i) => ({ id: `c${i}`, request_id: `REQ-${100 + i}`, subject: `Caso ${i}`, application: 'APP ALFA', status: 'En gestión', owner_id: UID, owner_name: 'Ana Analista', affected_user: 'Usuario X', priority: 'Alta', management_status: 'Diagnostico SN2', helpeople_status: 'Abierta', last_managed_at: '2026-10-22T09:15:00+00:00', due_eff: '2026-10-01T10:00:00+00:00', due_status: 'vencido', origin: 'manual' })
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  const user = { id: UID, email: 'ana@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const json = (data, extra = {}) => route.fulfill({ status: 200, headers: { ...cors, ...extra }, body: JSON.stringify(data) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  if (path === '/rest/v1/profiles') { const r = { id: UID, username: 'ana', full_name: 'Ana', email: 'a@example.test', is_active: true }; return json(single ? r : [r]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'ANALYST_N2', role_permissions: ['cases.read.own', 'cases.manage.own', 'audit.read.own'].map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/case_list') {
    calls.push({ method, search: decodeURIComponent(url.search) })
    if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/7' } })
    const offset = Number(url.searchParams.get('offset') ?? 0)
    return json(Array.from({ length: 10 }, (_, i) => row(offset + i)), { 'content-range': `${offset}-${offset + 9}/37` })
  }
  if (path === '/rest/v1/management_statuses') return json([{ name: 'Diagnostico SN2', category: 'en_gestion', is_closing: false }])
  if (path === '/rest/v1/error_types') return json([])
  if (path === '/rest/v1/helpeople_statuses') return json([{ name: 'Abierta' }, { name: 'Suspendida' }, { name: 'Cerrada' }])
  if (path === '/rest/v1/applications') return json([{ name: 'APP ALFA' }, { name: 'APP BETA' }])
  if (path === '/rest/v1/case_audit_log') {
    calls.push({ method, search: decodeURIComponent(url.search), audit: true })
    return json([{ id: 5, case_id: 'c1', event_type: 'NOVELTY', description: 'Novedad de gestión registrada', actor_name: 'Ana', created_at: '2026-10-22T09:15:00+00:00', field: 'observations', new_value: 'Algo', cases: { request_id: 'REQ-101', owner_id: UID } }], { 'content-range': '0-0/1' })
  }
  // Rutas que usa la bandeja/ficha desde la Fase 9: columnas extra de case_full, catálogo de proveedores, parámetro de días sin gestión.
  // helpeople_requests responde vacío, como la RLS real para un analista (solo lo lee quien puede importar).
  if (path === '/rest/v1/case_full') return json([])
  if (path === '/rest/v1/providers') return json([{ name: 'PROVEEDOR ALFA' }])
  if (path === '/rest/v1/app_parameters') return json(single ? { value: '5' } : [{ value: '5' }])
  if (path === '/rest/v1/helpeople_requests') return json([])
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await p.goto(`${MOCK}/`); await p.waitForURL(/login/)
await p.getByLabel('Correo electrónico').fill('ana@example.test'); await p.getByLabel('Contraseña', { exact: true }).fill('x'); await p.getByRole('button', { name: 'Iniciar sesión' }).click()
await p.waitForSelector('table'); await p.getByText('37 casos encontrados').waitFor()
const first = calls.find((c) => c.method === 'GET')
ok('la bandeja pide una página al servidor con la vista, el orden y el límite', first && /status=in\.\(Asignado,En[ +]gestión\)/.test(first.search) && /order=last_managed_at\.desc\.nullslast/.test(first.search) && /limit=10/.test(first.search) && /owner_id=eq\./.test(first.search), first?.search)
ok('el total sale del servidor (37) y la paginación lo refleja', await p.getByText('1–10 de 37').isVisible())
await p.getByRole('button', { name: /next page|siguiente|Go to next page/i }).click(); await p.getByText('11–20 de 37').waitFor()
ok('cambiar de página pide el siguiente bloque (offset=10)', calls.some((c) => c.method === 'GET' && /offset=10/.test(c.search) && /limit=10/.test(c.search)))
await p.getByRole('columnheader', { name: /Cumplimiento SLA/ }).getByRole('button').click(); await p.waitForTimeout(500)
ok('ordenar por Cumplimiento SLA ordena en el servidor y vuelve a la primera página', calls.some((c) => /order=sla_status\.asc\.nullslast/.test(c.search) && /offset=0/.test(c.search)))
await p.getByLabel('Buscar casos').fill('REQ-1,(x)'); await p.waitForTimeout(800)
ok('la búsqueda viaja saneada y solo tras la pausa', calls.some((c) => /or=\(request_id\.ilike\.\*REQ-1[ +]x\*,subject\.ilike\./.test(c.search)), JSON.stringify(calls.slice(-2)))
await p.getByLabel('Cumplimiento SLA').click(); await p.getByRole('option', { name: 'No cumple' }).click(); await p.waitForTimeout(500)
ok('el filtro de Cumplimiento SLA usa la columna de la base', calls.some((c) => /sla_status=eq\.no_cumple/.test(c.search)))
await p.getByLabel('Aplicación').click(); await p.getByRole('option', { name: 'APP BETA' }).click(); await p.waitForTimeout(500)
ok('el filtro de aplicación sale del catálogo y se envía al servidor', calls.some((c) => /application=eq\.APP[ +]BETA/.test(c.search)))
const head = calls.filter((c) => c.method === 'HEAD')
ok('el resumen usa conteos de la base (HEAD) por vista y por Cumplimiento SLA', head.length >= 6 && head.some((c) => /sla_status=eq\.no_cumple/.test(c.search)) && head.some((c) => /sla_status=eq\.cumple/.test(c.search)), JSON.stringify(head.map((h) => h.search)))
ok('el menú muestra el conteo que devolvió el servidor', (await p.getByRole('link', { name: /^Mis casos asignados/ }).first().innerText()).includes('7'))
await p.goto(`${MOCK}/activity`); await p.getByText('1 evento encontrado').waitFor()
await p.getByLabel('Desde').fill('2026-10-01'); await p.getByLabel('Hasta').fill('2026-10-31')
await p.getByLabel('Tipo de evento').click(); await p.getByRole('option', { name: 'Novedades' }).click(); await p.waitForTimeout(600)
const au = calls.filter((c) => c.audit).pop()
ok('la trazabilidad filtra por fecha (hora de Bogotá) y tipo en el servidor', /created_at=gte\.2026-10-01T00:00:00-05:00/.test(au.search) && /created_at=lt\.2026-11-01T00:00:00-05:00/.test(au.search) && /event_type=in\.\(NOVELTY\)/.test(au.search), au.search)
ok('sin errores de consola', errs.length === 0, JSON.stringify(errs.slice(0, 2)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
