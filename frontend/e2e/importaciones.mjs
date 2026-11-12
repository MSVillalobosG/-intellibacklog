// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
import { writeFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
const S = TMP
const b = await chromium.launch(); const errs = []
const jwt = (sub) => 'x.' + Buffer.from(JSON.stringify({ sub, role: 'authenticated', exp: 4102444800 })).toString('base64url') + '.y'
const UID = '22222222-2222-2222-2222-222222222222'
const batches = []; const calls = []
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } })
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  let body = null; try { body = req.postDataJSON() } catch { /* sin cuerpo */ }
  const user = { id: UID, email: 'l@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const json = (data, extra = {}) => route.fulfill({ status: 200, headers: { ...cors, ...extra }, body: JSON.stringify(data) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  if (path === '/rest/v1/profiles') { const r = { id: UID, username: 'lider', full_name: 'Líder', email: 'l@example.test', is_active: true }; return json(single ? r : [r]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'LEADER_N2', role_permissions: ['cases.read.team', 'cases.assign', 'audit.read.team', 'cases.import', 'cases.manage.team'].map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/case_list') return method === 'HEAD' ? route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/0' } }) : json([], { 'content-range': '*/0' })
  if (path === '/rest/v1/imports') return json([{ id: 'i0', type: 'helpeople', file_name: 'anterior.xlsx', status: 'terminada', rows_read: 10, rows_created: 1, rows_updated: 7, rows_rejected: 1, rows_skipped: 1, details: [{ row: 3, request_id: '9', reason: 'La fila no tiene IDSOLICITUD.' }], created_at: '2026-10-20T10:00:00+00:00', finished_at: null }])
  if (path.endsWith('/rpc/start_import')) { calls.push({ fn: 'start', body }); return json('imp-1') }
  if (path.endsWith('/rpc/finish_import')) { calls.push({ fn: 'finish', body }); return route.fulfill({ status: 204, headers: cors }) }
  if (path.endsWith('/rpc/import_helpeople_batch')) { batches.push(body); return json({ read: body.p_rows.length, created: 0, updated: body.p_rows.length - 1, rejected: 1, skipped_not_n2: 0, unregistered: 0, errors: [{ row: 1, request_id: 'X', reason: 'Motivo de prueba' }] }) }
  if (path.endsWith('/rpc/import_root_causes_batch')) { batches.push(body); return json({ read: body.p_rows.length, created: body.p_rows.length, skipped_existing: 0, rejected: 0, errors: [] }) }
  if (path === '/rest/v1/management_statuses' || path === '/rest/v1/error_types' || path === '/rest/v1/applications') return json([])
  if (path === '/rest/v1/helpeople_statuses') return json([{ name: 'Abierta' }, { name: 'Suspendida' }, { name: 'Cerrada' }])
  // Rutas que pide la bandeja desde la Fase 9 (catálogo de proveedores y parámetro de días sin gestión).
  if (path === '/rest/v1/providers') return json([{ name: 'PROVEEDOR ALFA' }])
  if (path === '/rest/v1/app_parameters') return json(single ? { value: '5' } : [{ value: '5' }])
  if (path === '/rest/v1/helpeople_requests') return json([])
  if (path === '/rest/v1/case_full') return json([])
  return route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await p.goto(`${MOCK}/`); await p.waitForURL(/login/)
await p.getByLabel('Correo electrónico').fill('l@example.test'); await p.getByLabel('Contraseña', { exact: true }).fill('x'); await p.getByRole('button', { name: 'Iniciar sesión' }).click()
await p.getByRole('link', { name: 'Importaciones' }).click(); await p.getByText('anterior.xlsx').waitFor()
ok('el historial muestra las importaciones anteriores con sus errores', await p.getByText('anterior.xlsx').isVisible() && await p.getByText('Ver errores').isVisible())
// CSV (Helpeople) con 2 solicitudes + una repetida + una fila sin ID
const csv = 'IDSOLICITUD;ESTADO ORS;ESTADO ORDEN;FECHA INICIO ORS;FECHA VENCIMIENTO SOLICITUD;USUARIO RADICA;Cumplimiento SLA\n100;cerrada;Cerrada;15/01/2026 09:00;22/01/2026 17:30;jperez;Cumple\n101;abierta;Abierta;16/01/2026 10:00;;jperez;\n100;cerrada;Anulada;15/01/2026 09:00;;jperez;\n;abierta;Abierta;;;;\n'
writeFileSync(S + '/reporte.csv', csv)
await p.getByLabel('Archivo para Reporte de Helpeople').setInputFiles(S + '/reporte.csv')
await p.getByRole('button', { name: 'Importar' }).first().click(); await p.getByText('Importación terminada').waitFor()
ok('el CSV se envía en lotes con los campos mapeados y la repetida descartada', batches.length === 1 && batches[0].p_import_id === 'imp-1' && batches[0].p_rows.length === 3
  && batches[0].p_rows[0].request_id === '100' && batches[0].p_rows[0].order_status === 'Cerrada' && batches[0].p_rows[0].due_at === '2026-01-22T17:30:00-05:00' && batches[0].p_rows[0].sla_compliance === 'Cumple' && batches[0].p_rows[0].filed_by === 'jperez', JSON.stringify(batches[0]))
ok('muestra el resultado y los errores por fila', await p.getByText(/Filas leídas: 3/).isVisible() && await p.getByText(/repetidas en el archivo \(se usó la primera\): 1/).isVisible() && await p.getByText(/Motivo de prueba/).isVisible())
ok('inicia y cierra la importación', calls.some((c) => c.fn === 'start' && c.body.p_type === 'helpeople' && c.body.p_file === 'reporte.csv') && calls.some((c) => c.fn === 'finish' && c.body.p_status === 'terminada'))
// XLSX (catálogo) generado aquí con ExcelJS
const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Causa Raíz Nueva')
ws.addRow(['Aplicación', 'Código', 'Causa Raíz Grupo', 'Causa Raíz Detalle', 'Origen', 'Origen Detalle', 'Causa Raíz Detalle 2', 'Causa Final (usar para el backlog)'])
ws.addRow(['Orion', 'CIT1', 'Tecnológico', 'Detalle uno', 'Falla de aplicación', 'x', '', 'Falla de aplicación - prueba uno'])
ws.addRow(['Orion', 'CIT2', 'No Tecnológico', '', '', '', '', 'Error de usuario - prueba dos'])
await wb.xlsx.writeFile(S + '/causas.xlsx')
await p.getByLabel('Archivo para Catálogo de causa raíz').setInputFiles(S + '/causas.xlsx')
await p.getByRole('button', { name: 'Importar' }).nth(1).click(); await p.getByText(/Filas leídas: 2/).waitFor()
const cat = batches[1]
ok('el .xlsx del catálogo se lee en el navegador y se mapea a las columnas de la base', cat.p_rows.length === 2 && cat.p_rows[0].application === 'Orion' && cat.p_rows[0].code === 'CIT1' && cat.p_rows[0].final_cause === 'Falla de aplicación - prueba uno' && cat.p_rows[1].group_name === 'No Tecnológico', JSON.stringify(cat))
// archivo inválido
writeFileSync(S + '/vacio.csv', 'A;B\n')
await p.getByLabel('Archivo para Reporte de Helpeople').setInputFiles(S + '/vacio.csv')
await p.getByRole('button', { name: 'Importar' }).first().click(); await p.getByText(/No se encontraron filas/).waitFor()
ok('un archivo sin filas explica qué revisar y no crea una importación', calls.filter((c) => c.fn === 'start').length === 2)
ok('sin errores de consola', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await p.screenshot({ path: S + '/imports.png', fullPage: true })
await b.close()
