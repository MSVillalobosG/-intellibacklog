import { useCallback, useEffect, useMemo, useState } from 'react'
import ViewColumnOutlinedIcon from '@mui/icons-material/ViewColumnOutlined'
import {
  Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, Paper, Popover, Select, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead,
  TablePagination, TableRow, TableSortLabel, TextField, Typography,
} from '@mui/material'
import { useNavigate } from 'react-router-dom'
import ExportButton from '../export/ExportButton'
import { CASE_COLUMNS, type ColumnDef } from './columns'
import { queryFull, type ColumnFilter, type FullQuery } from './leaderService'
import { formatDateTime } from '../cases/data/caseDisplay'
import { AppBadge } from '../cases/components/CaseBadges'
import { useAsyncData } from '../../lib/useAsyncData'

const STORAGE_KEY = 'intellibacklog.fullview.columns.v1'
const defaultHidden = new Set(['observations', 'affected_user', 'origin'])

function loadHidden(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? new Set(JSON.parse(raw) as string[]) : defaultHidden
  } catch {
    return defaultHidden
  }
}

function cell(column: ColumnDef, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (column.type === 'bool') return value ? 'Sí' : 'No'
  if (column.type === 'date') return formatDateTime(String(value))
  return String(value)
}

function FilterCell({ column, filter, onChange }: { column: ColumnDef; filter: ColumnFilter; onChange: (filter: ColumnFilter) => void }) {
  if (column.type === 'bool') {
    return (
      <Select size="small" displayEmpty fullWidth value={filter.bool ?? ''} onChange={(e) => onChange({ bool: (e.target.value || undefined) as ColumnFilter['bool'] })} inputProps={{ 'aria-label': `Filtrar ${column.label}` }} sx={{ fontSize: 12, minWidth: 90 }}>
        <MenuItem value="">Todos</MenuItem><MenuItem value="true">Sí</MenuItem><MenuItem value="false">No</MenuItem>
      </Select>
    )
  }
  if (column.type === 'date') {
    return (
      <Box className="flex min-w-[170px] flex-col gap-1">
        <TextField size="small" type="date" value={filter.from ?? ''} onChange={(e) => onChange({ ...filter, from: e.target.value || undefined })} slotProps={{ htmlInput: { 'aria-label': `${column.label}: desde` } }} />
        <TextField size="small" type="date" value={filter.to ?? ''} onChange={(e) => onChange({ ...filter, to: e.target.value || undefined })} slotProps={{ htmlInput: { 'aria-label': `${column.label}: hasta` } }} />
      </Box>
    )
  }
  if (column.type === 'number') return null
  return <TextField size="small" placeholder="Filtrar" value={filter.text ?? ''} onChange={(e) => onChange({ text: e.target.value || undefined })} slotProps={{ htmlInput: { 'aria-label': `Filtrar ${column.label}` } }} sx={{ minWidth: 120 }} />
}

/** Excel-like table with the 26 original columns (same names and order) plus the new ones; everything is filtered on the server. */
function FullViewPage() {
  const navigate = useNavigate()
  const [hidden, setHidden] = useState<Set<string>>(loadHidden)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Record<string, ColumnFilter>>({})
  const [sort, setSort] = useState({ key: 'received_by_n2_at', direction: 'desc' as 'asc' | 'desc' })
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)

  useEffect(() => {
    if (searchText === search) return
    const timer = window.setTimeout(() => { setSearch(searchText); setPage(0) }, 350)
    return () => window.clearTimeout(timer)
  }, [searchText, search])

  const query = useMemo<FullQuery>(() => ({ search, filters, sort, page, pageSize }), [search, filters, sort, page, pageSize])
  const fetchPage = useCallback(() => queryFull(query), [query])
  const { data, loading, error, reload } = useAsyncData(fetchPage)
  const columns = CASE_COLUMNS.filter((column) => !hidden.has(column.key))
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const hasFilters = Boolean(search) || Object.values(filters).some((f) => f.text || f.bool || f.from || f.to)

  function toggleColumn(key: string) {
    setHidden((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...next])) } catch { /* preference only */ }
      return next
    })
  }

  function setFilter(key: string, filter: ColumnFilter) {
    setFilters((current) => ({ ...current, [key]: filter }))
    setPage(0)
  }

  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        Las 26 columnas del Excel original, con los mismos nombres y orden, más las nuevas. Filtra por columna, ordena y oculta las que no necesites.
      </Typography>
      <Paper variant="outlined" className="rounded-xl p-4 shadow-card">
        <Box className="flex flex-wrap items-center gap-3">
          <TextField size="small" label="Búsqueda global" placeholder="Número, asunto, aplicación, responsable u observación…" value={searchText} onChange={(e) => setSearchText(e.target.value)} className="min-w-[260px] flex-1" />
          <ExportButton source={{ kind: 'full', query }} />
          <Button startIcon={<ViewColumnOutlinedIcon />} onClick={(e) => setAnchor(e.currentTarget)}>Columnas ({columns.length}/{CASE_COLUMNS.length})</Button>
          <Button color="inherit" disabled={!hasFilters} onClick={() => { setFilters({}); setSearchText(''); setSearch(''); setPage(0) }}>Limpiar filtros</Button>
        </Box>
        <Typography component="p" className="mt-2 text-sm text-muted" aria-live="polite">{loading ? '' : `${total} ${total === 1 ? 'caso' : 'casos'}`}</Typography>
      </Paper>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)}>
        <Box className="max-h-[60vh] overflow-y-auto p-3" role="group" aria-label="Columnas visibles">
          {CASE_COLUMNS.map((column) => (
            <FormControlLabel key={column.key} className="block" control={<Checkbox size="small" checked={!hidden.has(column.key)} onChange={() => toggleColumn(column.key)} />} label={<span className="text-xs">{column.label.slice(0, 48)}</span>} />
          ))}
        </Box>
      </Popover>

      {error ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
      ) : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
          <Table size="small" aria-label="Vista completa de casos" stickyHeader sx={{ minWidth: columns.length * 150 }}>
            <TableHead>
              <TableRow>
                {columns.map((column) => (
                  <TableCell key={column.key} sx={{ backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap', maxWidth: 220 }} title={column.label}>
                    <TableSortLabel active={sort.key === column.key} direction={sort.key === column.key ? sort.direction : 'asc'}
                      onClick={() => { setSort((s) => ({ key: column.key, direction: s.key === column.key && s.direction === 'asc' ? 'desc' : 'asc' })); setPage(0) }}>
                      <span className="block max-w-[190px] truncate">{column.label}</span>
                    </TableSortLabel>
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                {columns.map((column) => (
                  <TableCell key={column.key} sx={{ backgroundColor: '#fff', top: 37, py: 0.5 }}>
                    <FilterCell column={column} filter={filters[column.key] ?? {}} onChange={(f) => setFilter(column.key, f)} />
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={columns.length}><Box className="flex items-center gap-3 py-6 text-muted" role="status"><CircularProgress size={20} />Cargando casos…</Box></TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={columns.length} className="py-10 text-center text-sm text-muted">No hay casos con estos filtros.</TableCell></TableRow>
              ) : rows.map((row) => (
                <TableRow key={row.id} hover tabIndex={0} className="cursor-pointer" onClick={() => navigate(`/cases/${row.id}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/cases/${row.id}`) }}>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={column.key === 'observations' || column.key === 'subject' ? 'max-w-[280px] truncate' : `whitespace-nowrap${column.key === 'request_id' ? ' font-bold text-brand-dark' : ''}`} title={column.key === 'observations' || column.key === 'subject' ? String(row[column.key] ?? '') : undefined}>
                      {column.key === 'application' && row[column.key] ? <AppBadge name={String(row[column.key])} /> : cell(column, row[column.key])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination component="div" count={total} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50, 100]} labelRowsPerPage="Filas"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} onPageChange={(_, next) => setPage(next)}
            onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }} />
        </TableContainer>
      )}
    </Box>
  )
}

export default FullViewPage
