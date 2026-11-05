import type { SupportCase } from '../types/SupportCase'

/**
 * Closed or voided in the source workbook: CASOS "ESTADO CASO" (Cerrada, Anulada),
 * "ESTADO ACTUAL GESTIÓN" (Cerrada) or a recorded FECHA CIERRE.
 * "Suspendida" is treated as still open; confirm with the process owner.
 */
export function isActive(supportCase: SupportCase): boolean {
  const { caseStatus, currentManagementStatus } = supportCase.operations ?? {}
  if (supportCase.dates?.closedAt) return false
  if (caseStatus === 'Cerrada' || caseStatus === 'Anulada') return false
  return currentManagementStatus?.trim().toLocaleLowerCase() !== 'cerrada'
}

/**
 * Window (in days) for "próximos a vencer". Deliberately undefined: neither the SLA rule nor
 * the alert window is defined in the workbook, so no case is flagged until the business sets it.
 * Due dates themselves come from Base SN1 "FECHA VENCIMIENTO SOLICITUD" (joined by IDSOLICITUD);
 * no importer exists yet, so demo cases carry none.
 */
export const DUE_SOON_WINDOW_DAYS: number | undefined = undefined
