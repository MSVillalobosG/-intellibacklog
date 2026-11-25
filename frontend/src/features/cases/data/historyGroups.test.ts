import { describe, expect, it } from 'vitest'
import { groupHistory } from './historyGroups'
import type { CaseHistoryEvent } from '../types/SupportCase'

const ev = (id: string, at: string, actor: string, type: string, extra: Partial<CaseHistoryEvent> = {}): CaseHistoryEvent =>
  ({ id, at: at as CaseHistoryEvent['at'], actor, type, title: `${type} ${id}`, ...extra })
const ch = (field: string, label: string, from: string, to: string) => [{ field, label, from, to }]

describe('historial agrupado por acción', () => {
  it('un mismo guardado (misma persona, mismo momento) es una sola acción con todos sus datos', () => {
    const groups = groupHistory([
      ev('1', '2026-11-24T15:52:00.100Z', 'Johnsson', 'RESULT_UPDATED', { changes: ch('correctionApplied', 'Corrección realizada', 'Sin registrar', 'No') }),
      ev('2', '2026-11-24T15:52:00.100Z', 'Johnsson', 'RESULT_UPDATED', { changes: ch('causedOutage', 'Indisponibilidad causada', 'Sin registrar', 'No') }),
      ev('3', '2026-11-24T15:52:00.100Z', 'Johnsson', 'MANAGEMENT_UPDATED', { changes: ch('customerAffected', 'Afectación al cliente', 'Sin registrar', 'Sí') }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].headline).toBe('Actualizó 3 datos: corrección realizada, indisponibilidad causada, afectación al cliente')
    expect(groups[0].changes.map((c) => c.to)).toEqual(['No', 'No', 'Sí'])
  })

  it('el título dice exactamente qué pasó: estado, escalamiento con ticket, cierre, novedad', () => {
    const t = (events: CaseHistoryEvent[]) => groupHistory(events)[0].headline
    expect(t([ev('1', '2026-11-24T10:00:00Z', 'Ana', 'STATUS_CHANGED', { changes: ch('currentManagementStatus', 'Estado de gestión', 'Diagnostico SN2', 'Pendiente Respuesta Usuario') })]))
      .toBe('Cambió el estado de gestión a «Pendiente Respuesta Usuario»')
    expect(t([ev('1', '2026-11-24T10:00:00Z', 'Ana', 'PROVIDER_ESCALATED', { changes: ch('providerServiceNumber', 'Ticket del proveedor', 'Sin registrar', '11956231132') }),
      ev('2', '2026-11-24T10:00:00Z', 'Ana', 'STATUS_CHANGED', { changes: ch('currentManagementStatus', 'Estado de gestión', 'Diagnostico SN2', 'Escalado Al Proveedor') })]))
      .toBe('Escaló el caso al proveedor (ticket 11956231132)')
    expect(t([ev('1', '2026-11-24T10:00:00Z', 'Ana', 'CASE_CLOSED', { changes: ch('currentManagementStatus', 'Estado de gestión', 'X', 'Cerrada') })])).toBe('Cerró el caso')
    expect(t([ev('1', '2026-11-24T10:00:00Z', 'Ana', 'NOVELTY', { note: 'Se revisó el log' }),
      ev('2', '2026-11-24T10:00:00Z', 'Ana', 'DATES_UPDATED', { changes: ch('firstResponseByN2At', 'Fecha de primera respuesta por SN2', 'Sin registrar', '24/11/2026 10:00') })]))
      .toBe('Registró una novedad')
  })

  it('el asunto puesto por el sistema desde el hilo de Helpdesk lo dice así, con el antes y el ahora', () => {
    const [g] = groupHistory([ev('1', '2026-11-24T15:39:00Z', 'Sistema', 'MANAGEMENT_UPDATED', { changes: ch('subject', 'Asunto del caso', 'Confirmamos que el tercero…', 'RE: Actualización beneficiarios') })])
    expect(g.headline).toBe('Asunto del caso actualizado desde el hilo de Helpdesk')
    expect(g.changes[0]).toMatchObject({ from: 'Confirmamos que el tercero…', to: 'RE: Actualización beneficiarios' })
  })

  it('dos acciones seguidas de la misma persona, aunque sea en segundos, son entradas distintas', () => {
    const groups = groupHistory([
      ev('1', '2026-11-24T10:00:00Z', 'Ana', 'NOVELTY', { note: 'Revisé el log' }),
      ev('2', '2026-11-24T10:00:01Z', 'Ana', 'PROVIDER_ESCALATED', { changes: ch('providerServiceNumber', 'Ticket del proveedor', 'Sin registrar', 'T-1') }),
    ])
    expect(groups.map((g) => g.headline)).toEqual(['Escaló el caso al proveedor (ticket T-1)', 'Registró una novedad'])
  })

  it('personas distintas, momentos distintos o la creación del caso no se mezclan; lo más reciente va primero', () => {
    const groups = groupHistory([
      ev('1', '2026-11-24T12:01:00Z', 'Sistema', 'CASE_CREATED'),
      ev('2', '2026-11-24T12:01:00.5Z', 'Sistema', 'ASSIGNED', { title: 'Caso asignado a Johnsson' }),
      ev('3', '2026-11-24T15:00:00Z', 'Johnsson', 'NOVELTY', { note: 'Primera revisión' }),
      ev('4', '2026-11-24T15:00:01Z', 'Líder', 'PRIORITY_CHANGED', { changes: ch('priority', 'Prioridad', 'Sin registrar', 'Alta') }),
    ])
    expect(groups.map((g) => g.headline)).toEqual(['Actualizó prioridad', 'Registró una novedad', 'Caso asignado a Johnsson', 'CASE_CREATED 1'])
  })
})
