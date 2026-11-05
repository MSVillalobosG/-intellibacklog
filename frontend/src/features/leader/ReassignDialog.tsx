import { useCallback, useState } from 'react'
import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material'
import { listAnalysts, reassignCases } from './leaderService'
import { useAsyncData } from '../../lib/useAsyncData'

type ReassignDialogProps = { open: boolean; caseIds: string[]; onClose: () => void; onDone: (message: string) => void }

/** Reassigns one or several cases to an active analyst. Only leaders can; the database enforces it. */
function ReassignDialog({ open, caseIds, onClose, onDone }: ReassignDialogProps) {
  const fetchAnalysts = useCallback(() => listAnalysts(), [])
  const { data: analysts, loading, error: loadError } = useAsyncData(fetchAnalysts)
  const [ownerId, setOwnerId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    setError(null)
    onClose()
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const changed = await reassignCases(caseIds, ownerId)
      if (changed === 0) throw new Error('No se reasignó ningún caso: no existen o no puedes gestionarlos.')
      const name = analysts?.find((a) => a.id === ownerId)?.name ?? 'el analista'
      onDone(`${changed} ${changed === 1 ? 'caso reasignado' : 'casos reasignados'} a ${name}.`)
      setOwnerId('')
      close()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo reasignar. Inténtalo de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : close} fullWidth maxWidth="xs" aria-label="Reasignar casos">
      <DialogTitle>Reasignar {caseIds.length === 1 ? 'caso' : `${caseIds.length} casos`}</DialogTitle>
      <DialogContent className="space-y-3">
        {loading ? <CircularProgress size={22} /> : loadError ? <Alert severity="error">{loadError}</Alert> : (
          <TextField select fullWidth label="Nuevo responsable" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} sx={{ mt: 1 }}>
            {(analysts ?? []).map((analyst) => <MenuItem key={analyst.id} value={analyst.id}>{analyst.name}</MenuItem>)}
          </TextField>
        )}
        <Typography className="text-xs text-slate-500">Cada reasignación queda en el historial del caso con quién la hizo y a quién.</Typography>
        {error && <Alert severity="error" role="alert">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={busy}>Cancelar</Button>
        <Button variant="contained" onClick={confirm} disabled={busy || !ownerId} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {busy ? 'Reasignando…' : 'Reasignar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default ReassignDialog
