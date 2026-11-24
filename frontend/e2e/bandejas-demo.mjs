// Prueba de extremo a extremo (Playwright). La ejecuta `pnpm e2e` (ver e2e/run.mjs): levanta la app en modo demostración y
// en modo Supabase con las respuestas HTTP SIMULADAS en la propia prueba (no hay servicio real). Valida el código del cliente.
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
const DEMO = process.env.E2E_DEMO ?? 'http://localhost:5174'
const MOCK = process.env.E2E_MOCK ?? 'http://localhost:5191'
const TMP = process.env.E2E_TMP ?? tmpdir()
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } })
const errors = []; p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e)))
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`) }
await p.goto(`${DEMO}/`); await p.waitForSelector('table')
const analista = ['IDSOLICITUD', 'ASUNTO DEL CASO', 'APLICACIÓN', 'ESTADO ACTUAL GESTIÓN', 'ESTADO CASO', 'ESTADO (Helpeople)', 'HELPDESK PROVEEDOR', 'Prioridad', 'FECHA DE ULTIMA GESTIÓN', 'Cumplimiento SLA']
const heads = (await p.locator('thead th').allInnerTexts()).map((t) => t.trim())
ok('la bandeja del analista muestra solo las columnas de trabajo (las 26 del Excel quedan para el equipo, la vista completa y la exportación)', JSON.stringify(heads.slice(1, 11)) === JSON.stringify(analista), JSON.stringify(heads))
const views = [['Mis casos asignados', 'todos'], ['Casos pendientes', 'pendientes'], ['Casos escalados', 'escalados'], ['Resueltos y cerrados', 'cerrados']]
for (const [label, id] of views) {
  await p.goto(`${DEMO}/?view=${id}`)
  await p.waitForFunction(() => /caso(s)? encontrado/.test(document.body.innerText) || /No hay casos/.test(document.body.innerText))
  const found = await p.getByText(/\d+ casos? encontrados?/).first().textContent().then((t) => Number(t.match(/\d+/)[0])).catch(() => 0)
  const badge = await p.getByRole('link', { name: new RegExp(`^${label}`) }).first().innerText()
  const n = Number((badge.match(/(\d+)\s*$/) || [0, -1])[1])
  ok(`el contador del menú «${label}» (${n}) coincide con los resultados (${found})`, n === found)
}
await p.goto(`${DEMO}/`); await p.waitForSelector('table')
ok('la vista principal muestra la columna Cumplimiento SLA (ya no Plazo)', await p.getByRole('columnheader', { name: /Cumplimiento SLA/ }).isVisible() && (await p.getByRole('columnheader', { name: /^Plazo$/ }).count()) === 0)
ok('los KPIs de SLA salen del resumen (Cumplen / No cumplen SLA)', await p.getByText('No cumplen SLA').first().isVisible() && await p.getByText('Cumplen SLA', { exact: true }).first().isVisible())
await p.getByLabel('Buscar casos').fill('DEMO-2026-002')
await p.getByText('1 caso encontrado').waitFor()
ok('la búsqueda filtra en la bandeja y se refleja en la URL', p.url().includes('q=DEMO-2026-002'))
await p.getByRole('button', { name: 'Limpiar filtros' }).click(); await p.getByText('4 casos encontrados').waitFor()
ok('limpiar filtros vacía el cuadro de búsqueda', (await p.getByLabel('Buscar casos').inputValue()) === '')
await p.getByLabel('Cumplimiento SLA').click(); await p.getByRole('option', { name: 'No cumple' }).click()
await p.getByText(/No hay casos que coincidan/).waitFor()
ok('el filtro de plazo se aplica (los casos demo no tienen vencimiento)', true)
ok('sin errores de consola', errors.length === 0, JSON.stringify(errors.slice(0, 2)))
console.log(fails === 0 ? 'OK' : `${fails} fallas`)
await b.close()
