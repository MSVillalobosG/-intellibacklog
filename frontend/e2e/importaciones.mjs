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
const batches = []; const calls = []; let cruceCalls = 0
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
  if (path === '/rest/v1/sn1_cruce') {
    cruceCalls++
    const q = decodeURIComponent(url.search)
    const state = /sn1_status=eq\.([^&]+)/.exec(q)?.[1]
    const rows = /in_sn1=eq\.false/.test(q) ? [{ request_id: 'SN-9', application: 'GESTOR', owner_name: 'Analista Uno', status: 'En gestión', sn1_status: null, mismatch: null }, { request_id: 'SN-8', application: 'SIFI', owner_name: 'Analista Dos', status: 'Asignado', sn1_status: null, mismatch: null }]
      : /mismatch=not\.is\.null/.test(q) ? [{ request_id: 'SN-7', application: 'GESTOR', owner_name: 'Analista Uno', status: 'En gestión', sn1_status: 'Cerrada', mismatch: 'abierto_en_n2_cerrado_en_sn1' }] : []
    const total = state ? ({ Suspendida: 2, Cerrada: 1, Abierta: 2 }[state] ?? 0) : /in_sn1=eq\.true/.test(q) ? 5 : /in_sn1=eq\.false/.test(q) ? 2 : /mismatch=not/.test(q) ? 1 : 7
    return method === 'HEAD' ? route.fulfill({ status: 200, headers: { ...cors, 'content-range': `*/${total}` } }) : json(rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${total}` })
  }
  if (path === '/rest/v1/imports') return json([{ id: 'i0', type: 'helpeople', file_name: 'anterior.xlsx', status: 'terminada', rows_read: 10, rows_created: 1, rows_updated: 7, rows_rejected: 1, rows_skipped: 1, details: [{ row: 3, request_id: '9', reason: 'La fila no tiene IDSOLICITUD.' }], created_at: '2026-10-20T10:00:00+00:00', finished_at: '2026-10-20T10:01:00+00:00' }])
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
await p.getByRole('link', { name: 'Cargar Base SN1' }).click(); await p.getByText(/Última carga terminada/).waitFor()
ok('el menú tiene «Cargar Base SN1» y la página muestra el cruce con los casos abiertos', await p.getByText('De 7 casos abiertos de los analistas, 5 aparecen en la base y 2 no.').isVisible() && await p.getByText('Todavía no se ha cargado').count() === 0)
ok('muestra cuántos casos abiertos hay en cada estado de SN1', await p.getByRole('listitem').filter({ hasText: 'Suspendida en SN1' }).getByText('2', { exact: true }).isVisible() && await p.getByRole('listitem').filter({ hasText: 'Cerrada en SN1' }).getByText('1', { exact: true }).isVisible())
ok('lista los casos que no aparecen en la base y los que contradicen a SN1', await p.getByText('SN-9', { exact: true }).isVisible() && await p.getByText('Abierto en N2 y cerrado o anulado en SN1').isVisible() && await p.getByText('Casos abiertos que no aparecen en la base (2)').isVisible())
// CSV (Helpeople) con 2 solicitudes + una repetida + una fila sin ID
const csv = 'IDSOLICITUD;ESTADO ORS;ESTADO ORDEN;FECHA INICIO ORS;FECHA VENCIMIENTO SOLICITUD;USUARIO RADICA;Cumplimiento SLA\n100;cerrada;Cerrada;15/01/2026 09:00;22/01/2026 17:30;jperez;Cumple\n101;abierta;Abierta;16/01/2026 10:00;;jperez;\n100;cerrada;Anulada;15/01/2026 09:00;;jperez;\n;abierta;Abierta;;;;\n'
writeFileSync(S + '/reporte.csv', csv)
await p.getByLabel('Archivo para Cargar Base SN1').setInputFiles(S + '/reporte.csv')
const cruceAntes = cruceCalls
await p.getByRole('button', { name: 'Importar' }).click(); await p.getByText('Importación terminada').waitFor()
ok('el CSV se envía en lotes con los campos mapeados y la repetida descartada', batches.length === 1 && batches[0].p_import_id === 'imp-1' && batches[0].p_rows.length === 3
  && batches[0].p_rows[0].request_id === '100' && batches[0].p_rows[0].order_status === 'Cerrada' && batches[0].p_rows[0].due_at === '2026-01-22T17:30:00-05:00' && batches[0].p_rows[0].sla_compliance === 'Cumple' && batches[0].p_rows[0].filed_by === 'jperez', JSON.stringify(batches[0]))
ok('muestra el resultado y los errores por fila', await p.getByText(/Filas leídas: 3/).isVisible() && await p.getByText(/repetidas en el archivo \(se usó la primera\): 1/).isVisible() && await p.getByText(/Motivo de prueba/).isVisible())
ok('inicia y cierra la importación', calls.some((c) => c.fn === 'start' && c.body.p_type === 'helpeople' && c.body.p_file === 'reporte.csv') && calls.some((c) => c.fn === 'finish' && c.body.p_status === 'terminada'))
ok('al terminar la carga se vuelve a consultar el cruce', cruceCalls > cruceAntes, String([cruceAntes, cruceCalls]))
// XLSX con SOLO la hoja «Base SN1 » (con el espacio final que trae el Excel original)
const sn = new ExcelJS.Workbook(); const sw = sn.addWorksheet('Base SN1 ')
sw.addRow(['IDSOLICITUD', 'Numero Solicitudes', 'ESTADO ORS', '# ORDEN SERVICIO', 'ESTADO ORDEN', 'FECHA INICIO ORS', 'HORA INICIO ORS', 'APLICACIÓN', 'USUARIO RADICA', 'Cumplimiento SLA', 'FECHA CIERRE ORDEN SERVICIO'])
sw.addRow(['430480', 1, 'cerrada', '430510', 'Cerrada', new Date(Date.UTC(2025, 0, 16, 9, 31, 16)), '09:31:16', 'GESTOR', 'dggomez', 'Cumple', new Date(Date.UTC(2025, 0, 16, 14, 52, 0))])
await sn.xlsx.writeFile(S + '/base-sn1.xlsx')
await p.getByLabel('Archivo para Cargar Base SN1').setInputFiles(S + '/base-sn1.xlsx')
await p.getByRole('button', { name: 'Importar' }).click(); await p.getByText(/Filas leídas: 1 ·/).waitFor()
const sx = batches[1]
ok('el .xlsx con solo la hoja Base SN1 se lee y se mapea (estado, aplicación, dueño, SLA y cierre)', sx && sx.p_rows.length === 1 && sx.p_rows[0].request_id === '430480' && sx.p_rows[0].order_status === 'Cerrada' && sx.p_rows[0].application === 'GESTOR'
  && sx.p_rows[0].filed_by === 'dggomez' && sx.p_rows[0].sla_compliance === 'Cumple' && sx.p_rows[0].closed_at === '2025-01-16T14:52:00-05:00' && sx.p_rows[0].started_at === '2025-01-16T09:31:16-05:00', JSON.stringify(sx))
// archivo inválido
writeFileSync(S + '/vacio.csv', 'A;B\n')
await p.getByLabel('Archivo para Cargar Base SN1').setInputFiles(S + '/vacio.csv')
await p.getByRole('button', { name: 'Importar' }).click(); await p.getByText(/No se encontraron filas/).waitFor()
ok('un archivo sin filas explica qué revisar y no crea una importación', calls.filter((c) => c.fn === 'start').length === 2)
// Importaciones: historial y catálogo de causa raíz
await p.getByRole('link', { name: 'Importaciones' }).click(); await p.getByText('anterior.xlsx').waitFor()
ok('el historial muestra las importaciones anteriores con sus errores', await p.getByText('anterior.xlsx').isVisible() && await p.getByText('Ver errores').isVisible())
ok('Importaciones ya no ofrece el reporte de Helpeople (está en Cargar Base SN1)', await p.getByLabel('Archivo para Reporte de Helpeople').count() === 0 && await p.getByText(/opción «Cargar Base SN1»/).isVisible())
// XLSX (catálogo) generado aquí con ExcelJS
const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Causa Raíz Nueva')
ws.addRow(['Aplicación', 'Código', 'Causa Raíz Grupo', 'Causa Raíz Detalle', 'Origen', 'Origen Detalle', 'Causa Raíz Detalle 2', 'Causa Final (usar para el backlog)'])
ws.addRow(['Orion', 'CIT1', 'Tecnológico', 'Detalle uno', 'Falla de aplicación', 'x', '', 'Falla de aplicación - prueba uno'])
ws.addRow(['Orion', 'CIT2', 'No Tecnológico', '', '', '', '', 'Error de usuario - prueba dos'])
await wb.xlsx.writeFile(S + '/causas.xlsx')
await p.getByLabel('Archivo para Catálogo de causa raíz').setInputFiles(S + '/causas.xlsx')
await p.getByRole('button', { name: 'Importar' }).click(); await p.getByText(/Filas leídas: 2/).waitFor()
const cat = batches[2]
ok('el .xlsx del catálogo se lee en el navegador y se mapea a las columnas de la base', cat.p_rows.length === 2 && cat.p_rows[0].application === 'Orion' && cat.p_rows[0].code === 'CIT1' && cat.p_rows[0].final_cause === 'Falla de aplicación - prueba uno' && cat.p_rows[1].group_name === 'No Tecnológico', JSON.stringify(cat))
ok('sin errores de consola', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await p.screenshot({ path: S + '/imports.png', fullPage: true })
await b.close()
