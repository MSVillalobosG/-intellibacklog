import { useCallback } from 'react'
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { ImportCard } from './ImportCard'
import { listImports } from './leaderService'
import { formatDateTime } from '../cases/data/caseDisplay'
import { useAsyncData } from '../../lib/useAsyncData'

const labels: Record<string, string> = { helpeople: 'Reporte de Helpeople', catalogo_causa_raiz: 'Catálogo de causa raíz', historico: 'Histórico' }
const statusLabel = { en_proceso: 'En proceso', terminada: 'Terminada', fallida: 'Fallida' }

function ImportsPage() {
  const fetchHistory = useCallback(() => listImports(), [])
  const { data: history, loading, error, reload } = useAsyncData(fetchHistory)

  return (
    <Box className="space-y-5">
      <Typography component="p" className="text-sm text-muted">
        El reporte de Helpeople (Base SN1) se carga en la opción «Cargar Base SN1». Cada importación queda registrada con sus conteos y los errores por fila. Las importaciones se pueden repetir sin duplicar información.
      </Typography>
      <Box className="grid grid-cols-1 gap-4">
        <ImportCard kind="catalogo_causa_raiz" title="Catálogo de causa raíz" onDone={() => reload(true)}
          description="Agrega al catálogo las causas raíz nuevas de la hoja «Causa Raíz Nueva». Lo que ya existe se omite; las filas con una aplicación desconocida se rechazan con su motivo."
          hint="Columnas: Aplicación, Código, Causa Raíz Grupo, Causa Raíz Detalle, Origen, Origen Detalle, Causa Raíz Detalle 2 y Causa Final (usar para el backlog)." />
      </Box>
      <Paper variant="outlined" className="space-y-1 rounded-xl p-4">
        <Typography component="h3" className="text-[15px] font-bold text-brand-dark">Histórico del Excel</Typography>
        <Typography className="text-sm text-slate-700">
          La migración de los casos de la hoja CASOS se hace una sola vez con un script local por lotes (el archivo original pesa unos 96 MB y no conviene subirlo desde el navegador).
          Las instrucciones están en <code>supabase/README.md</code>. Cuando se ejecute, aparecerá aquí como casos con origen «migración».
        </Typography>
      </Paper>

      <Typography component="h3" className="text-[17px] font-bold text-brand-dark">Historial de importaciones</Typography>
      {loading ? <Box className="flex items-center gap-3 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
        : (history ?? []).length === 0 ? <Paper variant="outlined" className="rounded-xl px-5 py-8 text-center text-sm text-muted">Aún no hay importaciones.</Paper>
        : (
          <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
            <Table size="small" aria-label="Historial de importaciones" sx={{ minWidth: 800 }}>
              <TableHead>
                <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' } }}>
                  <TableCell>Fecha</TableCell><TableCell>Tipo</TableCell><TableCell>Archivo</TableCell><TableCell>Estado</TableCell>
                  <TableCell align="right">Leídas</TableCell><TableCell align="right">Creadas</TableCell><TableCell align="right">Actualizadas</TableCell>
                  <TableCell align="right">Omitidas</TableCell><TableCell align="right">Rechazadas</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(history ?? []).map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell className="whitespace-nowrap">{formatDateTime(item.created_at)}</TableCell>
                    <TableCell>{labels[item.type] ?? item.type}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{item.file_name ?? '—'}</TableCell>
                    <TableCell>{statusLabel[item.status]}</TableCell>
                    <TableCell align="right">{item.rows_read}</TableCell><TableCell align="right">{item.rows_created}</TableCell>
                    <TableCell align="right">{item.rows_updated}</TableCell><TableCell align="right">{item.rows_skipped}</TableCell>
                    <TableCell align="right">
                      {item.rows_rejected}
                      {item.details.length > 0 && (
                        <details className="text-left text-xs text-slate-600">
                          <summary className="cursor-pointer">Ver errores</summary>
                          {item.details.slice(0, 20).map((d, i) => <p key={i} className="m-0">Fila {d.row}{d.request_id ? ` (${d.request_id})` : d.code ? ` (${d.code})` : ''}: {d.reason}</p>)}
                        </details>
                      )}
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

export default ImportsPage
