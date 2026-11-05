import { useState } from 'react'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { Alert, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, Typography } from '@mui/material'
import { describeFilters, runExport, type ExportSource } from './exportService'
import { useAuth } from '../auth/authContext'

/** Exports to Excel what is on screen (same filters). The file is built in the browser from the user's own data (RLS applies). */
function ExportButton({ source, label = 'Exportar a Excel' }: { source: ExportSource; label?: string }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState(true)
  const [history, setHistory] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ message: string; done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const filters = describeFilters(source)

  async function start() {
    setBusy(true); setError(null); setDone(null)
    try {
      setDone(await runExport(source, { summary, history }, user?.fullName ?? 'Usuario', (message, current, total) => setProgress({ message, done: current, total })))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo generar el archivo. Inténtalo de nuevo.')
    } finally {
      setBusy(false); setProgress(null)
    }
  }

  function close() {
    setOpen(false); setError(null); setDone(null)
  }

  return (
    <>
      <Button startIcon={<FileDownloadOutlinedIcon />} onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onClose={busy ? undefined : close} fullWidth maxWidth="xs" aria-label="Exportar a Excel">
        <DialogTitle>Exportar a Excel</DialogTitle>
        <DialogContent className="space-y-2">
          <Typography className="text-sm text-slate-700">
            Se exportan <strong>todos los casos</strong> con los filtros actuales (no solo la página visible), con las columnas y el orden del Excel original y las nuevas al final.
          </Typography>
          <Typography className="text-xs text-slate-500">Filtros: {filters.length ? filters.join(' · ') : 'ninguno'}</Typography>
          <FormControlLabel control={<Checkbox checked={summary} onChange={(e) => setSummary(e.target.checked)} disabled={busy} />} label="Incluir hoja «Resumen» con los indicadores" />
          <FormControlLabel control={<Checkbox checked={history} onChange={(e) => setHistory(e.target.checked)} disabled={busy} />} label="Incluir hoja «Historial» con los eventos de cada caso" />
          {progress && (
            <div role="status" aria-live="polite">
              <LinearProgress variant="determinate" value={Math.round((progress.done / Math.max(progress.total, 1)) * 100)} />
              <Typography className="mt-1 text-xs text-slate-600">{progress.message}: {progress.done} de {progress.total}</Typography>
            </div>
          )}
          {error && <Alert severity="error" role="alert">{error}</Alert>}
          {done !== null && <Alert severity="success" role="status">Archivo generado con {done} {done === 1 ? 'caso' : 'casos'}. Revisa tu carpeta de descargas.</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={busy}>{done !== null ? 'Cerrar' : 'Cancelar'}</Button>
          <Button variant="contained" onClick={start} disabled={busy} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}>{busy ? 'Generando…' : 'Exportar'}</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

export default ExportButton
