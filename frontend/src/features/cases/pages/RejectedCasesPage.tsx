import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography } from '@mui/material'
import { useAuth } from '../../auth/authContext'
import { useAsyncData } from '../../../lib/useAsyncData'
import { formatDateTime } from '../data/caseDisplay'
import { listRejectedCases, restoreRejectedCase } from '../data/rejectedCases'
import { AppBadge } from '../components/CaseBadges'

/** Casos que el analista rechazó porque no eran suyos. No aparecen en ninguna otra pantalla, exportación ni métrica. */
function RejectedCasesPage() {
  const { mode } = useAuth()
  const fetchRows = useCallback(() => (mode === 'supabase' ? listRejectedCases() : Promise.resolve([])), [mode])
  const { data, loading, error, reload } = useAsyncData(fetchRows)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function restore(id: string, requestId: string | null) {
    setBusy(id); setMessage(null)
    try { await restoreRejectedCase(id); setMessage({ ok: true, text: `El caso ${requestId ?? ''} volvió a tus bandejas.` }); reload(true) }
    catch (cause) { setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'No se pudo restaurar el caso.' }) }
    finally { setBusy(null) }
  }

  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        Casos que rechazaste porque no eran tuyos. No cuentan en tus bandejas, indicadores, exportaciones ni en la información del equipo. Si rechazaste uno por error, restáuralo.
      </Typography>
      {mode !== 'supabase' && <Alert severity="info">Disponible con la base de datos conectada.</Alert>}
      {message && <Alert severity={message.ok ? 'success' : 'error'} onClose={() => setMessage(null)}>{message.text}</Alert>}
      {loading ? <Box className="flex items-center gap-3 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
        : (data ?? []).length === 0 ? <Paper variant="outlined" className="rounded-xl px-5 py-10 text-center text-sm text-muted">No tienes casos rechazados.</Paper>
        : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small" aria-label="Casos rechazados" sx={{ minWidth: 900 }}>
              <TableHead>
                <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700 } }}>
                  <TableCell>IDSOLICITUD</TableCell><TableCell>ASUNTO DEL CASO</TableCell><TableCell>APLICACIÓN</TableCell>
                  <TableCell>Rechazado</TableCell><TableCell>Motivo</TableCell><TableCell align="right" />
                </TableRow>
              </TableHead>
              <TableBody>
                {(data ?? []).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap font-bold"><Link className="text-brand-dark hover:underline" to={`/cases/${row.id}`}>{row.request_id ?? '—'}</Link></TableCell>
                    <TableCell className="max-w-[360px]"><Tooltip title={row.subject ?? ''} enterDelay={400}><span className="block truncate">{row.subject ?? '—'}</span></Tooltip></TableCell>
                    <TableCell className="whitespace-nowrap"><AppBadge name={row.application ?? undefined} /></TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.rejected_at)}</TableCell>
                    <TableCell className="max-w-[320px]">{row.reject_reason ?? '—'}</TableCell>
                    <TableCell align="right">
                      <Button size="small" variant="outlined" disabled={busy === row.id} onClick={() => restore(row.id, row.request_id)}>
                        {busy === row.id ? 'Restaurando…' : 'Restaurar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
    </Box>
  )
}

export default RejectedCasesPage
