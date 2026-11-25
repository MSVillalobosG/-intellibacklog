import type { CaseHistoryChange, CaseHistoryEvent } from '../types/SupportCase'

/**
 * Historial legible: la base guarda una fila por dato cambiado (case_audit_log). Aquí se agrupa lo que una persona guardó en el mismo
 * momento (un «Guardar gestión», un escalamiento, un cierre) en una sola entrada, con un título que dice exactamente qué pasó y el
 * detalle «dato · antes · ahora». No se inventa nada: todo sale de los eventos reales.
 */
export type HistoryGroup = {
  id: string
  at: string
  actor: string
  /** Tipo principal de la acción (el más importante de los eventos agrupados). */
  type: string
  /** Todos los tipos de evento de la acción (para el filtro por tipo). */
  types: string[]
  headline: string
  changes: CaseHistoryChange[]
  notes: string[]
}

/** Una acción = eventos de la misma persona con la MISMA hora: la base usa la hora de la transacción para todo lo que se guardó junto.
 * Dos acciones seguidas (aunque sea en segundos) nunca se mezclan. */
const SAME_ACTION_MS = 5

/** Orden de importancia para elegir el tipo y el título de una acción con varios eventos. */
const PRIORITY = ['CASE_REJECTED', 'CASE_RESTORED', 'CASE_VOIDED', 'CASE_CLOSED', 'CASE_REOPENED', 'PROVIDER_ESCALATED', 'PROVIDER_RESPONSE', 'ESCALATED', 'CASE_CREATED',
  'REASSIGNED', 'ASSIGNED', 'STATUS_CHANGED', 'ROOT_CAUSE_UPDATED', 'PRIORITY_CHANGED', 'RESULT_UPDATED', 'DATES_UPDATED', 'NOVELTY', 'IMPORTED']

const rank = (type?: string) => { const i = PRIORITY.indexOf(type ?? ''); return i === -1 ? PRIORITY.length : i }
const quoted = (value?: string) => (value && value !== 'Sin registrar' ? `«${value}»` : '')
const changeOf = (changes: CaseHistoryChange[], field: string) => changes.find((c) => c.field === field)
const SUBJECT_FIELDS = ['subject', 'caseSubject']
/** Datos que fija el sistema al guardar: se muestran en el detalle, pero no dan el título de la acción. */
const AUTOMATIC_FIELDS = ['firstResponseByN2At', 'lastManagedAt', 'receivedByN2At', 'closedAt', 'solutionMinutes', 'escalatedToN3At', 'lastProviderResponseAt']

function headlineOf(main: CaseHistoryEvent, changes: CaseHistoryChange[], notes: string[], actor: string): string {
  const status = changeOf(changes, 'currentManagementStatus')
  const ticket = changeOf(changes, 'providerServiceNumber')
  switch (main.type) {
    case 'CASE_REJECTED': return `Rechazó el caso${main.title.startsWith('Caso rechazado: ') ? `: «${main.title.slice(16)}»` : ''}`
    case 'CASE_RESTORED': return 'Restauró el caso (lo había rechazado)'
    case 'CASE_VOIDED': return 'Anuló el caso'
    case 'CASE_CLOSED': return 'Cerró el caso'
    case 'CASE_REOPENED': return 'Reabrió el caso'
    case 'PROVIDER_ESCALATED': return `Escaló el caso al proveedor${ticket?.to && ticket.to !== 'Sin registrar' ? ` (ticket ${ticket.to})` : ''}`
    case 'PROVIDER_RESPONSE': return 'Registró la respuesta del proveedor'
    case 'ESCALATED': return 'Escaló el caso a N3'
    case 'CASE_CREATED': case 'ASSIGNED': case 'REASSIGNED': case 'IMPORTED': return main.title
  }
  if (status) return `Cambió el estado de gestión a ${quoted(status.to) || status.to}`
  const subject = changes.find((c) => SUBJECT_FIELDS.includes(c.field))
  const own = changes.filter((c) => !AUTOMATIC_FIELDS.includes(c.field))
  if (subject && own.length === 1) return actor === 'Sistema' ? 'Asunto del caso actualizado desde el hilo de Helpdesk' : 'Cambió el asunto del caso'
  const nota = notes.length ? 'Registró una novedad' : ''
  if (own.length === 0) return nota || main.title
  const names = own.slice(0, 3).map((c) => c.label.toLocaleLowerCase('es')).join(', ')
  const datos = own.length === 1 ? `actualizó ${names}` : `actualizó ${own.length} datos: ${names}${own.length > 3 ? '…' : ''}`
  return nota ? `${nota} y ${datos}` : datos.charAt(0).toUpperCase() + datos.slice(1)
}

/** Agrupa el historial (de más antiguo a más reciente, como lo entrega el repositorio) y lo devuelve del más reciente al más antiguo. */
export function groupHistory(history?: CaseHistoryEvent[]): HistoryGroup[] {
  const sorted = [...(history ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const blocks: CaseHistoryEvent[][] = []
  for (const event of sorted) {
    const last = blocks[blocks.length - 1]
    const previous = last?.[last.length - 1]
    const sameAction = previous && previous.actor === event.actor && Math.abs(Date.parse(event.at) - Date.parse(previous.at)) <= SAME_ACTION_MS
      && previous.type !== 'CASE_CREATED' && event.type !== 'CASE_CREATED'
    if (sameAction) last.push(event)
    else blocks.push([event])
  }
  return blocks.map((events) => {
    const main = [...events].sort((a, b) => rank(a.type) - rank(b.type))[0]
    const changes: CaseHistoryChange[] = []
    for (const change of events.flatMap((e) => e.changes ?? [])) {
      const i = changes.findIndex((c) => c.field === change.field)
      if (i === -1) changes.push(change)
      else changes[i] = { ...changes[i], to: change.to }   // el mismo dato dos veces en la acción: se muestra el primer «antes» y el último «ahora»
    }
    const notes = events.flatMap((e) => (e.note && e.note !== 'Sin registrar' ? [e.note] : []))
    const actor = main.actor
    return {
      id: events.map((e) => e.id).join('-'), at: events[events.length - 1].at, actor, type: main.type ?? '',
      types: [...new Set(events.map((e) => e.type ?? ''))], headline: headlineOf(main, changes, notes, actor), changes, notes,
    }
  }).reverse()
}
