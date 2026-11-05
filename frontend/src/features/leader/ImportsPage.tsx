import { useCallback, useState } from 'react'
import { Alert, Box, Button, CircularProgress, LinearProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { dedupeFirst, isEmptyRow, mapHelpeopleRow, mapRootCauseRow, readTable } from './importReaders'
import { finishImport, listImports, sendImportBatch, startImport, type BatchResult, type ImportKind } from './leaderService'
import { formatDateTime } from '../cases/data/caseDisplay'
import { useAsyncData } from '../../lib/useAsyncData'

const BATCH = 500
const MAX_MB = 80

type Totals = { read: number; created: number; updated: number; rejected: number; skipped: number; duplicates: number; errors: BatchResult['errors'] }

const labels: Record<string, string> = { helpeople: 'Reporte de Helpeople', catalogo_causa_raiz: 'Catálogo de causa raíz', historico: 'Histórico' }
const statusLabel = { en_proceso: 'En proceso', terminada: 'Terminada', fallida: 'Fallida' }

/** Reads, maps and sends the file in batches, with progress; the database validates and counts every row. */
async function runImport(kind: ImportKind, file: File, onProgress: (done: number, total: number) => void): Promise<Totals> {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`El archivo pesa más de ${MAX_MB} MB. Exporta solo la hoja necesaria o guárdala como CSV.`)
  const table = await readTable(file, kind === 'helpeople' ? 'Base SN1' : 'Causa Raíz Nueva')
  let rows = (kind === 'helpeople' ? table.map(mapHelpeopleRow) : table.map(mapRootCauseRow)).filter((row) => !isEmptyRow(row))
  let duplicates = 0
  if (kind === 'helpeople') {
    const unique = dedupeFirst(rows)
    rows = unique.rows
    duplicates = unique.duplicates
  }
  if (rows.length === 0) throw new Error('No se encontraron filas. Revisa que el archivo tenga los encabezados esperados en la primera fila.')
  const importId = await startImport(kind, file.name)
  const totals: Totals = { read: 0, created: 0, updated: 0, rejected: 0, skipped: 0, duplicates, errors: [] }
  try {
    for (let from = 0; from < rows.length; from += BATCH) {
      const result = await sendImportBatch(kind, importId, rows.slice(from, from + BATCH))
      totals.read += result.read
      totals.created += result.created
      totals.updated += result.updated ?? 0
      totals.rejected += result.rejected
      totals.skipped += (result.skipped_not_n2 ?? 0) + (result.unregistered ?? 0) + (result.skipped_existing ?? 0)
      totals.errors.push(...result.errors.map((e) => ({ ...e, row: from + e.row })))
      onProgress(Math.min(from + BATCH, rows.length), rows.length)
    }
    await finishImport(importId, 'terminada')
  } catch (cause) {
    await finishImport(importId, 'fallida').catch(() => undefined)
    throw cause
  }
  return totals
}

function ImportCard({ kind, title, description, hint, onDone }: { kind: ImportKind; title: string; description: string; hint: string; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [totals, setTotals] = useState<Totals | null>(null)

  async function start() {
    if (!file) return
    setBusy(true); setError(null); setTotals(null); setProgress([0, 1])
    try {
      setTotals(await runImport(kind, file, (done, total) => setProgress([done, total])))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la importación. Inténtalo de nuevo.')
    } finally {
      setBusy(false); setProgress(null); onDone()
    }
  }

  return (
    <Paper variant="outlined" className="space-y-3 rounded-xl p-4 shadow-card">
      <Typography component="h3" className="text-[17px] font-bold text-brand-dark">{title}</Typography>
      <Typography className="text-sm text-slate-700">{description}</Typography>
      <Typography className="text-xs text-slate-500">{hint}</Typography>
      <Box className="flex flex-wrap items-center gap-3">
        <Button component="label" variant="outlined" disabled={busy}>
          {file ? 'Cambiar archivo' : 'Elegir archivo (.xlsx o .csv)'}
          <input hidden type="file" accept=".xlsx,.csv" aria-label={`Archivo para ${title}`} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setTotals(null); setError(null) }} />
        </Button>
        {file && <Typography className="text-sm text-slate-700">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</Typography>}
        <Button variant="contained" disabled={!file || busy} onClick={start} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}>{busy ? 'Importando…' : 'Importar'}</Button>
      </Box>
      {progress && (
        <Box role="status" aria-live="polite">
          <LinearProgress variant="determinate" value={Math.round((progress[0] / progress[1]) * 100)} />
          <Typography className="mt-1 text-xs text-slate-600">{progress[0]} de {progress[1]} filas procesadas</Typography>
        </Box>
      )}
      {error && <Alert severity="error" role="alert">{error}</Alert>}
      {totals && (
        <Alert severity={totals.rejected > 0 ? 'warning' : 'success'} role="status">
          <Typography className="text-sm font-semibold">Importación terminada</Typography>
          <Typography className="text-sm">
            Filas leídas: {totals.read} · creadas: {totals.created} · actualizadas: {totals.updated} · omitidas: {totals.skipped} · rechazadas: {totals.rejected}
            {totals.duplicates > 0 ? ` · repetidas en el archivo (se usó la primera): ${totals.duplicates}` : ''}
          </Typography>
          {totals.errors.slice(0, 5).map((e, i) => <Typography key={i} className="text-xs">Fila {e.row}{e.request_id ? ` (${e.request_id})` : e.code ? ` (${e.code})` : ''}: {e.reason}</Typography>)}
        </Alert>
      )}
    </Paper>
  )
}

function ImportsPage() {
  const fetchHistory = useCallback(() => listImports(), [])
  const { data: history, loading, error, reload } = useAsyncData(fetchHistory)

  return (
    <Box className="space-y-5">
      <Typography component="p" className="text-sm text-muted">
        Cada importación queda registrada con sus conteos y los errores por fila. Las importaciones se pueden repetir sin duplicar información.
      </Typography>
      <Box className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ImportCard kind="helpeople" title="Reporte de Helpeople" onDone={() => reload(true)}
          description="Actualiza el estado en Helpeople, el vencimiento y el cumplimiento de SLA de los casos existentes. Las solicitudes asignadas a N2 que no existen se crean o quedan «sin registrar», según el parámetro; las demás se omiten."
          hint="Archivo con las columnas de Base SN1 (IDSOLICITUD, ESTADO ORDEN, FECHA INICIO ORS, FECHA VENCIMIENTO SOLICITUD…). Si una solicitud aparece varias veces se usa la primera fila." />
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
                <TableRow sx={{ '& th': { backgroundColor: '#f8fafd', fontWeight: 600, whiteSpace: 'nowrap' } }}>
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
