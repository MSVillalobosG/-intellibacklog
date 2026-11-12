import { currentUser } from './currentAnalyst'
import type { UpdateResult } from './repositoryTypes'
import { FIELD_LABELS, formatValue } from './caseFields'
import { statusFromManagement } from './demoCatalogs'
import type {
  CaseDateValue,
  CaseHistoryChange,
  CaseHistoryEvent,
  CaseId,
  CaseManagementUpdate,
  ISODateTime,
  SupportCase,
} from '../types/SupportCase'

const seedCases: SupportCase[] = [
  {
    id: 'demo-case-001',
    identifiers: { requestId: 'DEMO-2026-001', providerServiceNumber: 'SERV-DEMO-001' },
    application: 'Atlas',
    subject: 'Error al guardar cambios en el perfil',
    status: 'En gestión',
    originalRequest: { affectedUser: 'Solicitante de prueba 01' },
    operations: { owner: currentUser.name, priority: 'Alta' },
    dates: { lastManagedAt: '2026-10-22T09:15:00-05:00' },
    origin: { source: 'demo' },
  },
  {
    id: 'demo-case-002',
    identifiers: { requestId: 'DEMO-2026-002', providerServiceNumber: 'SERV-DEMO-002' },
    application: 'Orion',
    subject: 'Acceso bloqueado después de varios intentos',
    status: 'Asignado',
    originalRequest: { affectedUser: 'Solicitante de prueba 02' },
    operations: { owner: currentUser.name, priority: 'Media' },
    dates: { lastManagedAt: '2026-10-22T08:40:00-05:00' },
    origin: { source: 'demo' },
  },
  {
    id: 'demo-case-003',
    identifiers: { requestId: 'DEMO-2026-003', providerServiceNumber: 'SERV-DEMO-003' },
    application: 'Atlas',
    subject: 'La descarga del reporte queda incompleta',
    status: 'Pendiente de tercero',
    operations: { owner: currentUser.name, priority: 'Media' },
    dates: { lastManagedAt: '2026-10-21T16:20:00-05:00' },
    origin: { source: 'demo' },
  },
  {
    id: 'demo-case-004',
    identifiers: { requestId: 'DEMO-2026-004', providerServiceNumber: 'SERV-DEMO-004' },
    application: 'Nexo',
    subject: 'No se refleja la actualización de permisos',
    status: 'Asignado',
    originalRequest: { affectedUser: 'Solicitante de prueba 03' },
    operations: { owner: currentUser.name, priority: 'Baja' },
    dates: { lastManagedAt: '2026-10-21T14:05:00-05:00' },
    origin: { source: 'demo' },
  },
  {
    id: 'demo-case-005',
    identifiers: { requestId: 'DEMO-2026-005', providerServiceNumber: 'SERV-DEMO-005' },
    application: 'Orion',
    subject: 'Mensaje de validación no permite continuar',
    status: 'En gestión',
    originalRequest: { affectedUser: 'Solicitante de prueba 04' },
    operations: { owner: currentUser.name, priority: 'Alta' },
    dates: { lastManagedAt: '2026-10-20T11:30:00-05:00' },
    origin: { source: 'demo' },
  },
  {
    id: 'demo-case-006',
    identifiers: { requestId: 'DEMO-2026-006', providerServiceNumber: 'SERV-DEMO-006' },
    application: 'Nexo',
    subject: 'Caso de otro analista (no debe aparecer en la bandeja)',
    status: 'Asignado',
    operations: { owner: 'Otro Analista Demo', priority: 'Baja' },
    origin: { source: 'demo' },
  },
]

/** Only cases whose owner (DUEÑO DEL CASO) is the current user. */
export function getAssignedCases(): SupportCase[] {
  return demoAssignedCases.filter((supportCase) => supportCase.operations?.owner === currentUser.name)
}

const SECTIONS = ['identifiers', 'operations', 'dates', 'results', 'rootCause'] as const
type Section = (typeof SECTIONS)[number]

/**
 * Demo persistence: per-case edits and history live in this browser's localStorage.
 * This is NOT a centralized, multi-user audit log; a backend must own that.
 */
const STORAGE_KEY = 'intellibacklog.demo.cases.v1'
type StoredCase = Pick<SupportCase, Section | 'history'>

function readStored(): Record<CaseId, StoredCase> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<CaseId, StoredCase>) : {}
  } catch {
    return {}
  }
}

function writeStored(supportCase: SupportCase) {
  try {
    const stored = readStored()
    stored[supportCase.id] = {
      identifiers: supportCase.identifiers, operations: supportCase.operations, dates: supportCase.dates, results: supportCase.results,
      rootCause: supportCase.rootCause, history: supportCase.history,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // Storage unavailable: changes stay in memory until reload.
  }
}

let demoAssignedCases: SupportCase[] = (() => {
  const stored = readStored()
  return seedCases.map((supportCase) => ({ ...supportCase, ...stored[supportCase.id] }))
})()

const nowIso = () => new Date().toISOString() as ISODateTime

/**
 * Automatic dates (not editable by the analyst):
 * - lastManagedAt: the moment a save with real changes happens.
 * - closedAt: set when the case status becomes "Cerrada"; cleared if a closed case is reopened.
 */
function withAutomaticDates(supportCase: SupportCase, updates: CaseManagementUpdate, at: CaseDateValue): CaseManagementUpdate {
  const closedNow = updates.operations?.currentManagementStatus === 'Cerrada'
  const wasClosed = supportCase.operations?.currentManagementStatus === 'Cerrada'
  const dates = { ...updates.dates, lastManagedAt: at }
  if (closedNow && !supportCase.dates?.closedAt) dates.closedAt = at
  else if (wasClosed && updates.operations?.currentManagementStatus !== undefined && !closedNow) dates.closedAt = undefined
  return { ...updates, dates }
}

function diffUpdates(supportCase: SupportCase, updates: CaseManagementUpdate): CaseHistoryChange[] {
  const changes: CaseHistoryChange[] = []
  for (const section of SECTIONS) {
    const next: Record<string, unknown> = { ...updates[section] }
    const current: Record<string, unknown> = { ...supportCase[section] }
    for (const field of Object.keys(next)) {
      if (field === 'id') continue
      if (JSON.stringify(next[field]) === JSON.stringify(current[field])) continue
      changes.push({ field, label: FIELD_LABELS[field] ?? field, from: formatValue(field, current[field]), to: formatValue(field, next[field]) })
    }
  }
  return changes
}


/** Database event type that corresponds to a demo change, so the demo history can be classified like the real one. */
function demoEventType(field: string, isNote: boolean, to: string): string {
  if (isNote) return 'NOVELTY'
  if (field === 'currentManagementStatus') return to === 'Cerrada' ? 'CASE_CLOSED' : 'STATUS_CHANGED'
  if (field === 'escalatedToN3' || field === 'escalatedToN3At') return 'ESCALATED'
  if (field === 'providerServiceNumber' || field === 'providerName') return 'PROVIDER_ESCALATED'
  if (field === 'lastProviderResponseAt') return 'PROVIDER_RESPONSE'
  if (field === 'group' || field === 'description') return 'ROOT_CAUSE_UPDATED'
  if (field === 'priority') return 'PRIORITY_CHANGED'
  return 'MANAGEMENT_UPDATED'
}

/** Applies the analyst's edits and records one history event per changed field. Returns undefined for unknown cases. */
export function updateCaseOperations(
  caseId: CaseId,
  updates: CaseManagementUpdate,
  actor: string,
): UpdateResult | undefined {
  const current = demoAssignedCases.find((supportCase) => supportCase.id === caseId)
  if (!current) return undefined

  // lastManagedAt is automatic, so it never counts as a user change by itself.
  const { lastManagedAt: _ignored, ...userDates } = updates.dates ?? {}
  void _ignored
  const userUpdates = { ...updates, dates: userDates }
  if (diffUpdates(current, withAutomaticDatesPreview(current, userUpdates)).length === 0) {
    return { supportCase: current, changed: false }
  }

  const at = nowIso()
  const merged = withAutomaticDates(current, userUpdates, at)
  const changes = diffUpdates(current, merged)
  const events: CaseHistoryEvent[] = changes
    .filter((change) => change.field !== 'lastManagedAt')
    .map((change, index) => {
      const isNote = change.field === 'observations' && change.to !== 'Sin registrar'
      return {
        id: `${caseId}-${Date.parse(at)}-${index}`,
        at,
        actor,
        type: demoEventType(change.field, isNote, change.to),
        title: isNote ? 'Novedad de gestión registrada' : `${change.label} actualizado`,
        ...(isNote ? { note: change.to } : { changes: [change] }),
      }
    })

  const updated: SupportCase = {
    ...current,
    status: statusFromManagement(merged.operations?.currentManagementStatus ?? current.operations?.currentManagementStatus) ?? current.status,
    identifiers: { ...current.identifiers, ...merged.identifiers },
    operations: { ...current.operations, ...merged.operations },
    dates: { ...current.dates, ...merged.dates },
    results: { ...current.results, ...merged.results },
    rootCause: { ...current.rootCause, ...merged.rootCause },
    history: [...(current.history ?? []), ...events],
  }
  demoAssignedCases = demoAssignedCases.map((supportCase) => (supportCase.id === caseId ? updated : supportCase))
  writeStored(updated)
  return { supportCase: updated, changed: true }
}

/** Same automatic-date rules with a placeholder timestamp, only to detect whether anything really changed. */
function withAutomaticDatesPreview(supportCase: SupportCase, updates: CaseManagementUpdate): CaseManagementUpdate {
  const { lastManagedAt: _drop, ...dates } = withAutomaticDates(supportCase, updates, '1970-01-01').dates ?? {}
  void _drop
  return { ...updates, dates }
}


/** One mail of the local demo load written by the Outlook connector (conector.py --demo-local), same contract as ingest-email. */
type LocalMail = {
  message_id?: string; received_at?: string; subject?: string; request_id?: string; order_number?: string; recipient?: string
  affected_user?: string; phone?: string; location?: string; description?: string; case_subject?: string
  sn1?: 'coincide' | 'sin_coincidencia' | 'revision' | null
}

/** Same rules as ingest_assignment_email: no request id or «revision» → no case; without Base SN1 confirmation → pending flag. */
function fromLocalMail(mail: LocalMail): SupportCase | undefined {
  const requestId = mail.request_id?.trim()
  if (!requestId || mail.sn1 === 'revision') return undefined
  const id = `correo-${requestId}`
  const at = (mail.received_at ?? nowIso()) as ISODateTime
  return {
    id,
    identifiers: { requestId, orderNumber: mail.order_number || undefined },
    subject: mail.case_subject || mail.subject || requestId,
    status: 'Asignado',
    originalRequest: {
      emailSubject: mail.subject || undefined, assignedRecipient: mail.recipient || undefined, affectedUser: mail.affected_user || undefined,
      location: mail.location || undefined, phone: mail.phone || undefined, description: mail.description || undefined,
    },
    // Demo: there is one analyst; in Supabase the owner is the mail's «Para» recipient.
    operations: { owner: currentUser.name },
    dates: { receivedByN2At: at, lastManagedAt: at },
    origin: { source: 'outlook', sourceRecordId: mail.message_id, flags: mail.sn1 === 'coincide' ? [] : ['pendiente_validacion_sn1'] },
    history: [{ id: `${id}-creado`, at, actor: 'Conector de Outlook', type: 'CASE_CREATED', title: 'Caso creado desde el correo de asignación (Outlook)' }],
  }
}

let localIngest: Promise<void> | undefined

/**
 * Adds the cases of the local demo load (dev server only). Loaded once per page; edits are kept in localStorage like any demo case.
 * A request already present is not added twice.
 */
export function loadLocalIngest(): Promise<void> {
  if (!import.meta.env.DEV) return Promise.resolve()
  localIngest ??= fetch('/__ingesta-local/correos.json', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : []))
    .then((rows: unknown) => {
      if (!Array.isArray(rows)) return
      const stored = readStored()
      for (const row of rows as LocalMail[]) {
        const created = fromLocalMail(row)
        if (!created || demoAssignedCases.some((c) => c.id === created.id || c.identifiers?.requestId === created.identifiers?.requestId)) continue
        demoAssignedCases = [...demoAssignedCases, { ...created, ...stored[created.id] }]
      }
    })
    .catch(() => undefined)
  return localIngest
}
