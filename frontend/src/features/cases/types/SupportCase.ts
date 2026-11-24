/** Cumplimiento SLA según Base SN1: «Cumple», «No Cumple» o sin dato (la solicitud aún no llega en el reporte). */
export type SlaStatus = 'cumple' | 'no_cumple' | 'sin_dato'

/** ISO calendar date with no time component, formatted as YYYY-MM-DD. */
export type ISODate = `${number}-${number}-${number}`

/** ISO date-time whose UTC offset is explicit, for example 2026-10-22T09:15:00-05:00. */
export type ISODateTime = `${ISODate}T${number}:${number}:${number}${'Z' | `${'+' | '-'}${number}:${number}`}`

/** Source precision is preserved: date-only values never receive an invented time. */
export type CaseDateValue = ISODate | ISODateTime

/** Existing normalized statuses used by the assigned-cases list. */
export type CaseStatus = 'Asignado' | 'En gestión' | 'Pendiente de tercero' | 'Escalado' | 'Cerrado' | 'Anulado'

export type CaseId = string

export type CasePriority = 'Alta' | 'Media' | 'Baja'

/** External identifiers from the source systems; none is the internal case ID. */
export type ExternalCaseIdentifiers = {
  /** Excel IDSOLICITUD. */
  requestId?: string
  /** Excel HELPDESK PROVEEDOR. */
  providerServiceNumber?: string
  /** Base SN1 # ORDEN SERVICIO; in the assignment mail, «orden de servicio No. …» (not the request id). */
  orderNumber?: string
}

/** Optional information from the original Outlook assignment message. */
export type OriginalRequestDetails = {
  emailSubject?: string
  assignedRecipient?: string
  affectedUser?: string
  location?: string
  phone?: string
  description?: string
  relatedRequestIds?: string[]
}

/** Values captured or updated as the analyst works the case. */
export type CaseOperations = {
  /** Excel DUEÑO DEL CASO. */
  owner?: string
  /** Authenticated user id of the owner (Supabase only). */
  ownerId?: string
  /** Excel owner text kept as the historical source of a migrated case (never replaces the assigned analyst). */
  legacyOwner?: string
  /** Analyst name exactly as written in the greeting of the assignment mail (kept even when no analyst matched). */
  emailOwnerName?: string
  /** Excel NOMBRE PROVEEDOR. */
  providerName?: string
  /** Excel ESTADO ACTUAL GESTIÓN. */
  currentManagementStatus?: string
  /** Excel ESTADO CASO (case_management.case_status). ESTADO (Base SN1) is a different datum: see SupportCase.sn1.orderStatus. */
  caseStatus?: string
  /** Excel OBSERVACIONES and TIPO ERROR. */
  observations?: string
  errorType?: string
  /** Excel Afecto al cliente(S/N) and ¿Se escalo a N3?(S/N). */
  customerAffected?: boolean
  escalatedToN3?: boolean
  /** Existing demo-only priority; not a column in the supplied Excel list. */
  priority?: CasePriority
}

/** Editable subset submitted by the case-management section. */
export type CaseManagementUpdate = {
  identifiers?: Pick<ExternalCaseIdentifiers, 'providerServiceNumber'>
  operations?: Partial<Pick<
    CaseOperations,
    | 'owner'
    | 'providerName'
    | 'currentManagementStatus'
    | 'caseStatus'
    | 'errorType'
    | 'observations'
    | 'customerAffected'
    | 'escalatedToN3'
    | 'priority'
  >>
  dates?: Partial<CaseDates>
  results?: Partial<CaseResults>
  rootCause?: Partial<CaseRootCause>
}

/**
 * Excel date columns do not specify whether the source includes a time.
 * Keep date-only values as YYYY-MM-DD and event timestamps as ISO date-times
 * with Z or an explicit offset. No time or timezone is inferred when absent.
 */
export type CaseDates = {
  /** Due date from the source system (Base SN1). Never computed or assumed; absent when unknown. */
  dueDate?: CaseDateValue
  /** Excel FECHA DE ULTIMA GESTIÓN. */
  lastManagedAt?: CaseDateValue
  /** Excel FECHA ULTIMA RESPUESTA DEL PROVEEDOR. */
  lastProviderResponseAt?: CaseDateValue
  /** Excel Fecha en que se escalo a SN3. */
  escalatedToN3At?: CaseDateValue
  /** Excel FECHA RECEPCION SN2. */
  receivedByN2At?: CaseDateValue
  /** Excel FECHA PRIMERA RESPUESTA SN2. */
  firstResponseByN2At?: CaseDateValue
  /** Excel FECHA CIERRE. */
  closedAt?: CaseDateValue
}

/** Durations and boolean outcomes recorded during resolution. */
export type CaseResults = {
  /** Excel TIEMPO SOLUCION (MINUTOS). */
  solutionMinutes?: number
  /** Excel RESULTO EN PRIMERA ENTREGA. */
  resolvedOnFirstDelivery?: boolean
  /** Excel CAUSÓ INDISPONIBILIDAD (S/N). */
  causedOutage?: boolean
  /** Excel TIEMPO INDISPONIBILIDAD (MINUTOS). */
  outageMinutes?: number
  /** Excel CORRECCION (S/N). */
  correctionApplied?: boolean
}

/** Excel CAUSA RAIZ GRUPO and CAUSA RAIZ. */
export type CaseRootCause = {
  /** Catalog entry (Supabase). Required to close a case. */
  id?: string
  group?: string
  description?: string
}

/** Generic source traceability, independent of any specific storage provider. */
export type CaseOrigin = {
  source: 'demo' | 'excel' | 'outlook' | 'manual'
  sourceRecordId?: string
  importedAt?: ISODateTime
  /** Marks set by the server, e.g. «pendiente_validacion_sn1» or «orden_distinta_sn1» for cases created from a mail. */
  flags?: string[]
}

/** One field change inside a history event. Values are stored as display text so the audit entry never changes. */
export type CaseHistoryChange = {
  field: string
  label: string
  from: string
  to: string
}

/** Real event recorded when a case is saved; never synthesized and never editable from the UI. */
export type CaseHistoryEvent = {
  id: string
  at: ISODateTime
  /** Event type recorded in case_audit_log (NOVELTY, STATUS_CHANGED, CASE_CLOSED…); absent in history saved before it existed. */
  type?: string
  actor: string
  title: string
  changes?: CaseHistoryChange[]
  /** Free-text management note (novedad) saved with this event. */
  note?: string
}

/**
 * Read-only data of the case's row in Base SN1 (Helpeople). The platform never edits it, and it is not mixed with the N2 data:
 * orderStatus is ESTADO (≠ ESTADO CASO), startedAt is FECHA INICIO ORS (≠ the real reception by N2) and closedAt is the closing of the
 * service order (≠ the closing by N2). filedBy is USUARIO RADICA, the source of the case owner; the assigned analyst is operations.owner.
 */
export type Sn1Info = {
  orderStatus?: string
  startedAt?: CaseDateValue
  closedAt?: CaseDateValue
  slaCompliance?: string
  filedBy?: string
  responsibleName?: string
}

export type SupportCase = {
  /** Stable internal identifier used in application routes. */
  id: CaseId
  /** External Excel identifiers, distinct from the internal ID. */
  identifiers?: ExternalCaseIdentifiers
  /** Excel APLICACIÓN and ASUNTO DEL CASO. */
  application?: string
  /** Catalog id of the application; root causes are offered per application. */
  applicationId?: string
  subject?: string
  /** Deadline status (rule 10), computed by the database in Supabase mode. */
  dueStatus?: 'vencido' | 'hoy' | 'dos_dias' | 'al_dia' | 'sin_fecha'
  /** Cumplimiento SLA de Helpeople (Base SN1, columna «Cumplimiento SLA»). Reemplaza al plazo por vencimiento. */
  slaStatus?: SlaStatus
  /** Ruta del correo original (.msg) en el almacenamiento privado «correos»; lo sube el conector de Outlook. */
  emailMsgPath?: string
  /** Normalized list status retained for compatibility with the current UI. */
  status: CaseStatus
  /** Optional source email data; these fields may be absent from an assignment. */
  originalRequest?: OriginalRequestDetails
  operations?: CaseOperations
  dates?: CaseDates
  results?: CaseResults
  rootCause?: CaseRootCause
  origin?: CaseOrigin
  /** Demo: kept in this browser's localStorage; not a centralized, multi-user audit log. */
  history?: CaseHistoryEvent[]
  /** Base SN1 data of this case (read-only); undefined when the case has no row there or the user cannot see it. */
  sn1?: Sn1Info
}
