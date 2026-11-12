// Ejecuta las pruebas de extremo a extremo: levanta la app en modo demostración (5174) y en modo Supabase con HTTP simulado (5191),
// corre cada archivo e2e/*.mjs y resume los resultados. Requisito: navegador instalado (`npx playwright-core install chromium`).
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(dir, '..')
const DEMO_PORT = process.env.E2E_DEMO_PORT ?? '5174'
const MOCK_PORT = process.env.E2E_MOCK_PORT ?? '5191'
const only = process.argv.slice(2)

const servers = []
function startVite(port, env) {
  // INGESTA_LOCAL=off: las pruebas nunca leen la carga local de correos reales (frontend/.ingesta-local).
  const child = spawn('npx', ['vite', '--config', 'e2e/vite.e2e.config.ts', '--port', port, '--strictPort'], { cwd: root, env: { ...process.env, ...env, INGESTA_LOCAL: 'off' }, stdio: 'ignore', detached: true })
  servers.push(child)
  return child
}
async function waitFor(url, ms = 120_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return } catch { /* aún no responde */ }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error(`El servidor ${url} no respondió a tiempo.`)
}
function run(file) {
  return new Promise((resolve) => {
    const child = spawn('node', [path.join(dir, file)], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, E2E_DEMO: `http://localhost:${DEMO_PORT}`, E2E_MOCK: `http://localhost:${MOCK_PORT}` },
    })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.on('close', (code) => resolve({ file, code, out }))
  })
}

const files = readdirSync(dir).filter((f) => f.endsWith('.mjs') && f !== 'run.mjs' && (only.length === 0 || only.some((name) => f.includes(name)))).sort()
let exit = 1
try {
  startVite(DEMO_PORT, { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' })
  startVite(MOCK_PORT, { VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_PUBLISHABLE_KEY: 'clave-de-prueba' })
  await Promise.all([waitFor(`http://localhost:${DEMO_PORT}/`), waitFor(`http://localhost:${MOCK_PORT}/`)])
  // Calienta la compilación de los módulos para que la primera prueba no agote el tiempo.
  await Promise.all([fetch(`http://localhost:${DEMO_PORT}/src/main.tsx`), fetch(`http://localhost:${MOCK_PORT}/src/main.tsx`)])
  let failed = 0
  for (const file of files) {
    const result = await run(file)
    const lines = result.out.split('\n')
    const pass = lines.filter((l) => l.startsWith('PASS')).length
    const fail = lines.filter((l) => l.startsWith('FAIL') || l.startsWith('PASS ') === false && /^FAIL/.test(l)).length
    const ok = result.code === 0 && fail === 0 && pass > 0
    if (!ok) { failed++; console.log(result.out) }
    console.log(`${ok ? 'OK  ' : 'FALLÓ'}  ${file}  (${pass} comprobaciones correctas${fail ? `, ${fail} fallidas` : ''})`)
  }
  console.log(failed === 0 ? `\nTodas las pruebas e2e pasaron (${files.length} archivos).` : `\n${failed} archivo(s) con fallas.`)
  exit = failed === 0 ? 0 : 1
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
} finally {
  // vite corre bajo npx: se cierra todo el grupo de procesos para no dejar servidores abiertos.
  for (const server of servers) { try { process.kill(-server.pid, 'SIGTERM') } catch { server.kill('SIGTERM') } }
}
process.exit(exit)
