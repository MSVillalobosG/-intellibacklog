import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import {
  Checkbox, IconButton, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, Tooltip,
} from '@mui/material'
import { useLocation, useNavigate } from 'react-router-dom'
import type { SupportCase } from '../types/SupportCase'
import { PriorityBadge, StatusBadge } from './CaseBadges'
import { formatDay, managementStatusOf, type SortKey, type SortState } from '../data/caseDisplay'

type AssignedCasesTableProps = {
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
  cases, total, page, rowsPerPage, sort, selectedIds, activeId, onSort, onPageChange, onRowsPerPageChange, onToggleSelected, onActivate,
}: AssignedCasesTableProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const pageIds = cases.map((supportCase) => supportCase.id)
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id)).length
  const showDueDate = cases.some((supportCase) => supportCase.dates?.dueDate)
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
              <TableCell>{sortable('requestId', '# Caso')}</TableCell>
              <TableCell>{sortable('subject', 'Asunto')}</TableCell>
              <TableCell>{sortable('application', 'Aplicación')}</TableCell>
              <TableCell>Usuario afectado</TableCell>
              <TableCell>{sortable('status', 'Estado de gestión')}</TableCell>
              <TableCell>Estado del caso</TableCell>
              <TableCell>{sortable('priority', 'Prioridad')}</TableCell>
              <TableCell>Responsable</TableCell>
              <TableCell>{sortable('lastManagedAt', 'Última gestión')}</TableCell>
              {showDueDate && <TableCell>Vencimiento</TableCell>}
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
                  aria-label={`Ver contexto del caso ${requestId}`}
                  className="cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                  sx={{ '&.Mui-selected': { backgroundColor: '#eaf1ff' }, '&.Mui-selected:hover': { backgroundColor: '#dfe9ff' } }}
                  onClick={() => onActivate(supportCase.id)}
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
                  <TableCell className="whitespace-nowrap font-semibold text-brand-dark">{supportCase.identifiers?.requestId ?? 'Sin ID externo'}</TableCell>
                  <TableCell className="max-w-[320px]">
                    <Tooltip title={supportCase.subject ?? ''} enterDelay={400}>
                      <span className="block truncate font-medium text-ink">{supportCase.subject ?? 'Sin asunto'}</span>
                    </Tooltip>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{supportCase.application ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{supportCase.originalRequest?.affectedUser ?? '—'}</TableCell>
                  <TableCell><StatusBadge label={managementStatusOf(supportCase)} /></TableCell>
                  <TableCell><StatusBadge label={supportCase.operations?.caseStatus} /></TableCell>
                  <TableCell><PriorityBadge priority={supportCase.operations?.priority} /></TableCell>
                  <TableCell className="whitespace-nowrap">{supportCase.operations?.owner ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted">{formatDay(supportCase.dates?.lastManagedAt)}</TableCell>
                  {showDueDate && <TableCell className="whitespace-nowrap text-muted">{formatDay(supportCase.dates?.dueDate)}</TableCell>}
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
