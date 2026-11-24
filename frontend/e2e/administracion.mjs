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
    if (method === 'PATCH') return body.is_active === false ? json({ code: 'P0001', message: 'Este estado lo usan las reglas del sistema y no se puede desactivar.' }, 400) : json([{ id: 2 }])
    return json([{ id: 1, name: 'Diagnostico SN2', category: 'en_gestion', sort_order: 1, is_closing: false, is_active: true }, { id: 2, name: 'Pendiente Respuesta Usuario', category: 'pendiente_tercero', sort_order: 2, is_closing: false, is_active: true }, { id: 8, name: 'Cerrada', category: 'cerrado', sort_order: 8, is_closing: true, is_active: true }])
  }
  if (path === '/rest/v1/providers') return method === 'PATCH' ? json([{ id: 'p1' }]) : json([{ id: 'p1', name: 'ITC', is_active: true }])
  if (path === '/rest/v1/error_types') return method === 'PATCH' ? json([{ id: 1 }]) : json([{ id: 1, name: 'Datos', is_active: true }])
  if (path === '/rest/v1/helpeople_statuses') {
    if (method === 'POST') return json([{ name: 'x' }], 201)
    if (method === 'PATCH') return json([{ name: 'x' }])
    return json([{ name: 'Abierta', sort_order: 1, is_active: true }, { name: 'En Pruebas', sort_order: 7, is_active: true }])
  }
  if (path === '/rest/v1/root_cause_groups') {
    if (method === 'POST') return json([{ id: 3 }], 201)
    if (method === 'PATCH') return body.is_active === false ? json({ code: 'P0001', message: 'Los grupos base no se pueden desactivar.' }, 400) : json([{ id: 3 }])
    return json([{ id: 1, name: 'Tecnológico', bucket: 'tecnologico', sort_order: 1, is_base: true, is_active: true }, { id: 3, name: 'Infraestructura', bucket: 'tecnologico', sort_order: 3, is_base: false, is_active: true }])
  }
  if (path === '/rest/v1/catalog_audit_log') return json([{ id: 1, catalog: 'Aplicaciones', entity: 'SIFI', action: 'renombrado', old_value: 'Sifi', new_value: 'SIFI', details: {}, actor_name: 'Admin Prueba', created_at: '2026-11-17T10:00:00Z' }])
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
await p.getByRole('link', { name: 'Parámetros' }).click(); await p.getByRole('tab', { name: 'Reglas del sistema' }).click(); await p.getByText('Días sin gestión', { exact: true }).waitFor()
ok('las reglas fijas se muestran sin edición y los umbrales siguen editables', await p.getByText('Minutos calendario', { exact: true }).isVisible() && (await p.getByRole('spinbutton').count()) === 3)
const days = p.getByLabel('Días sin gestión', { exact: true })
await days.fill('0'); await p.getByRole('button', { name: 'Guardar' }).first().click()
await p.getByText('El valor debe ser un número entero de días entre 1 y 365.').waitFor()
ok('un valor rechazado por la base se muestra tal cual', true)
await days.fill('7'); await p.getByRole('button', { name: 'Guardar' }).first().click(); await p.getByText('Guardado.').waitFor()
ok('guardar envía el nuevo valor del parámetro', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/app_parameters' && c.body.value === '7' && /key=eq\.days_without_management/.test(c.search)))
// Listas del Excel: estados de gestión
await p.getByRole('tab', { name: 'Estados de gestión' }).click(); await p.getByText('cierra el caso').waitFor()
ok('los estados del sistema no se pueden desactivar ni renombrar desde la pantalla', await p.getByRole('switch', { name: 'Desactivar Cerrada' }).isDisabled() && await p.getByRole('switch', { name: 'Desactivar Diagnostico SN2' }).isDisabled() && await p.getByRole('switch', { name: 'Desactivar Pendiente Respuesta Usuario' }).isEnabled()
  && (await p.getByRole('button', { name: 'Renombrar Cerrada' }).count()) === 0 && (await p.getByRole('button', { name: 'Renombrar Diagnostico SN2' }).count()) === 0 && await p.getByRole('button', { name: 'Renombrar Pendiente Respuesta Usuario' }).isVisible())
await p.getByLabel('Nuevo estado de gestión').fill('Pendiente Prueba'); await p.getByRole('button', { name: 'Agregar' }).click(); await p.waitForTimeout(400)
const st = calls.find((c) => c.method === 'POST' && c.path === '/rest/v1/management_statuses')
ok('crear un estado envía nombre, categoría y orden (nunca como estado de cierre)', st && st.body.name === 'Pendiente Prueba' && st.body.category === 'pendiente_tercero' && st.body.is_closing === false && st.body.sort_order === 9, JSON.stringify(st))
await p.getByRole('button', { name: 'Renombrar Pendiente Respuesta Usuario' }).click()
await p.getByLabel('Nuevo nombre de Pendiente Respuesta Usuario').fill('Pendiente Respuesta del Usuario'); await p.getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(400)
ok('renombrar un estado envía el nuevo nombre al estado elegido', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/management_statuses' && c.body.name === 'Pendiente Respuesta del Usuario' && /id=eq\.2/.test(c.search)))
await p.getByLabel('Categoría de Pendiente Respuesta Usuario').click(); await p.getByRole('option', { name: /Escalado/ }).click(); await p.waitForTimeout(400)
ok('cambiar la categoría de un estado la guarda', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/management_statuses' && c.body.category === 'escalado'))
await p.getByRole('switch', { name: 'Desactivar Pendiente Respuesta Usuario' }).click(); await p.getByText('Este estado lo usan las reglas del sistema').waitFor()
ok('un rechazo de la base al desactivar se muestra tal cual', true)
// Aplicaciones y proveedores
await p.getByRole('tab', { name: 'Aplicaciones y proveedores' }).click(); await p.getByText('Sifi Antiguo').waitFor()
ok('aplicaciones: muestra proveedor, equivalencias y estado', await p.getByText('Sifi Antiguo').isVisible() && await p.getByRole('switch', { name: 'Desactivar SIFI' }).isChecked() && await p.getByRole('switch', { name: 'Desactivar ITC' }).isChecked())
await p.getByLabel('Equivalencia de nombre para SIFI').fill('Sifi Viejo'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('agregar una equivalencia la guarda', calls.some((c) => c.path === '/rest/v1/application_aliases' && c.body.alias === 'Sifi Viejo' && c.body.application_id === 'a1'))
await p.getByRole('button', { name: 'Renombrar SIFI' }).click(); await p.getByLabel('Nuevo nombre de SIFI').fill('SIFI 2'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('renombrar una aplicación guarda el nombre', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/applications' && c.body.name === 'SIFI 2' && /id=eq\.a1/.test(c.search)))
await p.getByRole('button', { name: 'Renombrar ITC' }).click(); await p.getByLabel('Nuevo nombre de ITC').fill('ITC Colombia'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('renombrar un proveedor guarda el nombre', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/providers' && c.body.name === 'ITC Colombia'))
// Tipos de error
await p.getByRole('tab', { name: 'Tipos de error' }).click(); await p.getByRole('button', { name: 'Renombrar Datos' }).click()
await p.getByLabel('Nuevo nombre de Datos').fill('Datos erróneos'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
ok('renombrar un tipo de error guarda el nombre', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/error_types' && c.body.name === 'Datos erróneos'))
// Estados del caso
await p.getByRole('tab', { name: 'Estados del caso' }).click(); await p.getByText('En Pruebas').waitFor()
ok('los estados del caso que usan las reglas tienen candado y los demás se renombran', await p.getByRole('switch', { name: 'Desactivar Abierta' }).isDisabled() && (await p.getByRole('button', { name: 'Renombrar Abierta' }).count()) === 0 && await p.getByRole('button', { name: 'Renombrar En Pruebas' }).isVisible())
await p.getByLabel('Nuevo estado del caso').fill('En Validación'); await p.getByRole('button', { name: 'Agregar' }).click(); await p.waitForTimeout(400)
ok('crear un estado del caso envía nombre y orden', calls.some((c) => c.method === 'POST' && c.path === '/rest/v1/helpeople_statuses' && c.body.name === 'En Validación' && c.body.sort_order === 8))
await p.getByRole('switch', { name: 'Desactivar En Pruebas' }).click(); await p.waitForTimeout(400)
ok('desactivar un estado del caso lo guarda por su nombre', calls.some((c) => c.method === 'PATCH' && c.path === '/rest/v1/helpeople_statuses' && c.body.is_active === false && /name=eq\.En/.test(c.search)))
// Grupos de causa raíz
await p.getByRole('tab', { name: 'Grupos de causa raíz' }).click(); await p.getByText('Infraestructura').waitFor()
ok('los grupos base no se desactivan y los nuevos sí', await p.getByRole('switch', { name: 'Desactivar Tecnológico' }).isDisabled() && await p.getByRole('switch', { name: 'Desactivar Infraestructura' }).isEnabled())
await p.getByLabel('Nuevo grupo de causa raíz').fill('Usuario'); await p.getByRole('button', { name: 'Agregar' }).click(); await p.waitForTimeout(400)
ok('crear un grupo envía el nombre, el indicador (por defecto «otro») y el orden', calls.some((c) => c.method === 'POST' && c.path === '/rest/v1/root_cause_groups' && c.body.name === 'Usuario' && c.body.bucket === 'otro' && c.body.sort_order === 4))
// Respuestas y historial
await p.getByRole('tab', { name: 'Respuestas Sí / No' }).click()
ok('Sí/No se explican como respuestas fijas', await p.getByText('son fijas', { exact: false }).isVisible())
await p.getByRole('tab', { name: 'Historial de cambios' }).click(); await p.getByText('renombrado', { exact: true }).waitFor()
ok('el historial muestra quién cambió qué', await p.getByText('Admin Prueba').first().isVisible())
// Catálogos: solo causas raíz, con los grupos tomados de la base
await p.getByRole('link', { name: 'Catálogos' }).click()
await p.getByText('903 causas raíz', { exact: false }).waitFor()
await p.getByLabel('Buscar por código o texto').fill('CIT'); await p.waitForTimeout(500)
ok('las causas raíz se listan, buscan y paginan en el servidor (903)', calls.some((c) => c.t === 'rc' && /or=\(code\.ilike\.\*CIT\*,final_cause\.ilike\.\*CIT\*\)/.test(c.search) && /limit=20/.test(c.search)) && await p.getByText('1–20 de 903').isVisible())
ok('sin errores de consola', errs.filter((e) => !/No se pudo/.test(e)).length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
