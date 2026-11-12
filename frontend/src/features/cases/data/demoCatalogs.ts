import type { CaseCatalogs, RootCauseOption, StatusOption } from './repositoryTypes'

/** Catalogs for the demo mode only: the same statuses and error types as production, with a few fictitious root causes. */
const statuses: StatusOption[] = [
  { name: 'Diagnostico SN2', category: 'en_gestion', isClosing: false },
  { name: 'Pendiente Respuesta Usuario', category: 'pendiente_tercero', isClosing: false },
  { name: 'Pendiente Respuesta Infraestructura', category: 'pendiente_tercero', isClosing: false },
  { name: 'Pendiente Ejecución SBD', category: 'pendiente_tercero', isClosing: false },
  { name: 'Pendiente Ejecución Operadores', category: 'pendiente_tercero', isClosing: false },
  { name: 'Escalado Al Proveedor', category: 'escalado', isClosing: false },
  { name: 'Escalado Al Administrador', category: 'escalado', isClosing: false },
  { name: 'Cerrada', category: 'cerrado', isClosing: true },
]

export const demoCatalogs: CaseCatalogs = {
  managementStatuses: statuses,
  errorTypes: ['Error de Aplicación', 'Error de Infraestructura', 'Error de Usuario', 'Solicitud Información', 'Cambio de Datos', 'Requerimiento'],
  caseStatuses: ['Abierta', 'Aceptada', 'Pendiente por Aceptación', 'Suspendida', 'Cerrada', 'Anulada'],
}

export const demoRootCauses: RootCauseOption[] = [
  { id: 'demo-rc-1', code: 'DEMO1', group: 'Tecnológico', label: 'Falla de aplicación - causa de demostración' },
  { id: 'demo-rc-2', code: 'DEMO2', group: 'Tecnológico', label: 'Falla de infraestructura - causa de demostración' },
  { id: 'demo-rc-3', code: 'DEMO3', group: 'No tecnológico', label: 'Error de usuario - causa de demostración' },
  { id: 'demo-rc-4', code: 'DEMO4', group: 'No tecnológico', label: 'Solicitud de información - causa de demostración' },
]

const listStatus: Record<StatusOption['category'], 'En gestión' | 'Pendiente de tercero' | 'Escalado' | 'Cerrado'> = {
  en_gestion: 'En gestión', pendiente_tercero: 'Pendiente de tercero', escalado: 'Escalado', cerrado: 'Cerrado',
}

/** List status that follows the management status, as the database does. */
export function statusFromManagement(name?: string) {
  const option = statuses.find((s) => s.name === name)
  return option ? listStatus[option.category] : undefined
}
