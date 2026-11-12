// Configuración de Vite solo para las pruebas e2e: igual que la de la aplicación, pero SIN leer los archivos .env del proyecto.
// Así el servidor de demostración nunca queda en modo Supabase por las credenciales reales de quien ejecuta las pruebas, y el de
// «Supabase simulado» recibe sus variables solo por el entorno del proceso (ver e2e/run.mjs).
import { tmpdir } from 'node:os'
import { mergeConfig } from 'vite'
import base from '../vite.config'

export default mergeConfig(base, { envDir: tmpdir() })
