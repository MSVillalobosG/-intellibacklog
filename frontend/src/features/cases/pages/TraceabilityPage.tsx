import { useCallback, useMemo, useState } from 'react'
import {
  Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Paper, Select, Table, TableBody, TableCell, TableContainer, TableHead,
  TablePagination, TableRow, TextField, Typography,
} from '@mui/material'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import { formatDateTime } from '../data/caseDisplay'
import { ACTIVITY_TYPES, type ActivityQuery } from '../data/repositoryTypes'
import { useAsyncData } from '../../../lib/useAsyncData'

/** Audit trail of the cases the user can see (RLS limits the rows), filtered by date and event type on the server. */
function TraceabilityPage() {
  const { can, mode } = useAuth()
  const scope = can('audit.read.team') ? 'team' : 'mine'
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [type, setType] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const query = useMemo<ActivityQuery>(() => ({ scope, from, to, type, page, pageSize }), [scope, from, to, type, page, pageSize])
  const fetchActivity = useCallback(() => casesRepository.queryActivity(query), [query])
  const { data, loading, error, reload } = useAsyncData(fetchActivity)
  const items = data?.rows ?? []
  const total = data?.total ?? 0
  const invalidRange = Boolean(from && to && from > to)
  const hasFilters = Boolean(from || to || type)

  function change(apply: () => void) {
    apply()
    setPage(0)
  }

  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        {mode === 'supabase'
          ? 'Historial persistente en la base de datos. Los eventos son de solo lectura.'
          : 'Modo demostración: el historial se guarda solo en este navegador.'}
      </Typography>

      <Paper variant="outlined" className="rounded-xl p-4 shadow-card">
        <Box className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto] lg:items-center">
          <TextField size="small" type="date" label="Desde" value={from} onChange={(e) => change(() => setFrom(e.target.value))} slotProps={{ inputLabel: { shrink: true } }} error={invalidRange} />
          <TextField size="small" type="date" label="Hasta" value={to} onChange={(e) => change(() => setTo(e.target.value))} slotProps={{ inputLabel: { shrink: true } }} error={invalidRange} helperText={invalidRange ? 'La fecha final debe ser posterior a la inicial.' : undefined} />
          <FormControl size="small" fullWidth>
            <InputLabel id="f-type">Tipo de evento</InputLabel>
            <Select labelId="f-type" label="Tipo de evento" value={type} onChange={(e) => change(() => setType(e.target.value))}>
              <MenuItem value="">Todos</MenuItem>
              {ACTIVITY_TYPES.map((group) => <MenuItem key={group.value} value={group.value}>{group.label}</MenuItem>)}
            </Select>
          </FormControl>
          <Button color="inherit" disabled={!hasFilters} onClick={() => change(() => { setFrom(''); setTo(''); setType('') })}>Limpiar filtros</Button>
        </Box>
        <Typography component="p" className="mt-2 text-sm text-muted" aria-live="polite">{loading ? '' : `${total} ${total === 1 ? 'evento encontrado' : 'eventos encontrados'}`}</Typography>
      </Paper>

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Cargando trazabilidad…</Box>
      ) : error ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
      ) : items.length === 0 ? (
        <Paper variant="outlined" className="rounded-xl px-5 py-12 text-center text-sm text-muted">
          {hasFilters ? 'No hay eventos con esos filtros.' : 'Aún no hay eventos registrados.'}
        </Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
          <Table size="small" aria-label="Eventos de trazabilidad" sx={{ minWidth: 700 }}>
            <TableHead>
              <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700 } }}>
                <TableCell>Fecha</TableCell><TableCell>Caso</TableCell><TableCell>Evento</TableCell><TableCell>Detalle</TableCell><TableCell>Responsable</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell className="whitespace-nowrap text-muted">{formatDateTime(item.at)}</TableCell>
                  <TableCell className="whitespace-nowrap"><Link className="font-semibold text-brand hover:underline" to={`/cases/${item.caseId}`}>{item.requestId}</Link></TableCell>
                  <TableCell>{item.title}</TableCell>
                  <TableCell className="max-w-[360px] break-words text-slate-700">{item.detail ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{item.actor}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination
            component="div" count={total} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50]} labelRowsPerPage="Filas"
            labelDisplayedRows={({ from: start, to: end, count }) => `${start}–${end} de ${count}`}
            onPageChange={(_, next) => setPage(next)} onRowsPerPageChange={(event) => { setPageSize(Number(event.target.value)); setPage(0) }}
          />
        </TableContainer>
      )}
    </Box>
  )
}

export default TraceabilityPage
