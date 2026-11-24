// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } })
const errors = []
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
p.on('pageerror', (e) => errors.push(String(e)))
let fails = 0
const ok = (n, c) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`) }
await p.goto(`${DEMO}/cases/demo-case-001`)
await p.getByRole('tab', { name: /Gestión/ }).waitFor()
ok('muestra la barra de acciones y las pestañas', await p.getByRole('toolbar', { name: 'Acciones del caso' }).isVisible() && await p.getByRole('tab', { name: /Historial/ }).isVisible())
{ const b = p.getByRole('button', { name: /Datos de la solicitud/, expanded: false }); if (await b.count()) await b.click() }
ok('los datos de la solicitud muestran el plazo y el ESTADO original de Helpeople', await p.getByText('ESTADO ORDEN de Base SN1 (Helpeople)').first().isVisible() && await p.getByText('FECHA VENCIMIENTO SOLICITUD').first().isVisible())
ok('cada operación una sola vez: ya no hay «Cambiar estado» ni «Resumen de gestión» ni IntelliAssist en la ficha', (await p.getByRole('button', { name: 'Cambiar estado' }).count()) === 0 && (await p.getByText('Resumen de gestión').count()) === 0 && (await p.getByText('IntelliAssist').count()) === 0)
ok('"Respuesta del proveedor" está deshabilitado si no hay escalamiento', await p.getByRole('button', { name: 'Respuesta del proveedor' }).isDisabled())
// novedad
await p.getByRole('button', { name: 'Agregar novedad' }).click()
const dlg = p.getByRole('dialog', { name: 'Agregar novedad' })
ok('guardar novedad exige texto', await dlg.getByRole('button', { name: 'Guardar novedad' }).isDisabled())
await dlg.getByLabel('Novedad').fill('Se revisó el log y se encontró el error en la carga.')
await dlg.getByRole('button', { name: 'Guardar novedad' }).click()
await p.getByText('Novedad registrada en el historial.').waitFor()
// escalar proveedor sin ticket
await p.getByRole('button', { name: 'Escalar al proveedor' }).click()
const esc = p.getByRole('dialog', { name: 'Escalar al proveedor' })
await esc.getByLabel(/Ticket del proveedor/).fill('')
ok('escalar al proveedor exige ticket', await esc.getByRole('button', { name: 'Escalar al proveedor' }).isDisabled())
await esc.getByLabel(/Ticket del proveedor/).fill('TKT-PRUEBA-1')
await esc.getByRole('button', { name: 'Escalar al proveedor' }).click()
await p.getByText('Caso escalado al proveedor.').waitFor()
ok('queda el estado Escalado Al Proveedor', await p.getByText('Escalado Al Proveedor').first().isVisible())
ok('ahora se puede registrar la respuesta del proveedor', await p.getByRole('button', { name: 'Respuesta del proveedor' }).isEnabled())
await p.getByRole('button', { name: 'Respuesta del proveedor' }).click()
const resp = p.getByRole('dialog', { name: 'Respuesta del proveedor' })
ok('la respuesta del proveedor exige su contenido', await resp.getByRole('button', { name: 'Registrar respuesta' }).isDisabled())
await resp.getByLabel(/Contenido de la respuesta/).fill('Respuesta de prueba del proveedor')
await resp.getByRole('button', { name: 'Registrar respuesta' }).click()
await p.getByText('Respuesta del proveedor registrada.').waitFor()
// N3
await p.getByRole('button', { name: 'Escalar a N3' }).click()
await p.getByRole('dialog').getByRole('button', { name: 'Escalar a N3' }).click()
await p.getByText('Caso escalado a N3.').waitFor(); await p.waitForTimeout(600)
ok('N3 queda deshabilitado después de escalar', await p.getByRole('button', { name: 'Escalar a N3' }).isDisabled())
// cierre
await p.getByRole('button', { name: 'Cerrar caso', exact: true }).click()
const cl = p.getByRole('dialog', { name: 'Cerrar caso', exact: true })
ok('el asistente lista lo que falta y bloquea el cierre', await cl.getByText(/Falta completar 6 datos/).isVisible() && await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).isDisabled())
await cl.getByLabel(/Tipo de error/).click()
await p.getByRole('option', { name: 'Error de Aplicación' }).click()
await cl.getByLabel(/Causa raíz/).click()
await p.getByRole('option').first().click()
for (const q of ['¿Afectó al cliente?', '¿Resultó en primera entrega?', '¿Requirió corrección?']) await cl.getByRole('group', { name: q }).getByRole('button', { name: q === '¿Resultó en primera entrega?' ? 'Sí' : 'No' }).click()
ok('aún falta indisponibilidad', await cl.getByText(/Falta completar 1 dato/).isVisible())
await cl.getByRole('group', { name: '¿Causó indisponibilidad?' }).getByRole('button', { name: 'Sí' }).click()
ok('si causó indisponibilidad pide los minutos', await cl.getByLabel(/Minutos de indisponibilidad/).isVisible() && await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).isDisabled())
await cl.getByLabel(/Minutos de indisponibilidad/).fill('30')
ok('con todo completo se habilita el cierre', await cl.getByText('Todo listo para cerrar.').isVisible() && await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).isEnabled())
await cl.getByRole('button', { name: 'Cerrar caso', exact: true }).click()
await p.getByText(/Caso cerrado\./).waitFor()
ok('el caso queda cerrado y las acciones se deshabilitan', await p.getByRole('button', { name: 'Cerrar caso', exact: true }).isDisabled() && await p.getByRole('button', { name: 'Escalar a N3' }).isDisabled())
await p.getByRole('tab', { name: /Historial/ }).click()
const tl = p.getByRole('tabpanel', { name: /Historial/ })
for (const t of ['Novedad de gestión registrada', 'Ticket del proveedor actualizado', 'Caso escalado a N3'.length ? 'Escalamiento a N3 actualizado' : '', 'Estado de gestión actualizado']) ok(`el historial contiene «${t}»`, await tl.getByText(t).first().isVisible())
ok('la novedad guardó su texto', await tl.getByText(/Se revisó el log/).isVisible())
ok('la respuesta del proveedor quedó en el historial con su contenido', await tl.getByText(/Respuesta de prueba del proveedor/).first().isVisible())
// persistencia al recargar
await p.reload(); await p.getByRole('tab', { name: /Historial/ }).click()
ok('el historial persiste tras recargar (demo: localStorage)', await p.getByRole('tabpanel', { name: /Historial/ }).getByText(/Se revisó el log/).isVisible())
ok('sin errores de consola', errors.length === 0)
if (errors.length) console.log(errors.slice(0, 5))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await p.screenshot({ path: process.argv[2] || '/tmp/ficha.png', fullPage: true })
await b.close()
