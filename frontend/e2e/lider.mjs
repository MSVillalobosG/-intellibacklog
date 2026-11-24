// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
const b = await chromium.launch(); const errs = []
const jwt = (sub) => 'x.' + Buffer.from(JSON.stringify({ sub, role: 'authenticated', exp: 4102444800 })).toString('base64url') + '.y'
const UID = '22222222-2222-2222-2222-222222222222'
const calls = []
const p = await b.newPage({ viewport: { width: 1600, height: 1000 } })
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
const perms = ['cases.read.team', 'cases.create', 'cases.assign', 'audit.read.team', 'reports.read', 'cases.manage.team', 'cases.reopen', 'cases.void']
const metrics = { open: 12, due_soon: 3, overdue: 2, sla_cumple_open: 7, sla_no_cumple_open: 4, sla_sin_dato_open: 1, closed: 30, closed_this_month: 4, sla_pct: 88.5, first_delivery_pct: 74.2, technological_pct: 40, non_technological_pct: 60, without_root_cause_pct: 5.5, customer_affected: 6, outage_minutes: 125,
  load_by_analyst: [{ name: 'Analista Uno', count: 7 }, { name: 'Analista Dos', count: 5 }], by_application: [{ name: 'GESTOR', count: 9 }, { name: 'SIFI', count: 6 }], top_root_causes: [{ name: 'Falla de aplicación - prueba', count: 8 }], monthly_trend: [{ month: '2026-09', received: 10, closed: 8 }, { month: '2026-10', received: 14, closed: 12 }] }
const incRow = (i) => ({ id: `c${i}`, request_id: `REQ-${i}`, subject: 'x', application: 'GESTOR', status: 'En gestión', owner_name: null, management_status: 'Diagnostico SN2', helpeople_status: 'Cerrada', due_eff: '2026-10-01T10:00:00+00:00', last_managed_at: null, reason_code: 'sin_dueno', reason: 'Sin responsable asignado' })
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  let body = null; try { body = req.postDataJSON() } catch { /* sin cuerpo */ }
  const user = { id: UID, email: 'lider@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const json = (data, extra = {}) => route.fulfill({ status: 200, headers: { ...cors, ...extra }, body: JSON.stringify(data) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  if (path === '/rest/v1/profiles') { const r = { id: UID, username: 'lider', full_name: 'Líder Demo', email: 'l@example.test', is_active: true }; return json(single ? r : [r]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'LEADER_N2', role_permissions: perms.map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/case_list') return method === 'HEAD' ? route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/3' } }) : json([], { 'content-range': '*/0' })
  if (path === '/rest/v1/case_inconsistencies') { calls.push({ path, search: decodeURIComponent(url.search) }); return json([incRow(1), incRow(2)], { 'content-range': '0-1/2' }) }
  if (path === '/rest/v1/case_full') { calls.push({ path, search: decodeURIComponent(url.search) }); return json([{ id: 'c1', request_id: 'REQ-1', application: 'GESTOR', customer_affected: true, last_managed_at: '2026-10-22T09:15:00+00:00', solution_minutes: 45 }], { 'content-range': '0-0/1' }) }
  if (path === '/rest/v1/rpc/list_assignable_analysts') return json([{ id: 'u1', full_name: 'Analista Uno' }, { id: 'u2', full_name: 'Analista Dos' }])
  if (path === '/rest/v1/rpc/dashboard_metrics') { calls.push({ path, body }); return json(metrics) }
  if (path === '/rest/v1/applications') return json([{ name: 'GESTOR' }, { name: 'SIFI' }])
  if (path === '/rest/v1/cases' && method === 'PATCH') { calls.push({ path, method, search: decodeURIComponent(url.search), body }); return json([{ id: 'c1' }, { id: 'c2' }]) }
  if (path === '/rest/v1/cases') { const r = { id: 'c1', request_id: 'REQ-1', subject: 'Caso cerrado', application: 'GESTOR', application_id: 'a1', status: 'Cerrado', owner_id: 'u1', owner: { full_name: 'Analista Uno' }, origin: 'manual', related_request_ids: [], case_management: { current_management_status: 'Cerrada', closed_at: '2026-10-22T09:15:00+00:00' } }; return json(single ? r : [r]) }
  if (path === '/rest/v1/management_statuses') return json([{ name: 'Diagnostico SN2', category: 'en_gestion', is_closing: false }, { name: 'Cerrada', category: 'cerrado', is_closing: true }])
  if (path === '/rest/v1/error_types') return json([])
  if (path === '/rest/v1/helpeople_statuses') return json([{ name: 'Abierta' }, { name: 'Suspendida' }, { name: 'Cerrada' }])
  if (path === '/rest/v1/root_cause_catalog') return json([])
  if (path === '/rest/v1/case_audit_log') return json([])
  if (path.startsWith('/rest/v1/rpc/')) { calls.push({ path, body }); return route.fulfill({ status: 204, headers: cors }) }
  // Rutas que pide la bandeja desde la Fase 9 (catálogo de proveedores y parámetro de días sin gestión).
  if (path === '/rest/v1/providers') return json([{ name: 'PROVEEDOR ALFA' }])
  if (path === '/rest/v1/app_parameters') return json(single ? { value: '5' } : [{ value: '5' }])
  if (path === '/rest/v1/helpeople_requests') return json([])
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await p.goto(`${MOCK}/`); await p.waitForURL(/login/)
await p.getByLabel('Correo electrónico').fill('lider@example.test'); await p.getByLabel('Contraseña', { exact: true }).fill('x'); await p.getByRole('button', { name: 'Iniciar sesión' }).click()
await p.getByRole('link', { name: 'Tablero' }).waitFor()
ok('el menú del líder incluye Tablero, Vista completa e Inconsistencias', await p.getByRole('link', { name: 'Vista completa' }).isVisible() && await p.getByRole('link', { name: /Inconsistencias/ }).isVisible())
ok('el líder no ve la gestión de usuarios (admin)', (await p.getByText('Gestión de usuarios').count()) === 0)
// tablero
await p.getByRole('link', { name: 'Tablero' }).click(); await p.getByText('Casos abiertos', { exact: true }).waitFor()
ok('el tablero muestra los indicadores de la base', await p.getByText('88,5 %').isVisible() && await p.getByText('Abiertos que no cumplen SLA', { exact: true }).first().isVisible() && await p.getByText('Cerrados en el mes').isVisible())
ok('hay gráficos y cada uno tiene su tabla de datos', (await p.locator('details summary', { hasText: 'Ver datos' }).count()) === 5 && (await p.locator('svg.recharts-surface').count()) >= 5)
await p.getByLabel('Aplicación', { exact: true }).click(); await p.getByRole('option', { name: 'SIFI' }).click(); await p.waitForTimeout(500)
ok('los filtros del tablero viajan como parámetros de la función', calls.some((c) => c.path.endsWith('/dashboard_metrics') && c.body.p_application === 'SIFI'))
// inconsistencias
await p.getByRole('link', { name: /Inconsistencias/ }).click(); await p.getByText('2 inconsistencias').waitFor()
await p.getByLabel('Motivo').click(); await p.getByRole('option', { name: 'Sin responsable' }).click(); await p.waitForTimeout(500)
ok('filtrar por motivo se hace en el servidor', calls.some((c) => c.path.endsWith('/case_inconsistencies') && /reason_code=eq\.sin_dueno/.test(c.search)))
await p.getByRole('checkbox', { name: 'Seleccionar todos los casos de la página' }).check()
await p.getByRole('button', { name: /Reasignar \(2\)/ }).click()
const dlg = p.getByRole('dialog', { name: /Reasignar/ }); await dlg.getByRole('combobox').click(); await p.getByRole('option', { name: 'Analista Dos' }).click()
await dlg.getByRole('button', { name: 'Reasignar', exact: true }).click(); await p.getByText('2 casos reasignados a Analista Dos.').waitFor()
const patch = calls.find((c) => c.method === 'PATCH')
ok('reasignar actualiza el responsable de todos los casos en una sola petición', patch && patch.body.owner_id === 'u2' && /id=in\.\(c1,c2\)/.test(patch.search), JSON.stringify(patch))
// vista completa
await p.getByRole('link', { name: 'Vista completa' }).click(); await p.getByRole('columnheader', { name: /IDSOLICITUD/ }).waitFor()
const headers = await p.getByRole('columnheader').allInnerTexts()
ok('la vista completa trae las columnas del Excel en su orden original', headers.indexOf('IDSOLICITUD') === 0 && headers[2] === 'APLICACIÓN' && headers[3] === 'DUEÑO DEL CASO' && headers.some((h) => h === 'ESTADO ACTUAL GESTIÓN'), headers.slice(0, 5).join('|'))
ok('muestra booleanos como Sí/No y fechas legibles', await p.getByRole('cell', { name: 'Sí' }).first().isVisible())
await p.getByLabel('Filtrar APLICACIÓN', { exact: true }).fill('GEST'); await p.getByLabel('Filtrar Afecto al cliente(S/N)').click(); await p.getByRole('option', { name: 'Sí' }).click(); await p.waitForTimeout(600)
const full = calls.filter((c) => c.path.endsWith('/case_full')).pop()
ok('los filtros por columna viajan al servidor (texto, sí/no)', /application=ilike\.\*GEST\*/.test(full.search) && /customer_affected=eq\.true/.test(full.search), full.search)
await p.getByRole('button', { name: /Columnas/ }).click(); await p.getByRole('checkbox', { name: /^HELPDESK PROVEEDOR/ }).uncheck(); await p.keyboard.press('Escape')
ok('se pueden ocultar columnas', !(await p.getByRole('columnheader').allInnerTexts()).includes('HELPDESK PROVEEDOR'))
// reabrir
await p.goto(`${MOCK}/cases/c1`); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor()
ok('un caso cerrado ofrece Reabrir y Anular al líder', await p.getByRole('button', { name: 'Reabrir caso' }).isEnabled() && await p.getByRole('button', { name: 'Anular caso' }).isEnabled())
await p.getByRole('button', { name: 'Reabrir caso' }).click(); const rd = p.getByRole('dialog', { name: 'Reabrir caso' })
await rd.getByLabel(/Motivo/).fill('no'); ok('el motivo corto bloquea el botón', await rd.getByRole('button', { name: 'Reabrir caso' }).isDisabled())
await rd.getByLabel(/Motivo/).fill('Falta documentar la causa'); await rd.getByRole('button', { name: 'Reabrir caso' }).click(); await p.getByText(/Caso reabierto/).waitFor()
ok('reabrir llama al procedimiento con el motivo', calls.some((c) => c.path.endsWith('/rpc/reopen_case') && c.body.p_case_id === 'c1' && c.body.p_reason === 'Falta documentar la causa'))
ok('sin errores de consola', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
