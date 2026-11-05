/** The 26 columns of the Excel "CASOS" sheet (same names and order), followed by the columns the platform adds. */
export type ColumnType = 'text' | 'bool' | 'date' | 'number'
export type ColumnDef = { key: string; label: string; type: ColumnType; excel: boolean }

export const CASE_COLUMNS: ColumnDef[] = [
  { key: 'request_id', label: 'IDSOLICITUD', type: 'text', excel: true },
  { key: 'provider_service_number', label: 'HELPDESK PROVEEDOR', type: 'text', excel: true },
  { key: 'application', label: 'APLICACIÓN', type: 'text', excel: true },
  { key: 'owner_name', label: 'DUEÑO DEL CASO', type: 'text', excel: true },
  { key: 'subject', label: 'ASUNTO DEL CASO', type: 'text', excel: true },
  { key: 'last_managed_at', label: 'FECHA DE ULTIMA GESTIÓN', type: 'date', excel: true },
  { key: 'last_provider_response_at', label: 'FECHA ULTIMA RESPUESTA DEL PROVEEDOR', type: 'date', excel: true },
  { key: 'provider_name', label: 'NOMBRE PROVEEDOR', type: 'text', excel: true },
  { key: 'management_status', label: 'ESTADO ACTUAL GESTIÓN', type: 'text', excel: true },
  { key: 'observations', label: 'OBSERVACIONES (Hallazgos, gestión realizada, el por que esta en ese estado aun)', type: 'text', excel: true },
  { key: 'error_type', label: 'TIPO ERROR', type: 'text', excel: true },
  { key: 'helpeople_status', label: 'ESTADO CASO', type: 'text', excel: true },
  { key: 'helpeople_order_status', label: 'ESTADO', type: 'text', excel: true },
  { key: 'customer_affected', label: 'Afecto al cliente(S/N)', type: 'bool', excel: true },
  { key: 'escalated_to_n3', label: '¿Se escalo a N3?(S/N)', type: 'bool', excel: true },
  { key: 'escalated_to_n3_at', label: 'Fecha en que se escalo a SN3', type: 'date', excel: true },
  { key: 'solution_minutes', label: 'TIEMPO SOLUCION (MINUTOS)', type: 'number', excel: true },
  { key: 'received_by_n2_at', label: 'FECHA RECEPCION SN2 (FORMATO DD/MM/YYYY/ :HH:MM)', type: 'date', excel: true },
  { key: 'first_response_by_n2_at', label: 'FECHA PRIMERA RESPUESTA SN2 (FORMATO DD/MM/YYYY :HH:MM)', type: 'date', excel: true },
  { key: 'closed_at', label: 'FECHA CIERRE', type: 'date', excel: true },
  { key: 'resolved_on_first_delivery', label: 'RESULTO EN PRIMERA ENTREGA', type: 'bool', excel: true },
  { key: 'caused_outage', label: 'CAUSÓ INDISPONIBILIDAD (S/N)', type: 'bool', excel: true },
  { key: 'outage_minutes', label: 'TIEMPO INDISPONIBILIDAD (MINUTOS)', type: 'number', excel: true },
  { key: 'correction_applied', label: 'CORRECCION (S/N)', type: 'bool', excel: true },
  { key: 'root_cause_group', label: 'CAUSA RAIZ GRUPO', type: 'text', excel: true },
  { key: 'root_cause', label: 'CAUSA RAIZ', type: 'text', excel: true },
  // Columns added by the platform (not in the Excel).
  { key: 'priority', label: 'PRIORIDAD', type: 'text', excel: false },
  { key: 'affected_user', label: 'USUARIO AFECTADO', type: 'text', excel: false },
  { key: 'due_eff', label: 'FECHA DE VENCIMIENTO', type: 'date', excel: false },
  { key: 'origin', label: 'ORIGEN', type: 'text', excel: false },
]

export const COLUMN_KEYS = new Set(CASE_COLUMNS.map((column) => column.key))
