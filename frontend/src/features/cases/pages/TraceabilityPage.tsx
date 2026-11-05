import { useCallback } from 'react'
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import { useAsyncData } from '../../../lib/useAsyncData'

function formatAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : `${date.toLocaleDateString('es-CO')} ${date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`
}

/** Latest audit events of the cases the user can see (RLS limits the rows to the user's scope). */
function TraceabilityPage() {
  const { can, mode } = useAuth()
  const scope = can('audit.read.team') ? 'team' : 'mine'
  const fetchActivity = useCallback(() => casesRepository.getRecentActivity(scope), [scope])
  const { data, loading, error, reload } = useAsyncData(fetchActivity)
  const items = data ?? []

  if (loading) return <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Cargando trazabilidad…</Box>
  if (error) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>

  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        {mode === 'supabase'
          ? 'Historial persistente en la base de datos. Los eventos son de solo lectura.'
          : 'Modo demostración: el historial se guarda solo en este navegador.'}
      </Typography>
      {items.length === 0 ? (
        <Paper variant="outlined" className="rounded-xl px-5 py-12 text-center text-sm text-muted">Aún no hay eventos registrados.</Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
          <Table size="small" aria-label="Eventos de trazabilidad" sx={{ minWidth: 700 }}>
            <TableHead>
              <TableRow sx={{ '& th': { backgroundColor: '#f8fafd', fontWeight: 600 } }}>
                <TableCell>Fecha</TableCell><TableCell>Caso</TableCell><TableCell>Evento</TableCell><TableCell>Detalle</TableCell><TableCell>Responsable</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell className="whitespace-nowrap text-muted">{formatAt(item.at)}</TableCell>
                  <TableCell className="whitespace-nowrap"><Link className="font-semibold text-brand hover:underline" to={`/cases/${item.caseId}`}>{item.requestId}</Link></TableCell>
                  <TableCell>{item.title}</TableCell>
                  <TableCell className="max-w-[360px] break-words text-slate-700">{item.detail ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{item.actor}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  )
}

export default TraceabilityPage
