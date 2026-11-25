import { useEffect, useMemo, useState, type ReactNode } from 'react'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined'
import ReplayIcon from '@mui/icons-material/Replay'
import DoNotDisturbOnOutlinedIcon from '@mui/icons-material/DoNotDisturbOnOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import {
  Alert, Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem,
  TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import type { CaseAction, CaseCatalogs, ClosureFields, RootCauseOption } from '../data/repositoryTypes'
import { closureRequirements, type ClosureDraft } from '../data/caseRules'
import type { SupportCase } from '../types/SupportCase'

const NOTE_MAX = 1000
type ActionKey = 'note' | 'provider_escalation' | 'provider_response' | 'n3' | 'close' | 'reopen' | 'void' | 'reject'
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
  /** Analista dueño de un caso abierto: puede rechazarlo si no es suyo. */
  canReject?: boolean
  /** Runs the action; rejects with a message that is safe to show. */
  onAction: (action: CaseAction) => Promise<void>
  loadRootCauses: () => Promise<RootCauseOption[]>
}

function CaseActionsBar({ supportCase, catalogs, canEdit, canReopen = false, canVoid = false, canReject = false, onAction, loadRootCauses }: CaseActionsBarProps) {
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
    { key: 'provider_escalation', label: 'Escalar al proveedor', icon: <UploadFileOutlinedIcon />, disabledReason: closed ? 'El caso está cerrado.' : escalatedToProvider ? 'Ya está escalado al proveedor.' : undefined },
    { key: 'provider_response', label: 'Respuesta del proveedor', icon: <MarkEmailReadOutlinedIcon />, disabledReason: !escalatedToProvider ? 'Solo aplica cuando el caso está escalado al proveedor.' : undefined },
    { key: 'n3', label: 'Escalar a N3', icon: <TrendingUpIcon />, disabledReason: closed ? 'El caso está cerrado.' : n3Done ? 'Ya fue escalado a N3.' : undefined },
    { key: 'close', label: 'Cerrar caso', icon: <FlagOutlinedIcon />, disabledReason: closed ? 'El caso ya está cerrado.' : undefined },
    ...(canReopen ? [{ key: 'reopen' as const, label: 'Reabrir caso', icon: <ReplayIcon />, disabledReason: voided ? 'El caso está anulado.' : !closed ? 'Solo se reabren casos cerrados.' : undefined }] : []),
    ...(canReject ? [{ key: 'reject' as const, label: 'Rechazar caso', icon: <DoNotDisturbOnOutlinedIcon />, disabledReason: closed ? 'El caso ya no está abierto.' : undefined }] : []),
    ...(canVoid ? [{ key: 'void' as const, label: 'Anular caso', icon: <BlockOutlinedIcon />, disabledReason: voided ? 'El caso ya está anulado.' : undefined }] : []),
  ]

  return (
    <Box className="rounded-2xl border border-line bg-white px-4 py-3 shadow-card" role="toolbar" aria-label="Acciones del caso">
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
                  sx={{ textTransform: 'none', fontWeight: 600, borderRadius: '10px', height: 40, px: 2, ...(button.key === 'close' ? { boxShadow: '0 2px 6px rgba(37,99,235,.35)' } : { borderColor: '#93b4f5', backgroundColor: '#ffffff', '&:hover': { backgroundColor: '#eaf1ff', borderColor: '#2563eb' } }) }}
                >
                  {button.label}
                </Button>
              </span>
            </Tooltip>
          )
        })}
      </Box>

      <NoteDialog open={active === 'note'} onClose={() => setActive(null)} onAction={onAction} />
      <ProviderEscalationDialog key={`prov-${historyKey}`} open={active === 'provider_escalation'} onClose={() => setActive(null)} onAction={onAction} ticket={supportCase.identifiers?.providerServiceNumber} application={supportCase.application} />
      <ProviderResponseDialog key={`resp-${historyKey}`} open={active === 'provider_response'} onClose={() => setActive(null)} onAction={onAction} />
      <ConfirmDialog
        open={active === 'n3'} onClose={() => setActive(null)} title="Escalar a N3"
        text="Se marcará el caso como escalado a N3 y se guardará la fecha automáticamente. Esta acción no se puede revertir."
        confirmLabel="Escalar a N3" action={{ type: 'n3' }} onAction={onAction}
      />
      <ReasonDialog key={`reopen-${historyKey}`} open={active === 'reopen'} onClose={() => setActive(null)} title="Reabrir caso" confirmLabel="Reabrir caso"
        text="El caso vuelve a «Diagnostico SN2». El cierre anterior queda guardado en el historial junto con el motivo." make={(reason) => ({ type: 'reopen', reason })} onAction={onAction} />
      <ReasonDialog key={`reject-${historyKey}`} open={active === 'reject'} onClose={() => setActive(null)} title="Rechazar caso" confirmLabel="Rechazar caso"
        text="Úsalo cuando el caso no es tuyo. Sale de tus bandejas y de todos los indicadores, exportaciones e información del equipo; solo tú lo verás en «Casos rechazados», desde donde puedes restaurarlo." make={(reason) => ({ type: 'reject', reason })} onAction={onAction} />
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

function ProviderEscalationDialog({ open, onClose, onAction, ticket, application }: DialogProps & { ticket?: string; application?: string }) {
  const [value, setValue] = useState(ticket ?? '')
  const [info, setInfo] = useState('')
  return (
    <ActionDialog open={open} title="Escalar al proveedor" onClose={onClose} confirmLabel="Escalar al proveedor" canConfirm={value.trim().length > 0}
      onConfirm={() => onAction({ type: 'provider_escalation', ticket: value.trim(), info: info.trim() || undefined })}>
      <TextField autoFocus fullWidth required label="Ticket del proveedor (Helpdesk proveedor)" value={value} onChange={(e) => setValue(e.target.value)}
        helperText={ticket ? 'Ya hay un ticket guardado en el caso: confírmalo o corrígelo.' : 'Sin ticket no se puede escalar.'} />
      <TextField multiline minRows={2} fullWidth label="Información de la gestión (opcional)" value={info} onChange={(e) => setInfo(e.target.value)}
        placeholder="Qué se le pidió al proveedor…" slotProps={{ htmlInput: { maxLength: 900 } }} />
      <Typography className="text-xs text-slate-500">
        El proveedor se asigna solo según la aplicación{application ? ` (${application})` : ''}. El estado pasa a «Escalado Al Proveedor» y la fecha y hora del escalamiento se registran al confirmar; no se editan. Queda en el historial.
      </Typography>
    </ActionDialog>
  )
}

function ProviderResponseDialog({ open, onClose, onAction }: DialogProps) {
  const [text, setText] = useState('')
  return (
    <ActionDialog open={open} title="Respuesta del proveedor" onClose={onClose} confirmLabel="Registrar respuesta" canConfirm={text.trim().length > 0}
      onConfirm={async () => { await onAction({ type: 'provider_response', text: text.trim() }); setText('') }}>
      <TextField autoFocus multiline minRows={4} fullWidth required label="Contenido de la respuesta" value={text} onChange={(e) => setText(e.target.value)}
        placeholder="Qué respondió el proveedor…" slotProps={{ htmlInput: { maxLength: 900 } }} />
      <Typography className="text-xs text-slate-500">La fecha y hora de la respuesta se registran al confirmar y actualizan la última respuesta del proveedor. El texto se agrega al historial.</Typography>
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

/**
 * Closing assistant (rule 5). It only asks for what the case still lacks: what is already saved in the case sheet is listed as
 * «ya registrado» and is not asked again (it is corrected in the form, not here). The database validates the closure again.
 */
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

  // What was missing when the dialog was built (it is rebuilt after every saved change): only that is asked here.
  const missingAtOpen = useMemo(() => new Set(closureRequirements({
    errorType: supportCase.operations?.errorType, rootCauseId: supportCase.rootCause?.id, customerAffected: supportCase.operations?.customerAffected,
    causedOutage: supportCase.results?.causedOutage, outageMinutes: supportCase.results?.outageMinutes, correctionApplied: supportCase.results?.correctionApplied,
    resolvedOnFirstDelivery: supportCase.results?.resolvedOnFirstDelivery,
  }).filter((r) => r.missing).map((r) => r.key)), [supportCase])
  const ask = (key: keyof ClosureDraft) => missingAtOpen.has(key)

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
  const yn = (v: Tri) => (v === 'yes' ? 'Sí' : 'No')
  const registered: [string, string][] = [
    ...(!ask('errorType') ? [['Tipo de error', errorType] as [string, string]] : []),
    ...(!ask('rootCauseId') ? [['Causa raíz', supportCase.rootCause?.description ?? rootCause?.label ?? ''] as [string, string]] : []),
    ...(!ask('customerAffected') ? [['¿Afectó al cliente?', yn(affected)] as [string, string]] : []),
    ...(!ask('causedOutage') ? [['¿Causó indisponibilidad?', outage === 'yes' && !ask('outageMinutes') ? `Sí · ${minutes} min` : yn(outage)] as [string, string]] : []),
    ...(!ask('correctionApplied') ? [['¿Requirió corrección?', yn(correction)] as [string, string]] : []),
    ...(!ask('resolvedOnFirstDelivery') ? [['¿Resultó en primera entrega?', yn(firstDelivery)] as [string, string]] : []),
  ]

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
      {registered.length > 0 && (
        <Box>
          <Typography className="mb-1 text-[13px] font-semibold text-slate-700">Ya registrado en el caso (no se vuelve a pedir)</Typography>
          <Box component="dl" className="m-0 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
            {registered.map(([label, value]) => (
              <Box key={label} className="flex gap-1.5 text-xs"><dt className="text-slate-500">{label}</dt><dd className="m-0 font-medium text-slate-800">{value}</dd></Box>
            ))}
          </Box>
        </Box>
      )}
      {ask('errorType') && (
        <TextField select fullWidth required label="Tipo de error" value={catalogs?.errorTypes.includes(errorType) ? errorType : ''} onChange={(e) => setErrorType(e.target.value)}>
          {(catalogs?.errorTypes ?? []).map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
        </TextField>
      )}
      {ask('rootCauseId') && (
        <Autocomplete
          options={options} value={rootCause} onChange={(_, option) => setRootCause(option)} groupBy={(option) => option.application ?? option.group}
          getOptionLabel={(option) => `${option.code} · ${option.label}`} isOptionEqualToValue={(a, b) => a.id === b.id}
          noOptionsText="No hay causas raíz activas en el catálogo. Pide al líder N2 que cree la que necesitas."
          renderInput={(params) => <TextField {...params} required label="Causa raíz (del catálogo de la aplicación)" placeholder="Busca por código o texto" error={Boolean(loadError)} helperText={loadError ?? (rootCause ? `Grupo: ${rootCause.group}` : undefined)} />}
        />
      )}
      <Box className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {ask('customerAffected') && <TriField label="¿Afectó al cliente?" value={affected} onChange={setAffected} />}
        {ask('resolvedOnFirstDelivery') && <TriField label="¿Resultó en primera entrega?" value={firstDelivery} onChange={setFirstDelivery} />}
        {ask('correctionApplied') && <TriField label="¿Requirió corrección?" value={correction} onChange={setCorrection} />}
        {ask('causedOutage') && <TriField label="¿Causó indisponibilidad?" value={outage} onChange={setOutage} />}
      </Box>
      {outage === 'yes' && (ask('causedOutage') || ask('outageMinutes')) && (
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
