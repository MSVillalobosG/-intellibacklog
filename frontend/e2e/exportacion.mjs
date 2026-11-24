// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
import ExcelJS from 'exceljs'
const S = TMP
const b = await chromium.launch(); const errs = []
const jwt = (sub) => 'x.' + Buffer.from(JSON.stringify({ sub, role: 'authenticated', exp: 4102444800 })).toString('base64url') + '.y'
const UID = '22222222-2222-2222-2222-222222222222'
const calls = []
const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 1000 } })
const p = await ctx.newPage()
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
let perms = ['cases.read.team', 'cases.assign', 'audit.read.team', 'cases.import', 'cases.manage.team', 'cases.export.all']
const full = (i) => ({ id: `c${i}`, request_id: `REQ-${i}`, application: 'GESTOR', owner_name: 'Ana', subject: `Asunto ${i}`, customer_affected: i % 2 === 0, solution_minutes: 30 + i, received_by_n2_at: '2026-01-15T14:05:00+00:00', closed_at: null, migration_flags: [], status: 'En gestión' })
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  let body = null; try { body = req.postDataJSON() } catch { /* sin cuerpo */ }
  const user = { id: UID, email: 'l@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const json = (data, extra = {}) => route.fulfill({ status: 200, headers: { ...cors, ...extra }, body: JSON.stringify(data) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  if (path === '/rest/v1/profiles') { const r = { id: UID, username: 'u', full_name: 'Usuario Prueba', email: 'l@example.test', is_active: true }; return json(single ? r : [r]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'LEADER_N2', role_permissions: perms.map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/case_list') {
    if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/3' } })
    calls.push({ t: 'list', search: decodeURIComponent(url.search) })
    return json([1, 2, 3].map((i) => ({ id: `c${i}`, request_id: `REQ-${i}`, status: 'En gestión' })), { 'content-range': '0-2/3' })
  }
  if (path === '/rest/v1/case_full') {
    calls.push({ t: 'full', search: decodeURIComponent(url.search) })
    const ids = /id=in\.\((.*)\)/.exec(decodeURIComponent(url.search))?.[1]?.split(',')
    const rows = ids ? ids.map((id) => full(Number(id.slice(1)))) : [full(1), full(2), full(3)]
    return json(rows, { 'content-range': `0-${rows.length - 1}/${rows.length}` })
  }
  if (path === '/rest/v1/case_audit_log') { calls.push({ t: 'audit' }); return json([{ created_at: '2026-01-15T14:05:00+00:00', event_type: 'NOVELTY', field_label: 'Novedad de gestión', old_value: null, new_value: 'algo', description: 'Novedad registrada', actor_name: 'Ana', cases: { request_id: 'REQ-1' } }]) }
  if (path.endsWith('/rpc/dashboard_metrics')) { calls.push({ t: 'metrics' }); return json({ open: 3, due_soon: 1, overdue: 0, closed: 5, closed_this_month: 2, sla_pct: 80, first_delivery_pct: 70, technological_pct: 40, non_technological_pct: 60, without_root_cause_pct: 0, customer_affected: 1, outage_minutes: 10, load_by_analyst: [{ name: 'Ana', count: 3 }], by_application: [{ name: 'GESTOR', count: 3 }], top_root_causes: [], monthly_trend: [] }) }
  if (path === '/rest/v1/management_statuses' || path === '/rest/v1/error_types' || path === '/rest/v1/applications') return json([])
  if (path === '/rest/v1/helpeople_statuses') return json([{ name: 'Abierta' }, { name: 'Suspendida' }, { name: 'Cerrada' }])
  // Rutas que pide la bandeja desde la Fase 9 (catálogo de proveedores y parámetro de días sin gestión).
  if (path === '/rest/v1/providers') return json([{ name: 'PROVEEDOR ALFA' }])
  if (path === '/rest/v1/app_parameters') return json(single ? { value: '5' } : [{ value: '5' }])
  if (path === '/rest/v1/helpeople_requests') return json([])
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await p.goto(`${MOCK}/`); await p.waitForURL(/login/)
await p.getByLabel('Correo electrónico').fill('l@example.test'); await p.getByLabel('Contraseña', { exact: true }).fill('x'); await p.getByRole('button', { name: 'Iniciar sesión' }).click()
await p.getByRole('link', { name: 'Vista completa' }).click(); await p.getByRole('columnheader', { name: /IDSOLICITUD/ }).waitFor()
await p.getByLabel('Filtrar APLICACIÓN', { exact: true }).fill('GEST'); await p.waitForTimeout(600)
await p.getByRole('button', { name: 'Exportar a Excel' }).click()
const dlg = p.getByRole('dialog', { name: /Exportar/ })
ok('el diálogo muestra los filtros que se aplicarán', await dlg.getByText(/APLICACIÓN contiene "GEST"/).isVisible())
await dlg.getByRole('checkbox', { name: /Historial/ }).check()
const [download] = await Promise.all([p.waitForEvent('download'), dlg.getByRole('button', { name: 'Exportar', exact: true }).click()])
await download.saveAs(S + '/export_full.xlsx')
await dlg.getByText(/Archivo generado con 3 casos/).waitFor()
ok('el nombre del archivo lleva fecha y hora', /^Casos_completo_\d{8}_\d{4}\.xlsx$/.test(download.suggestedFilename()), download.suggestedFilename())
ok('la lectura respetó el filtro de pantalla', calls.some((c) => c.t === 'full' && /application=ilike\.\*GEST\*/.test(c.search) && /limit=1000/.test(c.search)))
const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(S + '/export_full.xlsx')
ok('hojas CASOS, Datos adicionales, Resumen e Historial', wb.worksheets.map((s) => s.name).join() === 'CASOS,Datos adicionales,Resumen,Historial', wb.worksheets.map((s) => s.name).join())
const ws = wb.getWorksheet('CASOS'); const headers = ws.getRow(1).values.slice(1)
const extra = wb.getWorksheet('Datos adicionales').getRow(1).values.slice(1)
ok('CASOS trae solo las 26 columnas del Excel en su orden; las propias de la plataforma van en «Datos adicionales»', headers[0] === 'IDSOLICITUD' && headers[2] === 'APLICACIÓN' && headers[25] === 'CAUSA RAIZ' && headers.length === 26 && extra[0] === 'IDSOLICITUD' && extra.includes('PRIORIDAD'), headers.length + ' ' + extra.join())
const r2 = ws.getRow(2)
ok('fechas y números como valores reales y S/N como Si/No', r2.getCell(18).value instanceof Date && typeof r2.getCell(17).value === 'number' && r2.getCell(14).value === 'No' && ws.getRow(3).getCell(14).value === 'Si')
ok('encabezado fijo y con el formato del Excel (color de encabezado)', ws.views[0]?.state === 'frozen' && ws.getRow(1).getCell(1).fill?.fgColor?.argb === 'FFB4C6E7')
ok('el Resumen trae los indicadores y los filtros usados', JSON.stringify(wb.getWorksheet('Resumen').getSheetValues()).includes('Cumplimiento SLA') && JSON.stringify(wb.getWorksheet('Resumen').getSheetValues()).includes('GEST'))
ok('el Historial trae los eventos con el ID del caso', wb.getWorksheet('Historial').getRow(2).getCell(1).value === 'REQ-1')
await dlg.getByRole('button', { name: 'Cerrar' }).click()
// Analista: exporta su bandeja
perms = ['cases.read.own', 'cases.manage.own', 'audit.read.own', 'cases.export.own']
calls.length = 0
await p.goto(`${MOCK}/`); await p.getByText('3 casos encontrados').waitFor().catch(() => null)
await p.reload(); await p.getByRole('button', { name: 'Exportar mis casos' }).waitFor()
await p.getByRole('button', { name: 'Exportar mis casos' }).click()
const dlg2 = p.getByRole('dialog', { name: /Exportar/ })
const [download2] = await Promise.all([p.waitForEvent('download'), dlg2.getByRole('button', { name: 'Exportar', exact: true }).click()])
await download2.saveAs(S + '/export_inbox.xlsx')
const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.readFile(S + '/export_inbox.xlsx')
ok('el analista exporta sus casos de la bandeja (ids filtrados → datos completos por id)', calls.some((c) => c.t === 'list') && calls.some((c) => c.t === 'full' && /id=in\.\(c1,c2,c3\)/.test(c.search)) && wb2.getWorksheet('CASOS').rowCount === 4 && wb2.worksheets.length === 3)
ok('sin errores de consola', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
