// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
const b = await chromium.launch(); const errs = []
const jwt = (sub) => 'x.' + Buffer.from(JSON.stringify({ sub, role: 'authenticated', exp: 4102444800 })).toString('base64url') + '.y'
const UID = '33333333-3333-3333-3333-333333333333'
const calls = []
const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage()
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
const params = [['days_without_management', '5'], ['days_without_provider_response', '5'], ['hours_due_soon', '48'], ['solution_time_mode', 'calendario'], ['priority_source', 'analista'], ['helpeople_owner_column', 'USUARIO RADICA'], ['helpeople_unregistered_mode', 'sin_registrar'], ['first_response_rule', 'primer_evento']].map(([key, value]) => ({ key, value, description: key }))
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  let body = null; try { body = req.postDataJSON() } catch { /* sin cuerpo */ }
  if (path.startsWith('/rest/v1') && method !== 'GET') calls.push({ method, path, search: decodeURIComponent(url.search), body })
  const user = { id: UID, email: 'a@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const json = (data, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(data) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  if (path === '/rest/v1/profiles') { const r = { id: UID, username: 'admin', full_name: 'Admin Prueba', email: 'a@example.test', is_active: true }; return json(single ? r : [r]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'ADMIN', role_permissions: ['users.manage', 'roles.manage', 'catalogs.manage', 'parameters.manage'].map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/app_parameters') {
    if (method === 'PATCH') { if (body.value === '0') return json({ code: 'P0001', message: 'El valor debe ser un número entero de días entre 1 y 365.' }, 400); return json([{ key: 'x' }]) }
    return json(params)
  }
  if (path === '/rest/v1/management_statuses') {
    if (method === 'POST') return json([{ id: 9 }], 201)
    if (method === 'PATCH') return json({ code: 'P0001', message: 'Este estado lo usan las reglas del sistema y no se puede desactivar.' }, 400)
    return json([{ id: 1, name: 'Diagnostico SN2', category: 'en_gestion', sort_order: 1, is_closing: false, is_active: true }, { id: 2, name: 'Pendiente Respuesta Usuario', category: 'pendiente_tercero', sort_order: 2, is_closing: false, is_active: true }, { id: 8, name: 'Cerrada', category: 'cerrado', sort_order: 8, is_closing: true, is_active: true }])
  }
  if (path === '/rest/v1/providers') return json([{ id: 'p1', name: 'ITC', is_active: true }])
  if (path === '/rest/v1/applications') {
    if (method === 'PATCH') return json([{ id: 'a1' }])
    return json([{ id: 'a1', name: 'SIFI', is_active: true, provider_id: 'p1', providers: { name: 'ITC' }, application_aliases: [{ alias: 'Sifi Antiguo' }] }])
  }
  if (path === '/rest/v1/application_aliases') return json([{ alias: 'x' }], 201)
  if (path === '/rest/v1/root_cause_catalog') {
    if (method === 'POST') return json([{ id: 'n' }], 201)
    calls.push({ t: 'rc', search: decodeURIComponent(url.search) })
    return json([{ id: 'r1', code: 'CIT1', group_name: 'Tecnológico', final_cause: 'Falla de aplicación - prueba', is_active: true, applications: { name: 'SIFI' } }], 200, { 'content-range': '0-0/903' })
  }
  if (path === '/rest/v1/case_list') return method === 'HEAD' ? route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/0' } }) : json([], 200, { 'content-range': '*/0' })
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await p.goto(`${MOCK}/`); await p.waitForURL(/login/)
await p.getByLabel('Correo electrónico').fill('a@example.test'); await p.getByLabel('Contraseña', { exact: true }).fill('x'); await p.getByRole('button', { name: 'Iniciar sesión' }).click()
await p.getByRole('link', { name: 'Catálogos' }).waitFor()
ok('el administrador ve Usuarios, Catálogos y Parámetros y ninguna bandeja de casos', await p.getByRole('link', { name: 'Parámetros' }).isVisible() && (await p.getByRole('link', { name: /Mis casos asignados|Bandeja del equipo/ }).count()) === 0)
await p.getByRole('link', { name: 'Parámetros' }).click(); await p.getByText('Días sin gestión', { exact: true }).waitFor()
ok('los parámetros aún no implementados se muestran fijos, sin edición', await p.getByText('Minutos calendario', { exact: true }).isVisible() && (await p.getByRole('spinbutton').count()) === 3)
const days = p.getByLabel('Días sin gestión', { exact: true })
await days.fill('0'); await p.getByRole('button', { name: 'Guardar' }).first().click()
await p.getByText('El valor debe ser un número entero de días entre 1 y 365.').waitFor()
ok('un valor rechazado por la base se muestra tal cual', true)
await days.fill('7'); await p.getByRole('button', { name: 'Guardar' }).first().click(); await p.getByText('Guardado.').waitFor()
ok('guardar envía el nuevo valor del parámetro', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/app_parameters' && c.body.value === '7' && /key=eq\.days_without_management/.test(c.search)))
await p.getByRole('link', { name: 'Catálogos' }).click(); await p.getByRole('tab', { name: 'Aplicaciones' }).waitFor()
await p.getByText('Sifi Antiguo').waitFor()
ok('aplicaciones: muestra proveedor, equivalencias y estado', await p.getByText('Sifi Antiguo').isVisible() && await p.getByRole('switch', { name: 'Desactivar SIFI' }).isChecked())
await p.getByLabel('Equivalencia de nombre para SIFI').fill('Sifi Viejo'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('agregar una equivalencia la guarda', calls.some((c) => c.path === '/rest/v1/application_aliases' && c.body.alias === 'Sifi Viejo' && c.body.application_id === 'a1'))
await p.getByRole('tab', { name: 'Estados de gestión' }).click(); await p.getByText('Cerrada (cierra el caso)').waitFor()
ok('los estados del sistema no se pueden desactivar desde la pantalla', await p.getByRole('switch', { name: 'Desactivar Cerrada' }).isDisabled() && await p.getByRole('switch', { name: 'Desactivar Diagnostico SN2' }).isDisabled() && await p.getByRole('switch', { name: 'Desactivar Pendiente Respuesta Usuario' }).isEnabled())
await p.getByLabel('Nuevo estado de gestión').fill('Pendiente Prueba'); await p.getByRole('button', { name: 'Agregar' }).click(); await p.waitForTimeout(400)
const st = calls.find((c) => c.method === 'POST' && c.path === '/rest/v1/management_statuses')
ok('crear un estado envía nombre, categoría y orden (nunca como estado de cierre)', st && st.body.name === 'Pendiente Prueba' && st.body.category === 'pendiente_tercero' && st.body.is_closing === false && st.body.sort_order === 4, JSON.stringify(st))
await p.getByRole('switch', { name: 'Desactivar Pendiente Respuesta Usuario' }).click(); await p.getByText('Este estado lo usan las reglas del sistema').waitFor()
ok('un rechazo de la base al desactivar se muestra tal cual', true)
await p.getByRole('tab', { name: 'Causas raíz' }).click(); await p.getByText('903 causas raíz', { exact: false }).waitFor()
await p.getByLabel('Buscar por código o texto').fill('CIT'); await p.waitForTimeout(500)
ok('las causas raíz se listan, buscan y paginan en el servidor (903)', calls.some((c) => c.t === 'rc' && /or=\(code\.ilike\.\*CIT\*,final_cause\.ilike\.\*CIT\*\)/.test(c.search) && /limit=20/.test(c.search)) && await p.getByText('1–20 de 903').isVisible())
ok('sin errores de consola', errs.filter((e) => !/No se pudo/.test(e)).length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
