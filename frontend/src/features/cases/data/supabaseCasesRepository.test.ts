import { describe, expect, it } from 'vitest'
import type { CaseManagementUpdate, SupportCase } from '../types/SupportCase'
import { planChanges } from './supabaseCasesRepository'

// Caso ficticio: solo importan los campos que el plan compara.
const stored: SupportCase = {
  id: 'c-1',
  status: 'En gestión',
  identifiers: { requestId: 'R-1' },
  operations: { currentManagementStatus: 'Diagnostico SN2', caseStatus: 'Abierta', priority: 'Alta' },
  results: { causedOutage: true, outageMinutes: 45 },
}
const plan = (updates: CaseManagementUpdate) => planChanges(stored, updates)

describe('planChanges: ESTADO CASO lo gestiona N2', () => {
  it('un cambio de ESTADO CASO se envía a case_status', () => {
    expect(plan({ operations: { caseStatus: 'Suspendida' } }).columns).toEqual({ case_status: 'Suspendida' })
  })
  it('el mismo valor no genera cambio', () => {
    expect(plan({ operations: { caseStatus: 'Abierta' } }).columns).toEqual({})
  })
  it('solo escribe case_status: el estado de SN1 no tiene columna ni campo para escribirse desde aquí', () => {
    const changes = plan({ operations: { caseStatus: 'Cerrada', currentManagementStatus: 'Diagnostico SN2' } })
    expect(Object.keys(changes.columns)).toEqual(['case_status'])
  })
  it('los campos que calcula el sistema siguen rechazándose', () => {
    expect(() => plan({ operations: { providerName: 'OTRO' } })).toThrow(/no se pueden editar/)
    expect(() => plan({ dates: { firstResponseByN2At: '2026-11-01T10:00:00-05:00' } })).toThrow(/no se pueden editar/)
    expect(() => plan({ results: { solutionMinutes: 5 } })).toThrow(/no se pueden editar/)
  })
})

describe('planChanges: minutos de indisponibilidad', () => {
  it('cambiar a «No» sin enviar minutos conserva el valor registrado (no se manda null)', () => {
    const columns = plan({ results: { causedOutage: false } }).columns
    expect(columns).toEqual({ caused_outage: false })
    expect('outage_minutes' in columns).toBe(false)
  })
  it('una clave de minutos sin valor tampoco los borra', () => {
    expect('outage_minutes' in plan({ results: { causedOutage: false, outageMinutes: undefined } }).columns).toBe(false)
  })
  it('con «Sí» y un valor nuevo sí se actualizan', () => {
    expect(plan({ results: { causedOutage: true, outageMinutes: 60 } }).columns).toEqual({ outage_minutes: 60 })
  })
  it('el mismo número no genera cambio', () => {
    expect(plan({ results: { causedOutage: true, outageMinutes: 45 } }).columns).toEqual({})
  })
})
