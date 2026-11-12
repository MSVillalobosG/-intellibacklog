import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import {
  Checkbox, IconButton, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, Tooltip,
} from '@mui/material'
import { useLocation, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { SupportCase } from '../types/SupportCase'
import { DueBadge, PriorityBadge, StatusBadge } from './CaseBadges'
import { elapsedDays, formatDay, managementStatusOf, minutesLabel, yesNo, type SortKey, type SortState } from '../data/caseDisplay'
import type { CaseViewId } from '../data/caseViews'

type Column = { id: string; label: string; sort?: SortKey; cell: (c: SupportCase) => ReactNode; className?: string }

const nowrap = 'whitespace-nowrap'
const text = (value?: string) => value ?? '—'

const caseCol: Column = { id: 'case', label: '# Caso', sort: 'requestId', className: `${nowrap} font-semibold text-brand-dark`, cell: (c) => c.identifiers?.requestId ?? 'Sin ID externo' }
const subjectCol: Column = {
  id: 'subject', label: 'Asunto', sort: 'subject', className: 'max-w-[320px]',
  cell: (c) => <Tooltip title={c.subject ?? ''} enterDelay={400}><span className="block truncate font-medium text-ink">{c.subject ?? 'Sin asunto'}</span></Tooltip>,
}
const appCol: Column = { id: 'app', label: 'Aplicación', sort: 'application', className: nowrap, cell: (c) => text(c.application) }
const userCol: Column = { id: 'user', label: 'Usuario afectado', className: nowrap, cell: (c) => text(c.originalRequest?.affectedUser) }
const mgmtCol = (label = 'Estado de gestión'): Column => ({ id: 'mgmt', label, sort: 'status', cell: (c) => <StatusBadge label={managementStatusOf(c)} /> })
const caseStatusCol: Column = { id: 'caseStatus', label: 'Estado del caso', cell: (c) => <StatusBadge label={c.operations?.caseStatus} /> }
const priorityCol: Column = { id: 'priority', label: 'Prioridad', sort: 'priority', cell: (c) => <PriorityBadge priority={c.operations?.priority} /> }
const ownerCol: Column = { id: 'owner', label: 'Responsable', className: nowrap, cell: (c) => text(c.operations?.owner) }
const lastCol: Column = { id: 'last', label: 'Última gestión', sort: 'lastManagedAt', className: `${nowrap} text-muted`, cell: (c) => formatDay(c.dates?.lastManagedAt) }
const dueCol: Column = { id: 'due', label: 'Plazo', sort: 'due', className: nowrap, cell: (c) => <DueBadge status={c.dueStatus} /> }

/**
 * Columns per inbox. The 26 Excel columns are never shown at once: each inbox shows the ones its follow-up needs
 * (the complete record is in the case sheet). Values come from the repository; what cannot be calculated shows "—".
 */
const columnsByView: Record<CaseViewId, Column[]> = {
  todos: [caseCol, subjectCol, appCol, userCol, mgmtCol(), caseStatusCol, priorityCol, ownerCol, lastCol, dueCol],
  pendientes: [caseCol, subjectCol, appCol, mgmtCol('Pendiente de'), priorityCol, ownerCol, lastCol,
    { id: 'idle', label: 'Sin gestión', className: nowrap, cell: (c) => elapsedDays(c.dates?.lastManagedAt) }, dueCol],
  escalados: [caseCol, subjectCol, appCol, mgmtCol('Destino / estado'),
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
  view, cases, total, page, rowsPerPage, sort, selectedIds, activeId, onSort, onPageChange, onRowsPerPageChange, onToggleSelected, onActivate,
}: AssignedCasesTableProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const pageIds = cases.map((supportCase) => supportCase.id)
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id)).length
  const columns = columnsByView[view]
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
            <TableRow sx={{ '& th': { backgroundColor: '#f8fafd', fontWeight: 600, color: '#172033', whiteSpace: 'nowrap' } }}>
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
                  sx={{ '&.Mui-selected': { backgroundColor: '#eaf1ff' }, '&.Mui-selected:hover': { backgroundColor: '#dfe9ff' } }}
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
