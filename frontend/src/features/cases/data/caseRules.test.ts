import { describe, expect, it } from 'vitest'
import { closureRequirements, dueSemaphore, missingForClosure, solutionMinutes } from './caseRules'

const complete = {
  errorType: 'Error de Usuario', rootCauseId: 'rc-1', customerAffected: false, causedOutage: false,
  correctionApplied: false, resolvedOnFirstDelivery: true,
}

describe('reglas de cierre', () => {
  it('un caso vacío lista todos los campos obligatorios', () => {
    expect(missingForClosure({})).toEqual([
      'Tipo de error', 'Causa raíz', '¿Afectó al cliente?', '¿Causó indisponibilidad?', '¿Requirió corrección?', '¿Resultó en primera entrega?',
    ])
  })

  it('con todo completo no falta nada', () => {
    expect(missingForClosure(complete)).toEqual([])
  })

  it('un "No" cuenta como respuesta (no es vacío)', () => {
    expect(closureRequirements(complete).every((r) => !r.missing)).toBe(true)
  })

  it('si causó indisponibilidad exige los minutos', () => {
    expect(missingForClosure({ ...complete, causedOutage: true })).toEqual(['Minutos de indisponibilidad'])
    expect(missingForClosure({ ...complete, causedOutage: true, outageMinutes: 0 })).toEqual([])
    expect(missingForClosure({ ...complete, causedOutage: true, outageMinutes: -5 })).toEqual(['Minutos de indisponibilidad'])
  })

  it('un texto vacío en el tipo de error cuenta como faltante', () => {
    expect(missingForClosure({ ...complete, errorType: '' })).toEqual(['Tipo de error'])
  })
})

describe('semáforo de plazo', () => {
  const now = new Date('2026-11-05T15:00:00Z') // 10:00 en Bogotá
  it('vencido, vence hoy, vence en 2 días y al día', () => {
    expect(dueSemaphore('2026-11-04', now)).toBe('vencido')
    expect(dueSemaphore('2026-11-05', now)).toBe('hoy')
    expect(dueSemaphore('2026-11-06', now)).toBe('dos_dias')
    expect(dueSemaphore('2026-11-07', now)).toBe('dos_dias')
    expect(dueSemaphore('2026-11-08', now)).toBe('al_dia')
  })
  it('una fecha con hora vence cuando pasa ese momento', () => {
    expect(dueSemaphore('2026-11-05T14:00:00Z', now)).toBe('vencido')
    expect(dueSemaphore('2026-11-05T20:00:00Z', now)).toBe('hoy')
  })
  it('usa el día de Bogotá, no el de UTC', () => {
    const late = new Date('2026-11-06T03:00:00Z') // 22:00 del 5 de noviembre en Bogotá
    expect(dueSemaphore('2026-11-05', late)).toBe('hoy')
  })
  it('sin fecha o con el caso cerrado no hay semáforo', () => {
    expect(dueSemaphore(undefined, now)).toBe('sin_fecha')
    expect(dueSemaphore('2026-11-01', now, true)).toBe('sin_fecha')
  })
})

describe('tiempo de solución', () => {
  it('son minutos calendario entre la recepción y el cierre', () => {
    expect(solutionMinutes('2026-11-05T10:00:00Z', '2026-11-05T12:30:00Z')).toBe(150)
    expect(solutionMinutes('2026-11-05T10:00:00Z', '2026-11-05T10:00:20Z')).toBe(0)
  })
  it('sin fechas no se calcula, y nunca es negativo', () => {
    expect(solutionMinutes(undefined, '2026-11-05T10:00:00Z')).toBeUndefined()
    expect(solutionMinutes('2026-11-05T12:00:00Z', '2026-11-05T10:00:00Z')).toBe(0)
  })
})
