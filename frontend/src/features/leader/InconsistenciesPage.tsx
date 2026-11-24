import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert, Box, Button, Checkbox, CircularProgress, FormControl, InputLabel, MenuItem, Paper, Select, Table, TableBody, TableCell, TableContainer,
  TableHead, TablePagination, TableRow, TextField, Typography,
} from '@mui/material'
import { Link } from 'react-router-dom'
import ReassignDialog from './ReassignDialog'
import { INCONSISTENCY_REASONS, queryInconsistencies } from './leaderService'
import { SlaBadge } from '../cases/components/CaseBadges'
import { formatDateTime } from '../cases/data/caseDisplay'
import { slaFrom } from '../cases/data/caseRules'
import { AppBadge } from '../cases/components/CaseBadges'
import { useAsyncData } from '../../lib/useAsyncData'

/** Rule 9: cases that need the leader's attention, one row per case and reason. */
function InconsistenciesPage() {
  const [reason, setReason] = useState('')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [selected, setSelected] = useState<string[]>([])
  const [reassignOpen, setReassignOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (searchText === search) return
    const timer = window.setTimeout(() => { setSearch(searchText); setPage(0) }, 350)
    return () => window.clearTimeout(timer)
  }, [searchText, search])

  const query = useMemo(() => ({ reason, search, page, pageSize }), [reason, search, page, pageSize])
  const fetchPage = useCallback(() => queryInconsistencies(query), [query])
  const { data, loading, error, reload } = useAsyncData(fetchPage)
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pageIds = [...new Set(rows.map((row) => row.id as string))]
  const toggle = (ids: string[], checked: boolean) => setSelected((current) => (checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))))

  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        Casos que no cuadran con Helpeople, están incompletos o llevan mucho tiempo detenidos. Los umbrales de días se configuran en los parámetros.
      </Typography>
      <Paper variant="outlined" className="space-y-3 rounded-xl p-4 shadow-card">
        <Box className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
          <TextField size="small" label="Buscar" placeholder="Número, asunto, aplicación o responsable…" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
          <FormControl size="small" fullWidth>
            <InputLabel id="f-reason">Motivo</InputLabel>
            <Select labelId="f-reason" label="Motivo" value={reason} onChange={(e) => { setReason(e.target.value); setPage(0) }}>
              <MenuItem value="">Todos</MenuItem>
              {INCONSISTENCY_REASONS.map((item) => <MenuItem key={item.code} value={item.code}>{item.label}</MenuItem>)}
            </Select>
          </FormControl>
          <Button variant="outlined" disabled={selected.length === 0} onClick={() => setReassignOpen(true)}>
            Reasignar{selected.length > 0 ? ` (${selected.length})` : ''}
          </Button>
        </Box>
        <Typography component="p" className="text-sm text-muted" aria-live="polite">{loading ? '' : `${total} ${total === 1 ? 'inconsistencia' : 'inconsistencias'}`}</Typography>
      </Paper>
      {notice && <Alert severity="success" role="status" onClose={() => setNotice(null)}>{notice}</Alert>}

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Cargando inconsistencias…</Box>
      ) : error ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
      ) : rows.length === 0 ? (
        <Paper variant="outlined" className="rounded-xl px-5 py-12 text-center text-sm text-muted">No hay inconsistencias con estos filtros.</Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
          <Table size="small" aria-label="Casos con inconsistencias" sx={{ minWidth: 980 }}>
            <TableHead>
              <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' } }}>
                <TableCell padding="checkbox">
                  <Checkbox size="small" checked={pageIds.length > 0 && pageIds.every((id) => selected.includes(id))} onChange={(e) => toggle(pageIds, e.target.checked)}
                    slotProps={{ input: { 'aria-label': 'Seleccionar todos los casos de la página' } }} />
                </TableCell>
                <TableCell># Caso</TableCell><TableCell>Motivo</TableCell><TableCell>Aplicación</TableCell><TableCell>Responsable</TableCell>
                <TableCell>Estado de gestión</TableCell><TableCell>Estado en Helpeople</TableCell><TableCell>Última gestión</TableCell><TableCell>Cumplimiento SLA</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.id}-${row.reason_code}`} hover>
                  <TableCell padding="checkbox">
                    <Checkbox size="small" checked={selected.includes(row.id)} onChange={(e) => toggle([row.id], e.target.checked)}
                      slotProps={{ input: { 'aria-label': `Seleccionar caso ${row.request_id}` } }} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap"><Link className="font-semibold text-brand hover:underline" to={`/cases/${row.id}`}>{row.request_id}</Link></TableCell>
                  <TableCell className="max-w-[300px] text-slate-800">{row.reason}</TableCell>
                  <TableCell className="whitespace-nowrap"><AppBadge name={row.application ?? undefined} /></TableCell>
                  <TableCell className="whitespace-nowrap">{row.owner_name ?? 'Sin asignar'}</TableCell>
                  <TableCell className="whitespace-nowrap">{row.management_status ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{row.helpeople_status ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted">{formatDateTime(row.last_managed_at)}</TableCell>
                  <TableCell><SlaBadge status={slaFrom(row.sla_met)} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination component="div" count={total} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50]} labelRowsPerPage="Filas"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} onPageChange={(_, next) => setPage(next)}
            onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }} />
        </TableContainer>
      )}
      {reassignOpen && <ReassignDialog open caseIds={selected} onClose={() => setReassignOpen(false)}
        onDone={(message) => { setNotice(message); setSelected([]); reload(true) }} />}
    </Box>
  )
}

export default InconsistenciesPage
