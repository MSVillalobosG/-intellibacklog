import { useState, type ReactNode } from 'react'
import { Alert, Box, Button, CircularProgress, IconButton, Switch, TextField, Tooltip } from '@mui/material'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'

export function Section({ loading, error, onRetry, actionError, children }: { loading: boolean; error?: string; onRetry: () => void; actionError: string | null; children: ReactNode }) {
  return (
    <Box className="space-y-3">
      {actionError && <Alert severity="error" role="alert">{actionError}</Alert>}
      {loading ? <Box className="flex items-center gap-3 py-6 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Reintentar</Button>}>{error}</Alert> : children}
    </Box>
  )
}

export function ActiveSwitch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: (value: boolean) => void }) {
  return <Switch checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} slotProps={{ input: { 'aria-label': `${checked ? 'Desactivar' : 'Activar'} ${label}` } }} />
}

/** A name that can be renamed in place. `lockedReason` marks names the system rules depend on: they show a lock instead of the pencil. */
export function EditableName({ value, lockedReason, disabled, onSave }: { value: string; lockedReason?: string; disabled?: boolean; onSave: (name: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  if (editing) {
    const save = async () => { if (await onSave(draft)) setEditing(false) }
    return (
      <Box className="flex items-center gap-1">
        <TextField size="small" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} slotProps={{ htmlInput: { 'aria-label': `Nuevo nombre de ${value}` } }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save() } if (e.key === 'Escape') setEditing(false) }} />
        <Button size="small" variant="contained" disabled={disabled || !draft.trim() || draft.trim() === value} onClick={save}>Guardar</Button>
        <Button size="small" onClick={() => setEditing(false)}>Cancelar</Button>
      </Box>
    )
  }
  return (
    <Box className="flex items-center gap-1">
      <span className="font-medium">{value}</span>
      {lockedReason
        ? <Tooltip title={lockedReason}><span className="inline-flex text-slate-400" role="img" aria-label={`${value}: ${lockedReason}`}><LockOutlinedIcon fontSize="small" /></span></Tooltip>
        : <Tooltip title="Renombrar"><span><IconButton size="small" disabled={disabled} aria-label={`Renombrar ${value}`} onClick={() => { setDraft(value); setEditing(true) }}><EditOutlinedIcon fontSize="small" /></IconButton></span></Tooltip>}
    </Box>
  )
}

/** Order number saved when the field loses focus and the value changed. */
export function OrderInput({ value, label, disabled, onSave }: { value: number; label: string; disabled?: boolean; onSave: (order: number) => Promise<boolean> }) {
  const [draft, setDraft] = useState(String(value))
  return (
    <TextField size="small" type="number" value={draft} disabled={disabled} sx={{ width: 84 }} onChange={(e) => setDraft(e.target.value)}
      onBlur={async () => { const n = Number(draft); if (!Number.isInteger(n) || n < 0) { setDraft(String(value)); return } if (n !== value && !(await onSave(n))) setDraft(String(value)) }}
      slotProps={{ htmlInput: { 'aria-label': `Orden de ${label}`, min: 0 } }} />
  )
}
