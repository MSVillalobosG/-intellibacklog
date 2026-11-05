/** Initial working options; these are not yet centrally approved catalogs. */
export const CASE_STATUS_OPTIONS = [
  'Abierta',
  'Aceptada',
  'Anulada',
  'Cerrada',
  'Suspendida',
] as const

const INITIAL_MANAGEMENT_STATUS_OPTIONS = [
  'Cerrada',
  'Diagnóstico SN2',
  'Escalado Al Administrador',
  'Escalado al proveedor',
  'Pendiente ejecución operadores',
  'Pendiente Ejecución SBD',
  'Pendiente Respuesta Infraestructura',
  'Pendiente Respuesta Usuario',
]

const INITIAL_ERROR_TYPE_OPTIONS = [
  'Cambio de Datos',
  'Error de Aplicación',
  'Error de Infraestructura',
  'Error de Usuario',
  'Requerimiento',
  'Solicitud Información',
]

/** Custom options are kept in this browser's localStorage (demo persistence, not shared between users). */
const CATALOG_STORAGE_KEY = 'intellibacklog.catalogs.v1'
type StoredCatalogs = { managementStatus?: string[]; errorType?: string[] }

function readStoredCatalogs(): StoredCatalogs {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as StoredCatalogs) : {}
  } catch {
    return {}
  }
}

function persistCatalogs() {
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify({
      managementStatus: sessionManagementStatusOptions.filter((o) => !INITIAL_MANAGEMENT_STATUS_OPTIONS.includes(o)),
      errorType: sessionErrorTypeOptions.filter((o) => !INITIAL_ERROR_TYPE_OPTIONS.includes(o)),
    } satisfies StoredCatalogs))
  } catch {
    // Storage unavailable: options stay in memory for this session.
  }
}

const storedCatalogs = readStoredCatalogs()
let sessionManagementStatusOptions = [...INITIAL_MANAGEMENT_STATUS_OPTIONS, ...(storedCatalogs.managementStatus ?? [])]
let sessionErrorTypeOptions = [...INITIAL_ERROR_TYPE_OPTIONS, ...(storedCatalogs.errorType ?? [])]

function addUniqueOption(options: string[], value: string): string[] | undefined {
  const normalizedValue = value.trim()
  if (!normalizedValue) return undefined

  const alreadyExists = options.some(
    (option) => option.toLocaleLowerCase() === normalizedValue.toLocaleLowerCase(),
  )
  if (alreadyExists) return undefined

  return [...options, normalizedValue]
}

export function getManagementStatusOptions(): string[] {
  return [...sessionManagementStatusOptions]
}

export function addSessionManagementStatus(value: string): boolean {
  const nextOptions = addUniqueOption(sessionManagementStatusOptions, value)
  if (!nextOptions) return false

  sessionManagementStatusOptions = nextOptions
  persistCatalogs()
  return true
}

export function getErrorTypeOptions(): string[] {
  return [...sessionErrorTypeOptions]
}

export function addSessionErrorType(value: string): boolean {
  const nextOptions = addUniqueOption(sessionErrorTypeOptions, value)
  if (!nextOptions) return false

  sessionErrorTypeOptions = nextOptions
  persistCatalogs()
  return true
}

/** CAUSA RAIZ GRUPO values from the workbook's "parametros" sheet. */
export const ROOT_CAUSE_GROUP_OPTIONS = ['TECNOLOGICO', 'NO TECNOLOGICO'] as const
