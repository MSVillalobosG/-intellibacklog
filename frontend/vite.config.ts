import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Carga local de demostración del conector de Outlook (conector.py --demo-local): solo en el servidor de desarrollo, nunca en el build.
 * Entrega .ingesta-local/correos.json (excluido de Git); si no existe, o con INGESTA_LOCAL=off, responde una lista vacía.
 */
function localMailIngest(): Plugin {
  const file = fileURLToPath(new URL('./.ingesta-local/correos.json', import.meta.url))
  return {
    name: 'intellibacklog-ingesta-local',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__ingesta-local/correos.json', (_req, res) => {
        let body = '[]'
        // INGESTA_LOCAL=off (lo usan las pruebas e2e): no se leen correos reales y la demostración queda con sus datos fijos.
        if (process.env.INGESTA_LOCAL !== 'off') {
          try { body = readFileSync(file, 'utf8') } catch { /* sin carga local: lista vacía */ }
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(body)
      })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localMailIngest(),
  ],
  server: {
    host: '0.0.0.0',
    port: 5174,
    // En WSL / contenedores el sistema de archivos no avisa de los cambios: sin sondeo la pantalla no se actualiza al editar.
    watch: { usePolling: true, interval: 300 },
  },
})
