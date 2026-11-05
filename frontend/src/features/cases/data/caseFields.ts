/** Display labels and value formatting shared by the demo and Supabase history. */
export const FIELD_LABELS: Record<string, string> = {
  providerName: 'Nombre del proveedor', currentManagementStatus: 'Estado de gestión', caseStatus: 'Estado del caso',
  errorType: 'Tipo de error', observations: 'Novedad de gestión', customerAffected: 'Afectación al cliente',
  escalatedToN3: 'Escalamiento a N3', priority: 'Prioridad', escalatedToN3At: 'Fecha de escalamiento a N3',
  lastManagedAt: 'Fecha de última gestión', lastProviderResponseAt: 'Fecha de última respuesta del proveedor',
  receivedByN2At: 'Fecha de recepción por SN2', firstResponseByN2At: 'Fecha de primera respuesta por SN2',
  closedAt: 'Fecha de cierre', solutionMinutes: 'Tiempo de solución', outageMinutes: 'Tiempo de indisponibilidad',
  resolvedOnFirstDelivery: 'Resultado en primera entrega', causedOutage: 'Indisponibilidad causada',
  correctionApplied: 'Corrección realizada', providerServiceNumber: 'Ticket del proveedor', group: 'Grupo de causa raíz', description: 'Causa raíz',
}

export function formatValue(field: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return 'Sin registrar'
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (field === 'solutionMinutes' || field === 'outageMinutes') return `${value} min`
  if (field.endsWith('At') && typeof value === 'string') {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value
    const day = date.toLocaleDateString('es-CO')
    return value.includes('T') ? `${day} ${date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}` : day
  }
  return String(value)
}
