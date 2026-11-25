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
const log = []; let closeFails = true
const st = {}   // lo que la «base» recuerda tras un PATCH de gestión: prioridad, ESTADO CASO, indisponibilidad y primera respuesta
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } })
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' }
const ok = (name, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' ' + extra))
const expand = async (name) => { const b = p.getByRole('button', { name, expanded: false }); if (await b.count()) await b.first().click() }
const settle = async () => { await expand(/Datos de la solicitud/); await expand(/Más datos/) }
await p.route('http://localhost:54321/**', async (route) => {
  const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method()
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  let body = null; try { body = req.postDataJSON() } catch { /* sin cuerpo */ }
  if (path.startsWith('/rest/v1') && method !== 'GET') log.push({ method, path, body })
  const user = { id: UID, email: 'ana@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  if (path === '/auth/v1/token') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: jwt(UID), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }) })
  if (path === '/auth/v1/user') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(user) })
  const single = (req.headers()['accept'] || '').includes('pgrst.object')
  const json = (data, extra = {}, status = 200) => route.fulfill({ status: typeof extra === 'number' ? extra : status, headers: { ...cors, ...(typeof extra === 'object' ? extra : {}) }, body: JSON.stringify(data) })
  if (path === '/rest/v1/profiles') { const row = { id: UID, username: 'ana', full_name: 'Ana Analista', email: 'ana@example.test', is_active: true }; return json(single ? row : [row]) }
  if (path === '/rest/v1/user_roles') return json([{ roles: { code: 'ANALYST_N2', role_permissions: ['cases.read.own', 'cases.manage.own', 'audit.read.own'].map((permission) => ({ permission })) } }])
  if (path === '/rest/v1/case_list') return method === 'HEAD' ? route.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/1' } }) : json([{ id: 'c1', request_id: 'REQ-100', subject: 'Caso de prueba', application: 'APP ALFA', status: 'En gestión', owner_id: UID, owner_name: 'Ana Analista', priority: 'Alta', management_status: 'Diagnostico SN2', helpeople_status: 'Abierta', due_eff: '2026-10-01T10:00:00+00:00', due_status: 'vencido' }], { 'content-range': '0-0/1' })
  if (path === '/rest/v1/applications') return json([{ name: 'APP ALFA' }])
  if (path.startsWith('/storage/v1/object/sign/correos/') && method === 'POST') { log.push({ path, body }); return json({ signedURL: '/object/sign/correos/c1/abc123.msg?token=t' }) }
  if (path.startsWith('/storage/v1/object/sign/')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/vnd.ms-outlook', 'content-disposition': 'attachment; filename="correo.msg"' }, body: 'msg' })
  if (path.endsWith('/rpc/reject_case') || path.endsWith('/rpc/restore_rejected_case')) { log.push({ path, body }); return route.fulfill({ status: 204, headers: cors }) }
  if (path === '/rest/v1/cases' && method === 'GET' && /rejected_at=not\.is\.null/.test(decodeURIComponent(url.search))) {
    log.push({ path: 'rechazados', search: decodeURIComponent(url.search) })
    return json([{ id: 'c9', request_id: 'REQ-900', subject: 'Caso que no era mío', application: 'APP ALFA', rejected_at: '2026-11-25T10:00:00+00:00', reject_reason: 'Le corresponde a Infraestructura' }])
  }
  if (path === '/rest/v1/cases' && method === 'GET') {
    const row = { id: 'c1', request_id: 'REQ-100', provider_service_number: null, subject: 'Caso de prueba', application: 'APP ALFA', application_id: 'app1', status: 'En gestión', affected_user: 'Usuario X', owner_id: UID, owner: { full_name: 'Ana Analista' }, order_number: '514911', email_msg_path: 'c1/abc123.msg', migration_flags: ['pendiente_validacion_sn1'], origin: 'correo', due_at: '2026-10-01T10:00:00+00:00', related_request_ids: [],
      case_management: { priority: 'Alta', current_management_status: 'Diagnostico SN2', case_status: 'Abierta', last_managed_at: '2026-10-22T09:15:00+00:00', escalated_to_n3: false, first_response_by_n2_at: null, ...st } }
    return json(single ? row : [row])
  }
  if (path === '/rest/v1/cases') return json([{ id: 'c1' }])
  if (path === '/rest/v1/case_management' && method === 'PATCH') {
    if (body?.current_management_status === 'Cerrada' && closeFails) { closeFails = false; return json({ code: 'P0001', message: 'No se puede cerrar el caso. Falta: causa raíz.', details: null, hint: null }, 400) }
    for (const k of ['priority', 'case_status', 'caused_outage', 'outage_minutes']) if (body && k in body) st[k] = body[k]
    if (body && Object.keys(body).length && !st.first_response_by_n2_at) st.first_response_by_n2_at = '2026-10-22T15:00:00+00:00'   // lo fija el trigger al primer cambio del analista asignado
    return json([{ case_id: 'c1' }])
  }
  if (path.startsWith('/rest/v1/rpc/')) return route.fulfill({ status: 204, headers: cors })
  if (path === '/rest/v1/management_statuses') return json([['Diagnostico SN2', 'en_gestion', false], ['Escalado Al Proveedor', 'escalado', false], ['Cerrada', 'cerrado', true]].map(([name, category, is_closing]) => ({ name, category, is_closing })))
  if (path === '/rest/v1/error_types') return json([{ name: 'Error de Aplicación' }, { name: 'Error de Usuario' }])
  if (path === '/rest/v1/helpeople_statuses') return json([{ name: 'Abierta' }, { name: 'Suspendida' }, { name: 'Cerrada' }])
  if (path === '/rest/v1/root_cause_catalog') return json([{ id: 'rc1', code: 'AL1', group_name: 'Tecnológico', final_cause: 'Falla de aplicación - prueba' }])
  if (path === '/rest/v1/case_audit_log') return json([{ id: 1, case_id: 'c1', event_type: 'CASE_CREATED', description: 'Caso creado: REQ-100', actor_name: 'Líder', created_at: '2026-10-20T10:00:00+00:00', field: null }])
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
await p.waitForSelector('table')
await p.goto(`${MOCK}/cases/c1`); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
ok('la ficha muestra el Cumplimiento SLA de Helpeople y ya no el plazo por vencimiento', await p.getByLabel('Resumen del caso').getByText('Cumplimiento SLA').isVisible() && (await p.getByText('Vencido', { exact: true }).count()) === 0)
ok('antes de cualquier cambio la primera respuesta explica cuándo se registra', await p.getByText('Se registra con el primer cambio del analista asignado').isVisible())
ok('muestra estado de Helpeople de solo lectura', await p.getByText('Abierta').first().isVisible())
ok('caso llegado por correo: muestra la orden de servicio, sin los avisos de origen ni de «pendiente de confirmar en Base SN1»',
  await p.getByText('514911').first().isVisible() && (await p.getByText(/IDSOLICITUD pendiente de confirmar en Base SN1/).count()) === 0 && (await p.getByText(/Origen del registro/).count()) === 0)
// novedad -> rpc
await p.getByRole('button', { name: 'Agregar novedad' }).click(); await p.getByRole('dialog').getByLabel('Novedad').fill('Probando la novedad'); await p.getByRole('dialog').getByRole('button', { name: 'Guardar novedad' }).click()
await p.getByText('Novedad registrada en el historial.').waitFor()
const note = log.find((l) => l.path.endsWith('/rpc/add_case_note'))
ok('la novedad llama a add_case_note con el caso y el texto', note && note.body.p_case_id === 'c1' && note.body.p_text === 'Probando la novedad', JSON.stringify(note))
// N3 -> rpc
await p.getByRole('button', { name: 'Escalar a N3', exact: true }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Escalar a N3', exact: true }).click(); await p.getByText('Caso escalado a N3.').waitFor()
ok('N3 llama a escalate_to_n3', log.some((l) => l.path.endsWith('/rpc/escalate_to_n3') && l.body.p_case_id === 'c1'))
// escalar proveedor: ticket en cases y luego estado
await p.getByRole('button', { name: 'Escalar al proveedor' }).click(); await p.getByRole('dialog').getByLabel(/Ticket del proveedor/).fill('TKT-9'); await p.getByRole('dialog').getByRole('button', { name: 'Escalar al proveedor' }).click(); await p.getByText('Caso escalado al proveedor.').waitFor()
const iT = log.findIndex((l) => l.path === '/rest/v1/cases' && l.body?.provider_service_number === 'TKT-9')
const iS = log.findIndex((l) => l.path === '/rest/v1/case_management' && l.body?.current_management_status === 'Escalado Al Proveedor')
ok('primero guarda el ticket y luego cambia el estado', iT >= 0 && iS > iT, JSON.stringify(log))
// cerrar: el servidor rechaza la primera vez y se muestra su mensaje
await p.getByRole('button', { name: 'Cerrar caso', exact: true }).click(); const cl = p.getByRole('dialog', { name: 'Cerrar caso' })
await cl.getByLabel(/Tipo de error/).click(); await p.getByRole('option', { name: 'Error de Usuario' }).click()
await cl.getByLabel(/Causa raíz/).click(); await p.getByRole('option').first().click()
for (const q of ['¿Afectó al cliente?', '¿Resultó en primera entrega?', '¿Requirió corrección?', '¿Causó indisponibilidad?']) await cl.getByRole('group', { name: q }).getByRole('button', { name: 'No' }).click()
await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).click()
await cl.getByText('No se puede cerrar el caso. Falta: causa raíz.').waitFor()
ok('un rechazo de la base se muestra tal cual y el asistente sigue abierto', await cl.isVisible())
await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).click(); await p.getByText(/Caso cerrado\./).waitFor()
const closes = log.filter((l) => l.path === '/rest/v1/case_management' && l.body?.current_management_status === 'Cerrada')
ok('el cierre envía todos los campos en un solo UPDATE (la base valida)', closes.length === 2 && ['error_type', 'root_cause_id', 'customer_affected', 'caused_outage', 'correction_applied', 'resolved_on_first_delivery'].every((k) => k in closes[1].body) && closes[1].body.root_cause_id === 'rc1', JSON.stringify(closes[1]))
// guardar la gestión: solo viajan campos cambiados
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
// Rediseño de la ficha: lo habitual arriba (estado + novedad), el resto plegado en «Más datos».
ok('la ficha abre con «¿Qué hiciste?» (estado y novedad) y el resto plegado', await p.getByRole('group', { name: 'Estado actual de gestión' }).isVisible() && await p.getByLabel('Novedad', { exact: true }).first().isVisible())
ok('el resumen del caso muestra el estado de tu gestión, el estado Helpeople y la primera respuesta sin abrir nada', await p.getByLabel('Resumen del caso').getByText('Estado Helpeople:').isVisible() && await p.getByLabel('Resumen del caso').getByText('Estado de tu gestión:').isVisible() && await p.getByLabel('Resumen del caso').getByText('FECHA PRIMERA RESPUESTA SN2').isVisible())
ok('la ficha ya no muestra etiquetas de origen en cada campo ni la leyenda', await p.getByText('Origen de cada dato').count() === 0 && await p.getByText('Automático', { exact: true }).count() === 0)
await p.getByRole('button', { name: /Más datos/ }).click()
ok('«Más datos» se pliega y se abre', await p.getByRole('button', { name: /Más datos/ }).getAttribute('aria-expanded') === 'false')
await p.getByRole('button', { name: /Más datos/ }).click()
const antesNota = log.length
await p.getByLabel('Novedad', { exact: true }).first().fill('Novedad escrita desde la ficha'); await p.getByRole('button', { name: 'Guardar gestión' }).click(); await p.getByText(/Cambios guardados|No hay cambios/).waitFor()
const notaForm = log.slice(antesNota).find((l) => l.path.endsWith('/rpc/add_case_note'))
ok('guardar con una novedad escrita en la ficha la registra con add_case_note (un solo Guardar)', notaForm && notaForm.body.p_case_id === 'c1' && notaForm.body.p_text === 'Novedad escrita desde la ficha', JSON.stringify(notaForm))
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
const before = log.length
await p.getByRole('button', { name: 'Media' }).click(); await p.getByRole('button', { name: 'Guardar gestión' }).click(); await p.getByText(/Cambios guardados|No hay cambios/).waitFor()
const saved = log.slice(before).filter((l) => l.path === '/rest/v1/case_management')
ok('guardar la gestión envía solo la prioridad cambiada', saved.length === 1 && JSON.stringify(saved[0].body) === '{"priority":"Media"}', JSON.stringify(saved))
// Primera respuesta fijada por la base, ESTADO CASO independiente de SN1 y minutos de indisponibilidad conservados.
const igual = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
const gestion = (desde) => log.slice(desde).filter((l) => l.path === '/rest/v1/case_management')
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
ok('la primera respuesta, fijada por la base, se muestra con su fecha (hora de Bogotá)', await p.getByText(/22\/10\/2026 10:00/).first().isVisible())
let desde = log.length
await p.getByRole('combobox', { name: 'Estado del caso (ESTADO CASO)' }).click(); await p.getByRole('option', { name: 'Suspendida' }).click()
await p.getByRole('button', { name: 'Guardar gestión' }).click(); await p.getByText(/Cambios guardados|No hay cambios/).waitFor()
ok('editar ESTADO CASO envía solo case_status', gestion(desde).length === 1 && igual(gestion(desde)[0].body, { case_status: 'Suspendida' }), JSON.stringify(log.slice(desde)))
ok('esa edición no escribe en Base SN1 (helpeople_requests) ni en cases', !log.slice(desde).some((l) => l.path === '/rest/v1/helpeople_requests' || l.path === '/rest/v1/cases'))
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
ok('ESTADO CASO conserva el valor guardado y el ESTADO original de SN1 sigue aparte y de solo lectura', await p.getByRole('combobox', { name: 'Estado del caso (ESTADO CASO)' }).innerText() === 'Suspendida'
  && await p.getByText('ESTADO ORDEN de Base SN1 (Helpeople)').first().isVisible())
desde = log.length
await p.getByRole('group', { name: '¿Causó indisponibilidad?' }).getByRole('button', { name: 'Sí' }).click(); await p.getByLabel(/Minutos de indisponibilidad/).fill('45')
await p.getByRole('button', { name: 'Guardar gestión' }).click(); await p.getByText(/Cambios guardados|No hay cambios/).waitFor()
ok('con «Sí» se guardan la respuesta y los minutos', gestion(desde).length === 1 && igual(gestion(desde)[0].body, { caused_outage: true, outage_minutes: 45 }), JSON.stringify(log.slice(desde)))
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
desde = log.length
await p.getByRole('group', { name: '¿Causó indisponibilidad?' }).getByRole('button', { name: 'No' }).click()
await p.getByRole('button', { name: 'Guardar gestión' }).click(); await p.getByText(/Cambios guardados|No hay cambios/).waitFor()
ok('al cambiar a «No» solo viaja caused_outage: los minutos ni se envían ni se borran', gestion(desde).length === 1 && igual(gestion(desde)[0].body, { caused_outage: false }), JSON.stringify(log.slice(desde)))
await p.reload(); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor(); await settle()
ok('los minutos registrados siguen visibles tras el cambio a «No»', await p.getByLabel(/Minutos de indisponibilidad/).inputValue() === '45')
// Correo original (.msg): botón en la ficha → enlace temporal del almacenamiento privado → descarga que abre Outlook.
ok('la ficha ofrece «Abrir correo original» cuando el caso tiene su .msg', await p.getByRole('button', { name: 'Abrir correo original' }).isVisible())
const descarga = p.waitForEvent('download', { timeout: 15000 }).catch(() => null)
await p.getByRole('button', { name: 'Abrir correo original' }).click()
const bajada = await descarga
ok('al pulsarlo pide un enlace temporal del archivo de ese caso y lo descarga', log.some((l) => l.path === '/storage/v1/object/sign/correos/c1/abc123.msg' && l.body?.expiresIn === 120) && Boolean(bajada), JSON.stringify(log.filter((l) => l.path.startsWith('/storage')).slice(0, 2)))
// Rechazar un caso que no es del analista → sale de las bandejas y se ve solo en «Casos rechazados», desde donde se restaura.
await p.goto(`${MOCK}/cases/c1`); await p.getByRole('toolbar', { name: 'Acciones del caso' }).waitFor()
await p.getByRole('button', { name: 'Rechazar caso' }).click()
const rechazo = p.getByRole('dialog', { name: 'Rechazar caso' })
ok('rechazar exige un motivo', await rechazo.getByRole('button', { name: 'Rechazar caso' }).isDisabled())
await rechazo.getByLabel(/Motivo/).fill('Le corresponde a Infraestructura'); await rechazo.getByRole('button', { name: 'Rechazar caso' }).click()
await p.waitForURL(/\/rejected$/); await p.getByText('REQ-900').waitFor()
ok('rechazar llama a reject_case con el caso y el motivo y lleva a «Casos rechazados»', log.some((l) => l.path.endsWith('/rpc/reject_case') && l.body?.p_case_id === 'c1' && l.body?.p_reason === 'Le corresponde a Infraestructura'))
ok('«Casos rechazados» está en el menú y lista solo los rechazados por el analista', await p.getByRole('link', { name: 'Casos rechazados' }).isVisible() && log.some((l) => l.path === 'rechazados' && /rejected_by=eq\./.test(l.search)) && await p.getByText('Le corresponde a Infraestructura').isVisible())
await p.getByRole('button', { name: 'Restaurar' }).click(); await p.getByText(/volvió a tus bandejas/).waitFor()
ok('restaurar devuelve el caso a las bandejas', log.some((l) => l.path.endsWith('/rpc/restore_rejected_case') && l.body?.p_case_id === 'c9'))
// El rechazo simulado del cierre se registra a propósito con console.error (diagnóstico); no cuenta como error inesperado.
const unexpected = errs.filter((e) => !/No se pudo cerrar el caso/.test(e))
ok('sin errores de consola inesperados', unexpected.length === 0, JSON.stringify(unexpected.slice(0, 3)))
await b.close()
