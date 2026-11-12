import { describe, expect, it } from 'vitest'
import { computeAnalystIndicators, formatDuration } from './analystIndicators'
import type { IndicatorCase } from './repositoryTypes'

const closed = (extra: Partial<IndicatorCase> = {}): IndicatorCase => ({ status: 'Cerrado', ...extra })

describe('computeAnalystIndicators', () => {
  it('sin casos no inventa promedios ni porcentajes', () => {
    const r = computeAnalystIndicators([])
    expect(r.total).toBe(0)
    expect(r.avgSolutionMinutes).toBeNull()
    expect(r.avgFirstResponseMinutes).toBeNull()
    expect(r.firstDeliveryPct).toBeNull()
  })

  it('cuenta por estado de lista y excluye anulados de los activos', () => {
    const r = computeAnalystIndicators([
      { status: 'Asignado' }, { status: 'En gestión' }, { status: 'Pendiente de tercero' }, { status: 'Escalado' }, closed(), { status: 'Anulado' },
    ])
    expect(r).toMatchObject({ active: 4, pending: 1, escalated: 1, closed: 1, total: 6 })
  })

  it('el tiempo de solución promedia solo los cerrados que lo tienen', () => {
    const r = computeAnalystIndicators([closed({ solutionMinutes: 60 }), closed({ solutionMinutes: 120 }), closed(), { status: 'Escalado', solutionMinutes: 9999 }])
    expect(r.avgSolutionMinutes).toBe(90)
    expect(r.basis.solution).toBe(2)
  })

  it('la primera respuesta necesita ambas fechas con hora y descarta las fechas sin hora', () => {
    const r = computeAnalystIndicators([
      { status: 'Asignado', receivedAt: '2026-10-01T08:00:00-05:00', firstResponseAt: '2026-10-01T09:30:00-05:00' },
      { status: 'Asignado', receivedAt: '2026-10-01T00:00:00-05:00', firstResponseAt: '2026-10-05T00:00:00-05:00', dateOnly: true },
      { status: 'Asignado', receivedAt: '2026-10-01T08:00:00-05:00' },
      { status: 'Asignado', receivedAt: '2026-10-02T08:00:00-05:00', firstResponseAt: '2026-10-01T08:00:00-05:00' },
    ])
    expect(r.avgFirstResponseMinutes).toBe(90)
    expect(r.basis.firstResponse).toBe(1)
  })

  it('primera entrega: porcentaje sobre los cerrados con respuesta registrada', () => {
    const r = computeAnalystIndicators([closed({ resolvedOnFirstDelivery: true }), closed({ resolvedOnFirstDelivery: false }), closed({ resolvedOnFirstDelivery: true }), closed()])
    expect(r.firstDeliveryPct).toBe(66.7)
    expect(r.basis.firstDelivery).toBe(3)
  })

  it('agrupa por aplicación, tipo de error y grupo de causa raíz con «Sin registrar»', () => {
    const r = computeAnalystIndicators([
      { status: 'Asignado', application: 'Atlas', errorType: 'Error de Usuario' },
      { status: 'Asignado', application: 'Atlas' },
      closed({ application: 'Orion', rootCauseGroup: 'Tecnológico' }),
      closed({ application: 'Orion' }),
    ])
    expect(r.byApplication).toEqual([{ name: 'Atlas', count: 2 }, { name: 'Orion', count: 2 }])
    expect(r.byErrorType).toEqual([{ name: 'Sin registrar', count: 3 }, { name: 'Error de Usuario', count: 1 }])
    expect(r.byRootCauseGroup).toEqual([{ name: 'Sin registrar', count: 1 }, { name: 'Tecnológico', count: 1 }])
  })

  it('cuenta afectación al cliente, indisponibilidad y N3 solo cuando son verdaderos', () => {
    const r = computeAnalystIndicators([
      { status: 'Asignado', customerAffected: true, causedOutage: true, escalatedToN3: true },
      { status: 'Asignado', customerAffected: false, causedOutage: false, escalatedToN3: false },
      { status: 'Asignado' },
    ])
    expect(r).toMatchObject({ customerAffected: 1, outage: 1, escalatedToN3: 1 })
  })
})

describe('formatDuration', () => {
  it('formatea minutos, horas y días', () => {
    expect(formatDuration(null)).toBe('No disponible')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(95)).toBe('1 h 35 min')
    expect(formatDuration(2900)).toBe('2 d 0 h')
  })
})
