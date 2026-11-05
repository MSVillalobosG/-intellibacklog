import { useEffect, useMemo, useState, type ReactNode } from 'react'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined'
import ReplayIcon from '@mui/icons-material/Replay'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem,
  TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import type { CaseAction, CaseCatalogs, ClosureFields, RootCauseOption } from '../data/repositoryTypes'
import { closureRequirements, type ClosureDraft } from '../data/caseRules'
import type { SupportCase } from '../types/SupportCase'

const NOTE_MAX = 1000
type ActionKey = 'note' | 'status' | 'provider_escalation' | 'provider_response' | 'n3' | 'close' | 'reopen' | 'void'
type Tri = 'yes' | 'no' | ''
const toBool = (value: Tri) => (value === '' ? undefined : value === 'yes')
const toTri = (value?: boolean): Tri => (value === undefined ? '' : value ? 'yes' : 'no')

type CaseActionsBarProps = {
  supportCase: SupportCase
  catalogs?: CaseCatalogs
  /** The user may act on this case (owner of an open case, or a leader). */
  canEdit: boolean
  /** Leaders only (permissions cases.reopen / cases.void); both ask for a reason. */
  canReopen?: boolean
  canVoid?: boolean
  /** Runs the action; rejects with a message that is safe to show. */
  onAction: (action: CaseAction) => Promise<void>
  loadRootCauses: () => Promise<RootCauseOption[]>
}

function CaseActionsBar({ supportCase, catalogs, canEdit, canReopen = false, canVoid = false, onAction, loadRootCauses }: CaseActionsBarProps) {
  const [active, setActive] = useState<ActionKey | null>(null)
  const status = supportCase.operations?.currentManagementStatus ?? ''
  const voided = supportCase.status === 'Anulado'
  const closed = voided || (catalogs?.managementStatuses.some((s) => s.name === status && s.isClosing) ?? status === 'Cerrada')
  const escalatedToProvider = status === 'Escalado Al Proveedor'
  const n3Done = supportCase.operations?.escalatedToN3 === true
  // Dialogs that start from the case data are rebuilt after every saved change.
  const historyKey = supportCase.history?.length ?? 0

  const buttons: { key: ActionKey; label: string; icon: ReactNode; disabledReason?: string }[] = [
    { key: 'note', label: 'Agregar novedad', icon: <ChatBubbleOutlineIcon /> },
    { key: 'status', label: 'Cambiar estado', icon: <SwapHorizIcon />, disabledReason: closed ? 'El caso está cerrado.' : undefined },
    { key: 'provider_escalation', label: 'Escalar al proveedor', icon: <UploadFileOutlinedIcon />, disabledReason: closed ? 'El caso está cerrado.' : escalatedToProvider ? 'Ya está escalado al proveedor.' : undefined },
    { key: 'provider_response', label: 'Respuesta del proveedor', icon: <MarkEmailReadOutlinedIcon />, disabledReason: !escalatedToProvider ? 'Solo aplica cuando el caso está escalado al proveedor.' : undefined },
    { key: 'n3', label: 'Escalar a N3', icon: <TrendingUpIcon />, disabledReason: closed ? 'El caso está cerrado.' : n3Done ? 'Ya fue escalado a N3.' : undefined },
    { key: 'close', label: 'Cerrar caso', icon: <FlagOutlinedIcon />, disabledReason: closed ? 'El caso ya está cerrado.' : undefined },
    ...(canReopen ? [{ key: 'reopen' as const, label: 'Reabrir caso', icon: <ReplayIcon />, disabledReason: voided ? 'El caso está anulado.' : !closed ? 'Solo se reabren casos cerrados.' : undefined }] : []),
    ...(canVoid ? [{ key: 'void' as const, label: 'Anular caso', icon: <BlockOutlinedIcon />, disabledReason: voided ? 'El caso ya está anulado.' : undefined }] : []),
  ]

  return (
    <Box className="rounded-xl border border-line bg-white p-3 shadow-card" role="toolbar" aria-label="Acciones del caso">
      <Box className="flex flex-wrap items-center gap-2">
        {buttons.map((button) => {
          const reason = !canEdit ? 'Solo el analista responsable puede ejecutar acciones sobre el caso.' : button.disabledReason
          return (
            <Tooltip key={button.key} title={reason ?? ''} disableHoverListener={!reason}>
              <span>
                <Button
                  size="small"
                  variant={button.key === 'close' ? 'contained' : 'outlined'}
                  startIcon={button.icon}
                  disabled={Boolean(reason)}
                  onClick={() => setActive(button.key)}
                  sx={{ textTransform: 'none', fontWeight: 600, borderRadius: '8px', height: 36 }}
                >
                  {button.label}
                </Button>
              </span>
            </Tooltip>
          )
        })}
      </Box>

      <NoteDialog open={active === 'note'} onClose={() => setActive(null)} onAction={onAction} />
      <StatusDialog open={active === 'status'} onClose={() => setActive(null)} onAction={onAction} current={status} catalogs={catalogs} />
      <ProviderEscalationDialog key={`prov-${historyKey}`} open={active === 'provider_escalation'} onClose={() => setActive(null)} onAction={onAction} ticket={supportCase.identifiers?.providerServiceNumber} />
      <ConfirmDialog
        open={active === 'provider_response'} onClose={() => setActive(null)} title="Registrar respuesta del proveedor"
        text="Se guardará ahora la fecha y hora de la última respuesta del proveedor. Queda en el historial."
        confirmLabel="Registrar respuesta" action={{ type: 'provider_response' }} onAction={onAction}
      />
      <ConfirmDialog
        open={active === 'n3'} onClose={() => setActive(null)} title="Escalar a N3"
        text="Se marcará el caso como escalado a N3 y se guardará la fecha automáticamente. Esta acción no se puede revertir."
        confirmLabel="Escalar a N3" action={{ type: 'n3' }} onAction={onAction}
      />
      <ReasonDialog key={`reopen-${historyKey}`} open={active === 'reopen'} onClose={() => setActive(null)} title="Reabrir caso" confirmLabel="Reabrir caso"
        text="El caso vuelve a «Diagnostico SN2». El cierre anterior queda guardado en el historial junto con el motivo." make={(reason) => ({ type: 'reopen', reason })} onAction={onAction} />
      <ReasonDialog key={`void-${historyKey}`} open={active === 'void'} onClose={() => setActive(null)} title="Anular caso" confirmLabel="Anular caso"
        text="Un caso anulado no se puede editar ni vuelve a las bandejas. El motivo queda en el historial." make={(reason) => ({ type: 'void', reason })} onAction={onAction} />
      <CloseDialog key={`close-${historyKey}`} open={active === 'close'} onClose={() => setActive(null)} onAction={onAction} supportCase={supportCase} catalogs={catalogs} loadRootCauses={loadRootCauses} />
    </Box>
  )
}

/** Shared frame: title, content, error, and a confirm button that shows progress and keeps the dialog open on failure. */
function ActionDialog({ open, title, onClose, onConfirm, confirmLabel, canConfirm = true, children, maxWidth = 'xs' }: {
  open: boolean; title: string; onClose: () => void; onConfirm: () => Promise<void>; confirmLabel: string; canConfirm?: boolean
  children: ReactNode; maxWidth?: 'xs' | 'sm'
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function closeDialog() {
    setError(null)
    onClose()
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      closeDialog()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la acción. Inténtalo de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : closeDialog} fullWidth maxWidth={maxWidth} aria-label={title}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent className="space-y-3">
        {children}
        {error && <Alert severity="error" role="alert">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={closeDialog} disabled={busy}>Cancelar</Button>
        <Button variant="contained" onClick={confirm} disabled={busy || !canConfirm} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {busy ? 'Guardando…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

type DialogProps = { open: boolean; onClose: () => void; onAction: (action: CaseAction) => Promise<void> }

function NoteDialog({ open, onClose, onAction }: DialogProps) {
  const [text, setText] = useState('')
  return (
    <ActionDialog open={open} title="Agregar novedad" onClose={onClose} confirmLabel="Guardar novedad" canConfirm={text.trim().length > 0}
      onConfirm={async () => { await onAction({ type: 'note', text: text.trim() }); setText('') }}>
      <TextField autoFocus multiline minRows={4} fullWidth label="Novedad" placeholder="Qué revisaste, qué encontraste y cuál es el siguiente paso…" value={text}
        onChange={(e) => setText(e.target.value)} slotProps={{ htmlInput: { maxLength: NOTE_MAX } }} />
      <Typography className="text-right text-xs text-slate-500" aria-live="polite">{text.length}/{NOTE_MAX} · queda en el historial con tu nombre y la fecha; no se puede editar ni borrar.</Typography>
    </ActionDialog>
  )
}

function StatusDialog({ open, onClose, onAction, current, catalogs }: DialogProps & { current: string; catalogs?: CaseCatalogs }) {
  const options = (catalogs?.managementStatuses ?? []).filter((s) => !s.isClosing)
  const [value, setValue] = useState('')
  const selected = value || current
  return (
    <ActionDialog open={open} title="Cambiar estado de gestión" onClose={onClose} confirmLabel="Cambiar estado" canConfirm={selected !== current && selected !== ''}
      onConfirm={() => onAction({ type: 'status', status: selected })}>
      <TextField select fullWidth label="Estado de gestión" value={options.some((o) => o.name === selected) ? selected : ''} onChange={(e) => setValue(e.target.value)}>
        {options.map((option) => <MenuItem key={option.name} value={option.name}>{option.name}</MenuItem>)}
      </TextField>
      <Typography className="text-xs text-slate-500">Para escalar al proveedor usa «Escalar al proveedor» (exige el ticket) y para terminar el caso usa «Cerrar caso».</Typography>
    </ActionDialog>
  )
}

function ProviderEscalationDialog({ open, onClose, onAction, ticket }: DialogProps & { ticket?: string }) {
  const [value, setValue] = useState(ticket ?? '')
  return (
    <ActionDialog open={open} title="Escalar al proveedor" onClose={onClose} confirmLabel="Escalar al proveedor" canConfirm={value.trim().length > 0}
      onConfirm={() => onAction({ type: 'provider_escalation', ticket: value.trim() })}>
      <TextField autoFocus fullWidth required label="Ticket del proveedor (Helpdesk proveedor)" value={value} onChange={(e) => setValue(e.target.value)} />
      <Typography className="text-xs text-slate-500">El proveedor se asigna solo según la aplicación del caso. Sin ticket no se puede escalar.</Typography>
    </ActionDialog>
  )
}

function ReasonDialog({ open, onClose, title, text, confirmLabel, make, onAction }: DialogProps & { title: string; text: string; confirmLabel: string; make: (reason: string) => CaseAction }) {
  const [reason, setReason] = useState('')
  return (
    <ActionDialog open={open} title={title} onClose={onClose} confirmLabel={confirmLabel} canConfirm={reason.trim().length >= 5} onConfirm={() => onAction(make(reason.trim()))}>
      <Typography className="text-sm text-slate-700">{text}</Typography>
      <TextField autoFocus multiline minRows={3} fullWidth required label="Motivo (mínimo 5 caracteres)" value={reason} onChange={(e) => setReason(e.target.value)} />
    </ActionDialog>
  )
}

function ConfirmDialog({ open, onClose, title, text, confirmLabel, action, onAction }: DialogProps & { title: string; text: string; confirmLabel: string; action: CaseAction }) {
  return (
    <ActionDialog open={open} title={title} onClose={onClose} confirmLabel={confirmLabel} onConfirm={() => onAction(action)}>
      <Typography className="text-sm text-slate-700">{text}</Typography>
    </ActionDialog>
  )
}

/** Closing assistant: shows what is still missing (rule 5) and lets the analyst complete it in one place. */
function CloseDialog({ open, onClose, onAction, supportCase, catalogs, loadRootCauses }: DialogProps & { supportCase: SupportCase; catalogs?: CaseCatalogs; loadRootCauses: () => Promise<RootCauseOption[]> }) {
  const [errorType, setErrorType] = useState(supportCase.operations?.errorType ?? '')
  const [rootCause, setRootCause] = useState<RootCauseOption | null>(null)
  const [affected, setAffected] = useState<Tri>(toTri(supportCase.operations?.customerAffected))
  const [outage, setOutage] = useState<Tri>(toTri(supportCase.results?.causedOutage))
  const [minutes, setMinutes] = useState(supportCase.results?.outageMinutes?.toString() ?? '')
  const [correction, setCorrection] = useState<Tri>(toTri(supportCase.results?.correctionApplied))
  const [firstDelivery, setFirstDelivery] = useState<Tri>(toTri(supportCase.results?.resolvedOnFirstDelivery))
  const [options, setOptions] = useState<RootCauseOption[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true
    loadRootCauses().then(
      (list) => { if (current) { setOptions(list); setLoadError(null); setRootCause((now) => now ?? list.find((o) => o.id === supportCase.rootCause?.id) ?? null) } },
      (cause: unknown) => { if (current) setLoadError(cause instanceof Error ? cause.message : 'No se pudieron cargar las causas raíz.') },
    )
    return () => { current = false }
  }, [open, loadRootCauses, supportCase.rootCause?.id])

  const draft: ClosureDraft = useMemo(() => ({
    errorType, rootCauseId: rootCause?.id, customerAffected: toBool(affected), causedOutage: toBool(outage),
    outageMinutes: minutes.trim() === '' ? undefined : Number(minutes), correctionApplied: toBool(correction), resolvedOnFirstDelivery: toBool(firstDelivery),
  }), [errorType, rootCause, affected, outage, minutes, correction, firstDelivery])
  const requirements = closureRequirements(draft)
  const missing = requirements.filter((r) => r.missing)

  return (
    <ActionDialog open={open} title="Cerrar caso" maxWidth="sm" onClose={onClose} confirmLabel="Cerrar caso" canConfirm={missing.length === 0}
      onConfirm={() => {
        const fields: ClosureFields = {
          errorType, rootCause: rootCause as RootCauseOption, customerAffected: draft.customerAffected as boolean,
          causedOutage: draft.causedOutage as boolean, outageMinutes: draft.outageMinutes, correctionApplied: draft.correctionApplied as boolean,
          resolvedOnFirstDelivery: draft.resolvedOnFirstDelivery as boolean,
        }
        return onAction({ type: 'close', fields })
      }}>
      <Box className="rounded-lg bg-tint p-3" aria-live="polite">
        <Typography className="mb-1 text-[13px] font-bold text-brand-dark">
          {missing.length === 0 ? 'Todo listo para cerrar.' : `Falta completar ${missing.length} dato${missing.length === 1 ? '' : 's'} para poder cerrar:`}
        </Typography>
        <ul className="m-0 grid list-none grid-cols-1 gap-x-4 p-0 sm:grid-cols-2">
          {requirements.map((r) => (
            <li key={r.key} className={`flex items-center gap-1.5 text-xs ${r.missing ? 'text-slate-600' : 'text-ok'}`}>
              {r.missing ? <RadioButtonUncheckedIcon sx={{ fontSize: 15 }} /> : <CheckCircleOutlineIcon sx={{ fontSize: 15 }} />}{r.label}
            </li>
          ))}
        </ul>
      </Box>
      <TextField select fullWidth required label="Tipo de error" value={catalogs?.errorTypes.includes(errorType) ? errorType : ''} onChange={(e) => setErrorType(e.target.value)}>
        {(catalogs?.errorTypes ?? []).map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
      </TextField>
      <Autocomplete
        options={options} value={rootCause} onChange={(_, option) => setRootCause(option)} groupBy={(option) => option.group}
        getOptionLabel={(option) => `${option.code} · ${option.label}`} isOptionEqualToValue={(a, b) => a.id === b.id}
        noOptionsText={supportCase.applicationId || supportCase.application ? 'No hay causas raíz para la aplicación de este caso.' : 'El caso no tiene aplicación asignada.'}
        renderInput={(params) => <TextField {...params} required label="Causa raíz (del catálogo de la aplicación)" placeholder="Busca por código o texto" error={Boolean(loadError)} helperText={loadError ?? undefined} />}
      />
      <Box className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TriField label="¿Afectó al cliente?" value={affected} onChange={setAffected} />
        <TriField label="¿Resultó en primera entrega?" value={firstDelivery} onChange={setFirstDelivery} />
        <TriField label="¿Requirió corrección?" value={correction} onChange={setCorrection} />
        <TriField label="¿Causó indisponibilidad?" value={outage} onChange={setOutage} />
      </Box>
      {outage === 'yes' && (
        <TextField type="number" fullWidth required label="Minutos de indisponibilidad" value={minutes} onChange={(e) => setMinutes(e.target.value)} slotProps={{ htmlInput: { min: 0, step: 'any' } }} />
      )}
    </ActionDialog>
  )
}

function TriField({ label, value, onChange }: { label: string; value: Tri; onChange: (value: Tri) => void }) {
  return (
    <Box role="group" aria-label={label}>
      <Typography component="p" className="mb-1 text-[13px] font-medium text-slate-600">{label} <span className="text-red-600">*</span></Typography>
      <ToggleButtonGroup exclusive size="small" fullWidth value={value || null} onChange={(_, next: Tri | null) => onChange(next ?? '')} aria-label={label}>
        <ToggleButton value="yes" sx={{ textTransform: 'none' }}>Sí</ToggleButton>
        <ToggleButton value="no" sx={{ textTransform: 'none' }}>No</ToggleButton>
      </ToggleButtonGroup>
    </Box>
  )
}

export default CaseActionsBar
