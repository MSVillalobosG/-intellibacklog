// Configuración de Vite solo para las pruebas e2e: igual que la de la aplicación, pero SIN leer los archivos .env del proyecto.
// Así el servidor de demostración nunca queda en modo Supabase por las credenciales reales de quien ejecuta las pruebas, y el de
// «Supabase simulado» recibe sus variables solo por el entorno del proceso (ver e2e/run.mjs).
import { tmpdir } from 'node:os'
import path from 'node:path'
import { mergeConfig } from 'vite'
import base from '../vite.config'

// cacheDir aparte: los servidores de prueba no comparten la caché de dependencias con el servidor de desarrollo (pnpm dev),
// que si no se reoptimizan mutuamente y las páginas fallan con «504 Outdated Optimize Dep».
export default mergeConfig(base, { envDir: tmpdir(), cacheDir: path.join(tmpdir(), 'intellibacklog-e2e-vite') })
