import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import AccessTimeIcon from '@mui/icons-material/AccessTime'
import AppsIcon from '@mui/icons-material/Apps'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import CheckIcon from '@mui/icons-material/Check'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined'
import EditNoteIcon from '@mui/icons-material/EditNote'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import SearchIcon from '@mui/icons-material/Search'
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import { Alert, Autocomplete, Box, Button, CircularProgress, MenuItem, TextField, Typography, type TextFieldProps } from '@mui/material'
import CollapsibleSection from './CollapsibleSection'
import RecentActivityCard from './RecentActivityCard'
import { SlaBadge, StatusBadge } from './CaseBadges'
import type { CaseCatalogs, RootCauseOption } from '../data/repositoryTypes'
import type { CasePriority, CaseManagementUpdate, SupportCase } from '../types/SupportCase'

type CaseManagementFormProps = {
  supportCase: SupportCase
  onSave: (updates: CaseManagementUpdate) => Promise<{ supportCase: SupportCase; changed: boolean } | undefined>
  catalogs?: CaseCatalogs
  loadRootCauses: () => Promise<RootCauseOption[]>
  /** Confirmation shown after a successful save; must start with "Cambios guardados". */
  savedMessage?: string
  /** Opens the Historial tab of the case sheet. */
  onOpenHistory?: () => void
  /** Reports whether the form has edits that were not saved (the page asks before leaving). */
  onDirtyChange?: (dirty: boolean) => void
  /** Discards unsaved edits and leaves the form (the page navigates back to the inbox). */
  onCancel: () => void
  /** Read-only block rendered first in the main column (layout only). */
  aboveMain?: ReactNode
  /** Extra read-only sections rendered at the end of the main column. */
  children?: ReactNode
}

type TriState = 'unknown' | 'yes' | 'no'
type FormValues = {
  currentManagementStatus: string
  caseStatus: string
  errorType: string
  priority: string
  providerTicket: string
  customerAffected: TriState
  causedOutage: TriState
  outageMinutes: string
  correctionApplied: TriState
  resolvedOnFirstDelivery: TriState
  rootCauseId: string
}
type FormErrors = Partial<Record<keyof FormValues, string>>

function triState(value: boolean | undefined): TriState {
  if (value === undefined) return 'unknown'
  return value ? 'yes' : 'no'
}

function getInitialValues(supportCase: SupportCase): FormValues {
  const { operations, results, rootCause, identifiers } = supportCase
  return {
    currentManagementStatus: operations?.currentManagementStatus ?? '',
    caseStatus: operations?.caseStatus ?? '',
    errorType: operations?.errorType ?? '',
    priority: operations?.priority ?? '',
    providerTicket: identifiers?.providerServiceNumber ?? '',
    customerAffected: triState(operations?.customerAffected),
    causedOutage: triState(results?.causedOutage),
    outageMinutes: results?.outageMinutes?.toString() ?? '',
    correctionApplied: triState(results?.correctionApplied),
    resolvedOnFirstDelivery: triState(results?.resolvedOnFirstDelivery),
    rootCauseId: rootCause?.id ?? '',
  }
}

function toBoolean(value: TriState): boolean | undefined {
  if (value === 'unknown') return undefined
  return value === 'yes'
}

function toTriState(value: string): TriState {
  if (value === 'yes' || value === 'no') return value
  return 'unknown'
}

function toPriority(value: string): CasePriority | undefined {
  return value === 'Alta' || value === 'Media' || value === 'Baja' ? value : undefined
}

function optionalText(value: string): string | undefined {
  return value.trim() || undefined
}

/** Closed cases keep their last status chip visible but it can no longer be selected from here. */
function CaseManagementForm({ supportCase, onSave, onCancel, onDirtyChange, onOpenHistory, aboveMain, children, catalogs, loadRootCauses, savedMessage = 'Cambios guardados en este navegador (demostración); no se enviaron a un servidor.' }: CaseManagementFormProps) {
  const [values, setValues] = useState(() => getInitialValues(supportCase))
  const [errors, setErrors] = useState<FormErrors>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const saving = useRef(false)
  const [note, setNote] = useState('')
  const [initialValues] = useState(values)
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues) || note.trim() !== ''
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  const [isSaving, setIsSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [rootCauses, setRootCauses] = useState<RootCauseOption[]>([])
  const [rootCauseError, setRootCauseError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    loadRootCauses().then(
      (list) => { if (current) { setRootCauses(list); setRootCauseError(null) } },
      (cause: unknown) => { if (current) setRootCauseError(cause instanceof Error ? cause.message : 'No se pudieron cargar las causas raíz.') },
    )
    return () => { current = false }
  }, [loadRootCauses])

  const selectedCause = rootCauses.find((option) => option.id === values.rootCauseId) ?? null
  const statusOptions = catalogs?.managementStatuses ?? []
  const errorTypeOptions = catalogs?.errorTypes ?? []
  // The stored value is always listed, even if the catalog has not loaded yet or no longer offers it.
  const caseStatusOptions = [...new Set([...(catalogs?.caseStatuses ?? []), ...(values.caseStatus ? [values.caseStatus] : [])])]
  const currentIsClosing = statusOptions.some((s) => s.name === values.currentManagementStatus && s.isClosing)

  function updateField(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFeedback(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const nextErrors: FormErrors = {}
    // Regla: toda gestión que se guarde deja el ESTADO CASO con uno de los estados disponibles del catálogo.
    if (!values.caseStatus.trim()) nextErrors.caseStatus = 'Elige el estado del caso (ESTADO CASO) antes de guardar la gestión.'
    const minutes = values.outageMinutes.trim()
    if (values.causedOutage === 'yes' && minutes && (!Number.isFinite(Number(minutes)) || Number(minutes) < 0)) {
      nextErrors.outageMinutes = 'Ingresa un número de minutos igual o mayor que cero.'
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) {
      setFeedback(null)
      return
    }

    const updates: CaseManagementUpdate = {
      identifiers: { providerServiceNumber: optionalText(values.providerTicket) },
      operations: {
        currentManagementStatus: optionalText(values.currentManagementStatus),
        caseStatus: optionalText(values.caseStatus),
        errorType: optionalText(values.errorType),
        customerAffected: toBoolean(values.customerAffected),
        priority: toPriority(values.priority),
        // The note becomes a history entry (never replaces earlier ones) and the latest observation of the case.
        ...(note.trim() ? { observations: note.trim() } : {}),
      },
      results: {
        causedOutage: toBoolean(values.causedOutage),
        // With «No» (or no answer) the minutes are not sent: the value already recorded is kept, never cleared.
        ...(values.causedOutage === 'yes' && minutes ? { outageMinutes: Number(minutes) } : {}),
        correctionApplied: toBoolean(values.correctionApplied),
        resolvedOnFirstDelivery: toBoolean(values.resolvedOnFirstDelivery),
      },
      rootCause: selectedCause
        ? { id: selectedCause.id, group: selectedCause.group, description: selectedCause.label }
        : { id: supportCase.rootCause?.id, group: supportCase.rootCause?.group, description: supportCase.rootCause?.description },
    }

    saving.current = true
    setIsSaving(true)
    setFeedback(null)
    try {
      const result = await onSave(updates)
      if (!result) {
        setFeedback('No se pudieron aplicar los cambios a este caso. Tus datos siguen en el formulario.')
        return
      }
      if (!result.changed) {
        setFeedback('No hay cambios por guardar.')
        return
      }
      setFeedback(savedMessage)
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 2000)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'No se pudieron guardar los cambios. Tus datos siguen en el formulario.')
    } finally {
      saving.current = false
      setIsSaving(false)
    }
  }

  const formId = `case-form-${supportCase.id}`
  const hasErrors = Object.values(errors).some(Boolean)

  return (
    <Box component="form" id={formId} onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,62fr)_minmax(360px,38fr)] xl:items-start">
      <Box className="min-w-0 space-y-4">
        {aboveMain}
        <CollapsibleSection title="¿Qué hiciste?" subtitle="Elige el estado en el que queda el caso y cuenta la novedad. Después guarda." icon={<EditNoteIcon />}>
          <Box className="space-y-4">
            <OptionGroup label="Estado actual de gestión" fill="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
              {currentIsClosing && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(values.currentManagementStatus)}>{values.currentManagementStatus}</ChoiceChip>}
              {values.currentManagementStatus === PROVIDER_STATUS && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(PROVIDER_STATUS)}>{PROVIDER_STATUS}</ChoiceChip>}
              {statusOptions.filter((option) => !option.isClosing && option.name !== PROVIDER_STATUS).map((option) => (
                <ChoiceChip key={option.name} selected={values.currentManagementStatus === option.name} onClick={() => updateField('currentManagementStatus', option.name)} icon={statusIcon(option.name)}>{option.name}</ChoiceChip>
              ))}
              {values.currentManagementStatus && !currentIsClosing && !statusOptions.some((s) => s.name === values.currentManagementStatus) && (
                <ChoiceChip selected onClick={() => undefined}>{values.currentManagementStatus} (valor heredado)</ChoiceChip>
              )}
            </OptionGroup>
            <Field label="Novedad (opcional)">
              <TextField
                multiline minRows={3} fullWidth size="small" sx={fieldSx} value={note} onChange={(e) => { setNote(e.target.value); setFeedback(null) }}
                placeholder="Qué revisaste, qué encontraste y cuál es el siguiente paso…" slotProps={{ htmlInput: { 'aria-label': 'Novedad', maxLength: 1000 } }}
                helperText={supportCase.operations?.observations ? `Última novedad: ${supportCase.operations.observations}` : 'Queda en el historial con tu nombre y la fecha; no se edita ni se borra.'}
              />
            </Field>
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="Más datos" subtitle="Prioridad, tipo de error, impacto, resultado y causa raíz. Al cerrar el caso se piden solo los que falten." icon={<SettingsOutlinedIcon />} defaultOpen={false}>
          <Box className="@container space-y-6">
            <Box className="grid grid-cols-1 gap-5">
              <OptionGroup label="Prioridad (opcional)" fill="grid grid-cols-3 gap-2">
                {(['Baja', 'Media', 'Alta'] as const).map((option) => (
                  <SquareChoice key={option} tone={priorityTones[option]} selected={values.priority === option} onClick={() => updateField('priority', values.priority === option ? '' : option)}><PriorityDot priority={option} />{option}</SquareChoice>
                ))}
              </OptionGroup>
              <OptionGroup label="Tipo de error" fill="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
                {errorTypeOptions.map((option) => (
                  <ErrorTile key={option} selected={values.errorType === option} onClick={() => updateField('errorType', values.errorType === option ? '' : option)} label={option} />
                ))}
                {values.errorType && !errorTypeOptions.includes(values.errorType) && <ErrorTile selected onClick={() => updateField('errorType', '')} label={`${values.errorType} (heredado)`} />}
              </OptionGroup>
            </Box>

            <Box className="grid grid-cols-1 gap-4">
              {(values.currentManagementStatus === PROVIDER_STATUS || values.providerTicket || supportCase.operations?.providerName) && (
                <LabeledInput label="Ticket del proveedor (Helpdesk proveedor)" placeholder="Obligatorio para escalar al proveedor" value={values.providerTicket} onChange={(e) => updateField('providerTicket', e.target.value)}
                  helperText={supportCase.operations?.providerName ? `Proveedor: ${supportCase.operations.providerName}` : undefined} />
              )}
            </Box>

            <Box className="space-y-3">
              <Typography component="h4" className="m-0 border-l-4 border-brand pl-2 text-sm font-bold text-brand-dark">Impacto</Typography>
              <Box className="grid grid-cols-1 items-end gap-4 @[30rem]:grid-cols-2">
                <TriStateButtons label="¿Afectó al cliente?" value={values.customerAffected} onChange={(v) => updateField('customerAffected', v)} />
                <TriStateButtons label="¿Causó indisponibilidad?" value={values.causedOutage} onChange={(v) => updateField('causedOutage', v)} />
              </Box>
              {(values.causedOutage === 'yes' || values.outageMinutes) && (
                <LabeledInput
                  label="Minutos de indisponibilidad" placeholder="Ej. 60" type="number"
                  disabled={values.causedOutage !== 'yes'} slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={values.outageMinutes}
                  onChange={(e) => updateField('outageMinutes', e.target.value)} error={Boolean(errors.outageMinutes)} helperText={errors.outageMinutes}
                />
              )}
            </Box>

            <Box className="space-y-3">
              <Typography component="h4" className="m-0 border-l-4 border-brand pl-2 text-sm font-bold text-brand-dark">Resultado</Typography>
              <Box className="grid grid-cols-1 items-end gap-4 @[30rem]:grid-cols-2">
                <TriStateButtons label="¿Resultó en primera entrega?" value={values.resolvedOnFirstDelivery} onChange={(v) => updateField('resolvedOnFirstDelivery', v)} />
                <TriStateButtons label="¿Se realizó corrección?" value={values.correctionApplied} onChange={(v) => updateField('correctionApplied', v)} />
              </Box>
            </Box>

            <Box className="space-y-3">
              <Typography component="h4" className="m-0 border-l-4 border-brand pl-2 text-sm font-bold text-brand-dark">Causa raíz</Typography>
              <Box className="grid grid-cols-1 gap-4 @[34rem]:grid-cols-[minmax(0,1fr)_200px]">
                <Field label="Causa raíz (del catálogo de la aplicación)">
                  <Autocomplete
                    size="small" options={rootCauses} value={selectedCause} onChange={(_, option) => updateField('rootCauseId', option?.id ?? '')}
                    groupBy={(option) => option.application ?? option.group} getOptionLabel={(option) => `${option.code} · ${option.label}`} isOptionEqualToValue={(a, b) => a.id === b.id}
                    noOptionsText="No hay causas raíz activas en el catálogo. Pide al líder N2 que cree la que necesitas."
                    renderInput={(params) => <TextField {...params} sx={fieldSx} placeholder="Busca por código o texto" error={Boolean(rootCauseError)} helperText={rootCauseError ?? undefined} slotProps={{ ...params.slotProps, htmlInput: { ...(params.slotProps?.htmlInput as object), 'aria-label': 'Causa raíz' } }} />}
                  />
                </Field>
                <ReadOnly label="Grupo (automático)">{selectedCause?.group ?? supportCase.rootCause?.group ?? 'Se completa al elegir la causa'}</ReadOnly>
              </Box>
              {!selectedCause && supportCase.rootCause?.description && (
                <Typography className="text-xs text-slate-600">Clasificación histórica pendiente de normalización (se conserva tal cual): «{supportCase.rootCause.group ? `${supportCase.rootCause.group} · ` : ''}{supportCase.rootCause.description}». Elige la causa del catálogo para normalizarla.</Typography>
              )}
              {!selectedCause && !supportCase.rootCause?.description && rootCauses.length === 0 && !rootCauseError && (
                <Typography className="text-xs text-slate-600">El catálogo no tiene causas raíz activas; pide al líder N2 que cree la que necesitas. No se guardan valores libres.</Typography>
              )}
            </Box>
          </Box>
        </CollapsibleSection>

        {children}
      </Box>

      <Box component="aside" className="min-w-0 space-y-4">
        <CollapsibleSection title="Estado y cumplimiento" subtitle="Dónde está el caso en Helpeople y en tu backlog." icon={<TaskAltOutlinedIcon />} collapsible={false}>
          <Box className="@container space-y-4">
            <Box className="grid grid-cols-1 gap-4 @[26rem]:grid-cols-2">
              <InfoTile icon={<LayersOutlinedIcon />} label="ESTADO (Helpeople)"><StatusBadge label={supportCase.sn1?.orderStatus} /></InfoTile>
              <InfoTile icon={<VerifiedOutlinedIcon />} tone="bg-green-50 text-green-600" label="Cumplimiento SLA"><SlaBadge status={supportCase.slaStatus} /></InfoTile>
            </Box>
            <Box className="flex min-w-0 items-start gap-3 rounded-xl border border-line bg-slate-50/70 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-500 [&_svg]:text-[20px]" aria-hidden><FlagOutlinedIcon /></span>
              <Box className="min-w-0 flex-1">
                <LabeledInput select label="Estado del caso (ESTADO CASO)" value={values.caseStatus} onChange={(e) => updateField('caseStatus', e.target.value)}
                  slotProps={{ select: { SelectDisplayProps: { 'aria-label': 'Estado del caso (ESTADO CASO)' } } }}
                  error={Boolean(errors.caseStatus)}
                  helperText={errors.caseStatus ?? 'Es el estado del backlog (Excel) y lo llevas tú. El ESTADO de Helpeople se ve arriba y no se edita. Es obligatorio para guardar.'}>
                  <MenuItem value=""><em>Sin definir</em></MenuItem>
                  {caseStatusOptions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                </LabeledInput>
              </Box>
            </Box>
          </Box>
        </CollapsibleSection>

        <RecentActivityCard history={supportCase.history} onOpenHistory={() => onOpenHistory?.()} />

      </Box>

      {/* La barra de guardar solo aparece cuando hay algo por guardar (o un resultado que mostrar). */}
      {(dirty || isSaving || justSaved || hasErrors || Boolean(feedback)) && (
        <Box className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-line bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(30,64,175,0.06)] sm:-mx-8 sm:px-8 xl:col-span-2">
          {feedback && <Alert severity={feedback.startsWith('Cambios guardados') ? 'success' : feedback.startsWith('No hay cambios') ? 'info' : 'error'} role="status">{feedback}</Alert>}
          {hasErrors && <Alert severity="error" role="alert">{Object.values(errors).filter(Boolean).join(' ')}</Alert>}
          <Box className="flex justify-end gap-3">
            <Button type="button" variant="outlined" onClick={onCancel} sx={buttonSx}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={isSaving} color={justSaved ? 'success' : 'primary'} startIcon={isSaving ? <CircularProgress size={16} color="inherit" /> : justSaved ? <CheckCircleOutlineIcon /> : <SaveOutlinedIcon />} sx={{ ...buttonSx, ...(!justSaved && { background: 'linear-gradient(135deg,#2563eb,#3b82f6)' }) }}>{isSaving ? 'Guardando…' : justSaved ? 'Guardado' : 'Guardar gestión'}</Button>
          </Box>
        </Box>
      )}
    </Box>
  )
}

/** Read-only fact with an icon tile (presentation only). */
function InfoTile({ icon, label, tone = 'bg-tint text-brand', children }: { icon: ReactNode; label: string; tone?: string; children: ReactNode }) {
  return (
    <Box className="flex min-w-0 items-start gap-3 rounded-xl border border-line bg-slate-50/70 p-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone} [&_svg]:text-[20px]`} aria-hidden>{icon}</span>
      <Box className="min-w-0">
        <Typography component="p" className="m-0 mb-1 text-[13px] font-medium text-slate-600">{label}</Typography>
        <Box className="text-sm font-bold text-brand-dark">{children}</Box>
      </Box>
    </Box>
  )
}

/** Value the user cannot edit: shown as text, not as a disabled input. */
function ReadOnly({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}</Typography>
      <Typography component="p" className="m-0 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{children}</Typography>
    </Box>
  )
}

/** Reached only with «Escalar al proveedor» (it needs the ticket); closing only with «Cerrar caso». */
const PROVIDER_STATUS = 'Escalado Al Proveedor'

const fieldSx = { '& .MuiOutlinedInput-root, &.MuiOutlinedInput-root': { borderRadius: '8px', backgroundColor: '#fff', fontSize: 14 } }
const buttonSx = { textTransform: 'none', fontWeight: 600, borderRadius: '8px', minWidth: 120, height: 40 } as const

/** Small label above the control, as in the reference design. */
function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <Box className={className}>
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}</Typography>
      {children}
    </Box>
  )
}

function LabeledInput({ label, className, ...props }: TextFieldProps & { label: string }) {
  const { slotProps, ...rest } = props
  return (
    <Field label={label} className={className}>
      <TextField size="small" fullWidth sx={fieldSx} {...rest} slotProps={{ ...slotProps, htmlInput: { 'aria-label': label, ...(slotProps?.htmlInput as object) } }} />
    </Field>
  )
}

function statusIcon(option: string): ReactNode {
  const text = option.toLocaleLowerCase()
  if (text.includes('pendiente')) return <AccessTimeIcon fontSize="small" />
  if (text.includes('escalado')) return <TrendingUpIcon fontSize="small" />
  if (text.includes('cerrada')) return <FlagOutlinedIcon fontSize="small" />
  if (text.includes('diagn')) return <SearchIcon fontSize="small" />
  return <SettingsOutlinedIcon fontSize="small" />
}

function errorIcon(option: string): ReactNode {
  const text = option.toLocaleLowerCase()
  if (text.includes('aplicaci')) return <AppsIcon />
  if (text.includes('infraestructura')) return <DnsOutlinedIcon />
  if (text.includes('usuario')) return <PersonOutlinedIcon />
  if (text.includes('datos')) return <StorageOutlinedIcon />
  return <AssignmentOutlinedIcon />
}

const priorityTones: Record<CasePriority, string> = { Baja: 'bg-green-50', Media: 'bg-amber-50', Alta: 'bg-red-50' }
const priorityColors: Record<CasePriority, string> = { Baja: 'bg-green-500', Media: 'bg-amber-400', Alta: 'bg-red-500' }
function PriorityDot({ priority }: { priority: CasePriority }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${priorityColors[priority]}`} />
}

function OptionGroup({ label, required, error, fill = 'flex flex-wrap items-center gap-2', children }: { label: string; required?: boolean; error?: string; fill?: string; children: ReactNode }) {
  return (
    <Box role="group" aria-label={label}>
      <Typography component="p" className="mb-2 text-[13px] font-semibold text-slate-800">
        {label}{required && <span className="text-red-600"> *</span>}
      </Typography>
      <Box className={fill}>{children}</Box>
      {error && <Typography component="p" className="mt-1 text-xs text-red-600">{error}</Typography>}
    </Box>
  )
}

function ChoiceChip({ selected, onClick, icon, children }: { selected: boolean; onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`relative flex min-h-[72px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center text-[12px] font-medium leading-tight transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [&_svg]:text-[20px] ${
        selected ? 'border-brand bg-tint font-semibold text-brand shadow-card ring-2 ring-brand' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-tech hover:bg-tint/50'
      }`}
    >
      {selected && <span aria-hidden className="absolute -top-2.5 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-brand text-white ring-2 ring-white"><CheckIcon sx={{ fontSize: 13 }} /></span>}
      {icon}<span>{children}</span>
    </button>
  )
}

function SquareChoice({ selected, onClick, tone = 'bg-white', children }: { selected: boolean; onClick: () => void; tone?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        selected ? 'border-brand bg-tint text-brand ring-2 ring-brand' : `border-slate-200 ${tone} text-slate-700 hover:border-brand-tech`
      }`}
    >
      {children}
    </button>
  )
}

function ErrorTile({ selected, onClick, label }: { selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-h-[88px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-center text-[13px] font-medium leading-tight [&_svg]:text-[26px] transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        selected ? 'border-brand bg-tint text-brand ring-1 ring-brand' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-tech'
      }`}
    >
      {errorIcon(label)}{label}
    </button>
  )
}

function TriStateButtons({ label, value, onChange }: { label: string; value: TriState; onChange: (value: TriState) => void }) {
  const options: [TriState, string][] = [['yes', 'Sí'], ['no', 'No'], ['unknown', 'Sin registrar']]
  return (
    <Box role="group" aria-label={label} className="min-w-0">
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}</Typography>
      <Box className="grid grid-cols-[1fr_1fr_1.7fr] gap-1.5">
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(toTriState(option))}
            className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1 text-xs transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
              value === option ? 'border-brand bg-tint font-semibold text-brand' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {value === option && option === 'unknown' && <CheckIcon sx={{ fontSize: 14 }} />}{text}
          </button>
        ))}
      </Box>
    </Box>
  )
}

export default CaseManagementForm
