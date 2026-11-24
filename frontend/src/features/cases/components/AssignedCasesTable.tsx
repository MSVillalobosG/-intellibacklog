import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import {
  Checkbox, IconButton, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, Tooltip,
} from '@mui/material'
import { useLocation, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { SupportCase } from '../types/SupportCase'
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined'
import { AppBadge, PriorityBadge, SlaBadge, StatusBadge } from './CaseBadges'
import { elapsedDays, formatDateTime, formatDay, managementStatusOf, minutesLabel, yesNo, type SortKey, type SortState } from '../data/caseDisplay'
import type { CaseViewId } from '../data/caseViews'

type Column = { id: string; label: string; sort?: SortKey; cell: (c: SupportCase) => ReactNode; className?: string }

const nowrap = 'whitespace-nowrap'
const text = (value?: string) => value ?? '—'

const caseCol: Column = { id: 'case', label: '# Caso', sort: 'requestId', className: `${nowrap} font-bold text-brand-dark`, cell: (c) => c.identifiers?.requestId ?? 'Sin ID externo' }
const subjectCol: Column = {
  id: 'subject', label: 'Asunto', sort: 'subject', className: 'max-w-[320px]',
  cell: (c) => <Tooltip title={c.subject ?? ''} enterDelay={400}><span className="block truncate font-medium text-ink">{c.subject ?? 'Sin asunto'}</span></Tooltip>,
}
const appCol: Column = { id: 'app', label: 'Aplicación', sort: 'application', className: nowrap, cell: (c) => <AppBadge name={c.application} /> }
const userCol: Column = { id: 'user', label: 'Usuario afectado', className: nowrap, cell: (c) => text(c.originalRequest?.affectedUser) }
const mgmtCol = (label = 'Estado de gestión'): Column => ({ id: 'mgmt', label, sort: 'status', cell: (c) => <StatusBadge label={managementStatusOf(c)} /> })
const caseStatusCol: Column = { id: 'caseStatus', label: 'Estado del caso', cell: (c) => <StatusBadge label={c.operations?.caseStatus} /> }
const sn1Col: Column = { id: 'sn1', label: 'Estado SN1', cell: (c) => <StatusBadge label={c.sn1?.orderStatus} /> }
const priorityCol: Column = { id: 'priority', label: 'Prioridad', sort: 'priority', cell: (c) => <PriorityBadge priority={c.operations?.priority} /> }
const ownerCol: Column = { id: 'owner', label: 'Responsable', className: 'max-w-[220px]', cell: (c) => c.operations?.owner
  ? <span className="flex min-w-0 items-center gap-1.5"><PersonOutlineIcon sx={{ fontSize: 17 }} className="shrink-0 text-brand" /><span className="truncate" title={c.operations.owner}>{c.operations.owner}</span></span>
  : '—' }
const lastCol: Column = { id: 'last', label: 'Última gestión', sort: 'lastManagedAt', className: `${nowrap} text-muted`, cell: (c) => formatDay(c.dates?.lastManagedAt) }
const dueCol: Column = { id: 'due', label: 'Cumplimiento SLA', sort: 'due', className: nowrap, cell: (c) => <SlaBadge status={c.slaStatus} /> }

const wide = 'max-w-[320px]'
const dt = (value?: string) => (value ? formatDateTime(value) : '—')
const num = (value?: number) => value == null ? '—' : String(value)
/** Truncated text with the full value on hover (OBSERVACIONES, ASUNTO). */
const clip = (value: string | undefined, className = wide): ReactNode => <Tooltip title={value ?? ''} enterDelay={400}><span className={`block truncate ${className}`}>{value ?? '—'}</span></Tooltip>

/**
 * The 26 columns of the Excel sheet CASOS (same names and order: it is the sheet the engineer exports and presents), followed by the
 * platform's own columns (deadline, priority, affected user), like the full view.
 */
const excelColumns: Column[] = [
  { ...caseCol, label: 'IDSOLICITUD' },
  { id: 'helpdesk', label: 'HELPDESK PROVEEDOR', className: nowrap, cell: (c) => text(c.identifiers?.providerServiceNumber) },
  { ...appCol, label: 'APLICACIÓN' },
  { ...ownerCol, label: 'DUEÑO DEL CASO' },
  { ...subjectCol, label: 'ASUNTO DEL CASO' },
  { id: 'xLast', label: 'FECHA DE ULTIMA GESTIÓN', sort: 'lastManagedAt', className: nowrap, cell: (c) => formatDay(c.dates?.lastManagedAt) },
  { id: 'xLastResponse', label: 'FECHA ULTIMA RESPUESTA DEL PROVEEDOR', className: nowrap, cell: (c) => formatDay(c.dates?.lastProviderResponseAt) },
  { id: 'xProvider', label: 'NOMBRE PROVEEDOR', sort: 'provider', className: nowrap, cell: (c) => text(c.operations?.providerName) },
  { ...mgmtCol('ESTADO ACTUAL GESTIÓN') },
  { id: 'xObs', label: 'OBSERVACIONES (Hallazgos, gestión realizada, el por que esta en ese estado aun)', className: 'min-w-[260px]', cell: (c) => clip(c.operations?.observations, 'max-w-[420px]') },
  { id: 'xError', label: 'TIPO ERROR', className: nowrap, cell: (c) => text(c.operations?.errorType) },
  { ...caseStatusCol, label: 'ESTADO CASO' },
  { ...sn1Col, label: 'ESTADO' },
  { id: 'xCustomer', label: 'Afecto al cliente(S/N)', className: nowrap, cell: (c) => yesNo(c.operations?.customerAffected) },
  { id: 'xN3', label: '¿Se escalo a N3?(S/N)', className: nowrap, cell: (c) => (c.operations?.escalatedToN3 === true ? 'Sí' : 'No') },
  { id: 'xN3At', label: 'Fecha en que se escalo a SN3', className: nowrap, cell: (c) => formatDay(c.dates?.escalatedToN3At) },
  { id: 'xSolution', label: 'TIEMPO SOLUCION (MINUTOS)', className: nowrap, cell: (c) => num(c.results?.solutionMinutes) },
  { id: 'xReceived', label: 'FECHA RECEPCION SN2 (FORMATO DD/MM/YYYY/ :HH:MM)', className: nowrap, cell: (c) => dt(c.dates?.receivedByN2At) },
  { id: 'xFirst', label: 'FECHA PRIMERA RESPUESTA SN2 (FORMATO DD/MM/YYYY :HH:MM)', className: nowrap, cell: (c) => dt(c.dates?.firstResponseByN2At) },
  { id: 'xClosed', label: 'FECHA CIERRE', sort: 'closedAt', className: nowrap, cell: (c) => formatDay(c.dates?.closedAt) },
  { id: 'xFirstDelivery', label: 'RESULTO EN PRIMERA ENTREGA', className: nowrap, cell: (c) => yesNo(c.results?.resolvedOnFirstDelivery) },
  { id: 'xOutage', label: 'CAUSÓ INDISPONIBILIDAD (S/N)', className: nowrap, cell: (c) => yesNo(c.results?.causedOutage) },
  { id: 'xOutageMin', label: 'TIEMPO INDISPONIBILIDAD (MINUTOS)', className: nowrap, cell: (c) => num(c.results?.outageMinutes) },
  { id: 'xCorrection', label: 'CORRECCION (S/N)', className: nowrap, cell: (c) => yesNo(c.results?.correctionApplied) },
  { id: 'xGroup', label: 'CAUSA RAIZ GRUPO', className: nowrap, cell: (c) => text(c.rootCause?.group) },
  { id: 'xRoot', label: 'CAUSA RAIZ', className: 'min-w-[200px]', cell: (c) => clip(c.rootCause?.description, 'max-w-[320px]') },
  dueCol, priorityCol, userCol,
]

/** Analyst's own inbox: only what is used to work an open case (the 26 columns are in the team inbox, the full view and the export). */
const analystColumns: Column[] = [
  { ...caseCol, label: 'IDSOLICITUD' },
  { ...subjectCol, label: 'ASUNTO DEL CASO' },
  { ...appCol, label: 'APLICACIÓN' },
  mgmtCol('ESTADO ACTUAL GESTIÓN'),
  { ...caseStatusCol, label: 'ESTADO CASO' },
  { ...sn1Col, label: 'ESTADO (Helpeople)' },
  { id: 'helpdesk', label: 'HELPDESK PROVEEDOR', className: nowrap, cell: (c) => text(c.identifiers?.providerServiceNumber) },
  priorityCol,
  { ...lastCol, label: 'FECHA DE ULTIMA GESTIÓN' },
  dueCol,
]

/**
 * Columns per inbox. The 26 Excel columns are never shown at once: each inbox shows the ones its follow-up needs
 * (the complete record is in the case sheet). Values come from the repository; what cannot be calculated shows "—".
 */
const columnsByView: Record<CaseViewId, Column[]> = {
  todos: excelColumns,
  pendientes: [caseCol, subjectCol, appCol, mgmtCol('Pendiente de'), sn1Col, priorityCol, ownerCol, lastCol,
    { id: 'idle', label: 'Sin gestión', className: nowrap, cell: (c) => elapsedDays(c.dates?.lastManagedAt) }, dueCol],
  escalados: [caseCol, subjectCol, appCol, { ...ownerCol, id: 'escOwner', label: 'Dueño del caso' }, mgmtCol('Destino / estado'), sn1Col,
    { id: 'provider', label: 'Proveedor', sort: 'provider', className: nowrap, cell: (c) => text(c.operations?.providerName) },
    { id: 'ticket', label: 'Ticket proveedor', className: nowrap, cell: (c) => text(c.identifiers?.providerServiceNumber) },
    { id: 'n3', label: 'Escalado a N3', className: nowrap, cell: (c) => c.operations?.escalatedToN3 ? formatDay(c.dates?.escalatedToN3At) : 'No' },
    { id: 'n3Elapsed', label: 'Tiempo desde N3', className: nowrap, cell: (c) => c.operations?.escalatedToN3 ? elapsedDays(c.dates?.escalatedToN3At) : '—' },
    { id: 'lastResponse', label: 'Última respuesta', className: `${nowrap} text-muted`, cell: (c) => formatDay(c.dates?.lastProviderResponseAt) },
    { id: 'sinceResponse', label: 'Tiempo desde respuesta', className: nowrap, cell: (c) => elapsedDays(c.dates?.lastProviderResponseAt) }, dueCol],
  cerrados: [caseCol, subjectCol, appCol,
    { id: 'closedAt', label: 'Fecha de cierre', sort: 'closedAt', className: nowrap, cell: (c) => formatDay(c.dates?.closedAt) },
    { id: 'solution', label: 'Tiempo de solución', className: nowrap, cell: (c) => minutesLabel(c.results?.solutionMinutes) },
    { id: 'errorType', label: 'Tipo de error', className: nowrap, cell: (c) => text(c.operations?.errorType) },
    { id: 'rootGroup', label: 'Grupo de causa raíz', className: nowrap, cell: (c) => text(c.rootCause?.group) },
    { id: 'rootCause', label: 'Causa raíz', className: 'max-w-[240px]', cell: (c) => <Tooltip title={c.rootCause?.description ?? ''} enterDelay={400}><span className="block truncate">{text(c.rootCause?.description)}</span></Tooltip> },
    { id: 'firstDelivery', label: '1.ª entrega', className: nowrap, cell: (c) => yesNo(c.results?.resolvedOnFirstDelivery) },
    { id: 'correction', label: 'Corrección', className: nowrap, cell: (c) => yesNo(c.results?.correctionApplied) },
    { id: 'outage', label: 'Indisponibilidad', className: nowrap, cell: (c) => c.results?.causedOutage ? `Sí · ${minutesLabel(c.results?.outageMinutes)}` : yesNo(c.results?.causedOutage) },
    ownerCol],
}

type AssignedCasesTableProps = {
  view: CaseViewId
  /** Team inbox (leader): «todos» shows the 26 Excel columns; the analyst's own inbox shows the short list. */
  teamLayout?: boolean
  cases: SupportCase[]
  total: number
  page: number
  rowsPerPage: number
  sort: SortState
  selectedIds: string[]
  activeId?: string
  onSort: (key: SortKey) => void
  onPageChange: (page: number) => void
  onRowsPerPageChange: (rows: number) => void
  onToggleSelected: (ids: string[], checked: boolean) => void
  onActivate: (id: string) => void
}

function AssignedCasesTable({
  view, teamLayout = false, cases, total, page, rowsPerPage, sort, selectedIds, activeId, onSort, onPageChange, onRowsPerPageChange, onToggleSelected, onActivate,
}: AssignedCasesTableProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const pageIds = cases.map((supportCase) => supportCase.id)
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id)).length
  const columns = view === 'todos' && !teamLayout ? analystColumns : columnsByView[view]
  const open = (id: string) => navigate(`/cases/${id}${location.search}`)

  const sortable = (key: SortKey, label: string) => (
    <TableSortLabel active={sort.key === key} direction={sort.key === key ? sort.direction : 'asc'} onClick={() => onSort(key)}>
      {label}
    </TableSortLabel>
  )

  return (
    <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
      <div className="overflow-x-auto">
        <Table aria-label="Casos asignados al analista" size="small" sx={{ minWidth: 1100 }}>
          <TableHead>
            <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', fontWeight: 700, color: '#ffffff', whiteSpace: 'nowrap' } }}>
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  checked={pageIds.length > 0 && selectedOnPage === pageIds.length}
                  indeterminate={selectedOnPage > 0 && selectedOnPage < pageIds.length}
                  onChange={(event) => onToggleSelected(pageIds, event.target.checked)}
                  slotProps={{ input: { 'aria-label': 'Seleccionar todos los casos de la página' } }}
                />
              </TableCell>
              {columns.map((column) => <TableCell key={column.id}>{column.sort ? sortable(column.sort, column.label) : column.label}</TableCell>)}
              <TableCell align="right" aria-label="Acciones" />
            </TableRow>
          </TableHead>
          <TableBody>
            {cases.map((supportCase) => {
              const checked = selectedIds.includes(supportCase.id)
              const requestId = supportCase.identifiers?.requestId ?? supportCase.id
              return (
                <TableRow
                  key={supportCase.id}
                  hover
                  selected={supportCase.id === activeId}
                  tabIndex={0}
                  aria-label={`Ver contexto del caso ${requestId} (doble clic para abrir la gestión)`}
                  className="cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                  onClick={() => onActivate(supportCase.id)}
                  onDoubleClick={() => open(supportCase.id)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onActivate(supportCase.id) }
                  }}
                >
                  <TableCell padding="checkbox" onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      size="small"
                      checked={checked}
                      onChange={(event) => onToggleSelected([supportCase.id], event.target.checked)}
                      slotProps={{ input: { 'aria-label': `Seleccionar caso ${requestId}` } }}
                    />
                  </TableCell>
                  {columns.map((column) => <TableCell key={column.id} className={column.className}>{column.cell(supportCase)}</TableCell>)}
                  <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                    <Tooltip title="Abrir gestión del caso">
                      <IconButton size="small" aria-label={`Abrir gestión del caso ${requestId}`} onClick={() => open(supportCase.id)}>
                        <ArrowForwardIosIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <TablePagination
        component="div"
        count={total}
        page={page}
        rowsPerPage={rowsPerPage}
        rowsPerPageOptions={[10, 20, 50]}
        labelRowsPerPage="Filas"
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
        onPageChange={(_, next) => onPageChange(next)}
        onRowsPerPageChange={(event) => onRowsPerPageChange(Number(event.target.value))}
      />
    </TableContainer>
  )
}

export default AssignedCasesTable
