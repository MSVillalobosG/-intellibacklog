import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import AccessTimeIcon from '@mui/icons-material/AccessTime'
import AppsIcon from '@mui/icons-material/Apps'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import CheckIcon from '@mui/icons-material/Check'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined'
import EditNoteIcon from '@mui/icons-material/EditNote'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GpsFixedIcon from '@mui/icons-material/GpsFixed'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import SearchIcon from '@mui/icons-material/Search'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import { Alert, Autocomplete, Box, Button, CircularProgress, MenuItem, TextField, Typography, type TextFieldProps } from '@mui/material'
import CollapsibleSection from './CollapsibleSection'
import RecentActivityCard from './RecentActivityCard'
import { SourceTag, type FieldSource } from './FieldSource'
import { formatDateTime, minutesLabel } from '../data/caseDisplay'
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
function CaseManagementForm({ supportCase, onSave, onCancel, onDirtyChange, onOpenHistory, children, catalogs, loadRootCauses, savedMessage = 'Cambios guardados en este navegador (demostración); no se enviaron a un servidor.' }: CaseManagementFormProps) {
  const [values, setValues] = useState(() => getInitialValues(supportCase))
  const [errors, setErrors] = useState<FormErrors>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const saving = useRef(false)
  const [initialValues] = useState(values)
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues)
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
  const n3 = supportCase.operations?.escalatedToN3 === true

  return (
    <Box component="form" id={formId} onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,72fr)_minmax(320px,28fr)]">
      <Box className="min-w-0 space-y-4">
        <CollapsibleSection title="B · Gestión y seguimiento N2" subtitle="Actualiza el estado y la clasificación. Las novedades y los escalamientos se registran con las acciones rápidas." icon={<EditNoteIcon />} collapsible={false}>
          <Box className="space-y-4">
            <OptionGroup label="Estado actual de gestión" source="analista" fill="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] items-center gap-2">
              {currentIsClosing && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(values.currentManagementStatus)}>{values.currentManagementStatus}</ChoiceChip>}
              {values.currentManagementStatus === PROVIDER_STATUS && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(PROVIDER_STATUS)}>{PROVIDER_STATUS}</ChoiceChip>}
              {statusOptions.filter((option) => !option.isClosing && option.name !== PROVIDER_STATUS).map((option) => (
                <ChoiceChip key={option.name} selected={values.currentManagementStatus === option.name} onClick={() => updateField('currentManagementStatus', option.name)} icon={statusIcon(option.name)}>{option.name}</ChoiceChip>
              ))}
              {values.currentManagementStatus && !currentIsClosing && !statusOptions.some((s) => s.name === values.currentManagementStatus) && (
                <ChoiceChip selected onClick={() => undefined}>{values.currentManagementStatus} (valor heredado)</ChoiceChip>
              )}
            </OptionGroup>

            <Box className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
              <OptionGroup label="Prioridad (opcional)" source="analista" fill="grid grid-cols-3 gap-2">
                {(['Baja', 'Media', 'Alta'] as const).map((option) => (
                  <SquareChoice key={option} selected={values.priority === option} onClick={() => updateField('priority', values.priority === option ? '' : option)}><PriorityDot priority={option} />{option}</SquareChoice>
                ))}
              </OptionGroup>
              <OptionGroup label="Tipo de error" source="analista" fill="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
                {errorTypeOptions.map((option) => (
                  <ErrorTile key={option} selected={values.errorType === option} onClick={() => updateField('errorType', values.errorType === option ? '' : option)} label={option} />
                ))}
                {values.errorType && !errorTypeOptions.includes(values.errorType) && <ErrorTile selected onClick={() => updateField('errorType', '')} label={`${values.errorType} (heredado)`} />}
              </OptionGroup>
            </Box>

            <Box className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <LabeledInput source="analista" label="Ticket del proveedor (Helpdesk proveedor)" placeholder="Obligatorio para escalar al proveedor" value={values.providerTicket} onChange={(e) => updateField('providerTicket', e.target.value)} />
              <ReadOnly source="catalogo" label="Proveedor (según la aplicación)">{supportCase.operations?.providerName ?? 'Sin escalar al proveedor'}</ReadOnly>
              <LabeledInput select source="analista" label="Estado del caso (ESTADO CASO)" value={values.caseStatus} onChange={(e) => updateField('caseStatus', e.target.value)}
                slotProps={{ select: { SelectDisplayProps: { 'aria-label': 'Estado del caso (ESTADO CASO)' } } }}
                helperText="Lo gestiona N2. El ESTADO de Helpeople (SN1) se consulta en la sección A y no se edita.">
                <MenuItem value=""><em>Sin definir</em></MenuItem>
                {caseStatusOptions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </LabeledInput>
              <ReadOnly source="calculado" label="Fecha de última gestión (automática)">{formatDateTime(supportCase.dates?.lastManagedAt)}</ReadOnly>
              <ReadOnly source="calculado" label="Fecha de última respuesta del proveedor">{formatDateTime(supportCase.dates?.lastProviderResponseAt)}</ReadOnly>
            </Box>
            <ReadOnly source="analista" label="Última observación registrada">{supportCase.operations?.observations ?? 'Sin observaciones'}</ReadOnly>
            <Typography className="text-xs text-slate-500">
              Las observaciones se registran solo con «Agregar novedad» y se acumulan en la pestaña Historial: nunca reemplazan a las anteriores.
            </Typography>
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="C · Impacto y escalamiento" subtitle="Afectación al cliente, indisponibilidad y escalamiento a N3." icon={<TrendingUpIcon />}>
          <Box className="space-y-4">
            <Box className="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
              <TriStateButtons label="¿Afectó al cliente?" value={values.customerAffected} onChange={(v) => updateField('customerAffected', v)} />
              <TriStateButtons label="¿Causó indisponibilidad?" value={values.causedOutage} onChange={(v) => updateField('causedOutage', v)} />
            </Box>
            <LabeledInput
              source="analista" label="Minutos de indisponibilidad" placeholder={values.causedOutage === 'yes' ? 'Ej. 60' : 'Se habilita si causó indisponibilidad'} type="number"
              disabled={values.causedOutage !== 'yes'} slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={values.outageMinutes}
              onChange={(e) => updateField('outageMinutes', e.target.value)} error={Boolean(errors.outageMinutes)} helperText={errors.outageMinutes}
            />
            <Box className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <ReadOnly source="calculado" label="¿Se escaló a N3?">{n3 ? 'Sí' : 'No'}</ReadOnly>
              {n3 && <ReadOnly source="calculado" label="Fecha en que se escaló a SN3">{formatDateTime(supportCase.dates?.escalatedToN3At)}</ReadOnly>}
            </Box>
            <Typography className="text-xs text-slate-500">
              El escalamiento a N3 se registra con la acción «Escalar a N3» (fija la fecha y queda en el historial). Cambiar un indicador no borra fechas anteriores.
            </Typography>
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="D · Tiempos y solución" subtitle="Las fechas y el tiempo de solución los calcula el sistema; el resultado lo indicas tú." icon={<AccessTimeIcon />}>
          <Box className="space-y-4">
            <Box className="@container">
              <Box className="grid grid-cols-1 gap-3 @[34rem]:grid-cols-2 @[60rem]:grid-cols-4">
                <ReadOnly source="calculado" label="Primera respuesta por SN2">{supportCase.dates?.firstResponseByN2At ? formatDateTime(supportCase.dates.firstResponseByN2At) : 'Se registra con el primer cambio del analista asignado'}</ReadOnly>
                <ReadOnly source="calculado" label="Fecha de cierre">{formatDateTime(supportCase.dates?.closedAt)}</ReadOnly>
                <ReadOnly source="calculado" label="Tiempo de solución">{supportCase.results?.solutionMinutes === undefined ? 'Pendiente de información' : minutesLabel(supportCase.results.solutionMinutes)}</ReadOnly>
              </Box>
            </Box>
            <Box className="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
              <TriStateButtons label="¿Resultó en primera entrega?" value={values.resolvedOnFirstDelivery} onChange={(v) => updateField('resolvedOnFirstDelivery', v)} />
              <TriStateButtons label="¿Se realizó corrección?" value={values.correctionApplied} onChange={(v) => updateField('correctionApplied', v)} />
            </Box>
            <Typography className="text-xs text-slate-500">Si una fecha llegó solo con día (sin hora) se muestra así: no se le inventa una hora. Zona horaria: Bogotá.</Typography>
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="E · Clasificación de causa raíz" subtitle="Se exige al cerrar el caso. También puedes completarla con «Cerrar caso»." icon={<GpsFixedIcon />}>
          <Box className="space-y-4">
            <Box className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
              <Field source="analista" label="Causa raíz (del catálogo de la aplicación)">
                <Autocomplete
                  size="small" options={rootCauses} value={selectedCause} onChange={(_, option) => updateField('rootCauseId', option?.id ?? '')}
                  groupBy={(option) => option.group} getOptionLabel={(option) => `${option.code} · ${option.label}`} isOptionEqualToValue={(a, b) => a.id === b.id}
                  noOptionsText="No hay causas raíz para la aplicación de este caso."
                  renderInput={(params) => <TextField {...params} sx={fieldSx} placeholder="Busca por código o texto" error={Boolean(rootCauseError)} helperText={rootCauseError ?? undefined} slotProps={{ ...params.slotProps, htmlInput: { ...(params.slotProps?.htmlInput as object), 'aria-label': 'Causa raíz' } }} />}
                />
              </Field>
              <ReadOnly source="catalogo" label="Grupo de causa raíz (automático)">{selectedCause?.group ?? supportCase.rootCause?.group ?? 'Se completa al elegir la causa'}</ReadOnly>
            </Box>
            {!selectedCause && supportCase.rootCause?.description && (
              <Typography className="text-xs text-slate-600">Clasificación histórica pendiente de normalización (se conserva tal cual): «{supportCase.rootCause.group ? `${supportCase.rootCause.group} · ` : ''}{supportCase.rootCause.description}». Elige la causa del catálogo para normalizarla.</Typography>
            )}
            {!selectedCause && !supportCase.rootCause?.description && (
              <Typography className="text-xs text-slate-600">
                Clasificación pendiente.{rootCauses.length === 0 && !rootCauseError ? ' El catálogo vigente no tiene causas para la aplicación de este caso; solicita al administrador que la agregue. No se guardan valores libres.' : ''}
              </Typography>
            )}
          </Box>
        </CollapsibleSection>

        {children}
      </Box>

      <Box component="aside" className="min-w-0 space-y-4">
        <RecentActivityCard history={supportCase.history} onOpenHistory={() => onOpenHistory?.()} />

      </Box>

      <Box className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-line bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(30,64,175,0.06)] sm:-mx-8 sm:px-8 xl:col-span-2">
        {feedback && <Alert severity={feedback.startsWith('Cambios guardados') ? 'success' : feedback.startsWith('No hay cambios') ? 'info' : 'error'} role="status">{feedback}</Alert>}
        {hasErrors && <Alert severity="error" role="alert">{Object.values(errors).filter(Boolean).join(' ')}</Alert>}
        <Box className="flex justify-end gap-3">
          <Button type="button" variant="outlined" onClick={onCancel} sx={buttonSx}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={isSaving} color={justSaved ? 'success' : 'primary'} startIcon={isSaving ? <CircularProgress size={16} color="inherit" /> : justSaved ? <CheckCircleOutlineIcon /> : <SaveOutlinedIcon />} sx={{ ...buttonSx, ...(!justSaved && { background: 'linear-gradient(135deg,#2563eb,#3b82f6)' }) }}>{isSaving ? 'Guardando…' : justSaved ? 'Guardado' : 'Guardar gestión'}</Button>
        </Box>
      </Box>
    </Box>
  )
}

/** Value the user cannot edit: shown as text, not as a disabled input. */
function ReadOnly({ label, children, source }: { label: string; children: ReactNode; source?: FieldSource }) {
  return (
    <Box>
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}{source && <SourceTag source={source} />}</Typography>
      <Typography component="p" className="m-0 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{children}</Typography>
    </Box>
  )
}

/** Reached only with «Escalar al proveedor» (it needs the ticket); closing only with «Cerrar caso». */
const PROVIDER_STATUS = 'Escalado Al Proveedor'

const fieldSx = { '& .MuiOutlinedInput-root, &.MuiOutlinedInput-root': { borderRadius: '8px', backgroundColor: '#fff', fontSize: 14 } }
const buttonSx = { textTransform: 'none', fontWeight: 600, borderRadius: '8px', minWidth: 120, height: 40 } as const

/** Small label above the control, as in the reference design. */
function Field({ label, children, className, source }: { label: string; children: ReactNode; className?: string; source?: FieldSource }) {
  return (
    <Box className={className}>
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}{source && <SourceTag source={source} />}</Typography>
      {children}
    </Box>
  )
}

function LabeledInput({ label, className, source, ...props }: TextFieldProps & { label: string; source?: FieldSource }) {
  const { slotProps, ...rest } = props
  return (
    <Field label={label} className={className} source={source}>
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

const priorityColors: Record<CasePriority, string> = { Baja: 'bg-green-500', Media: 'bg-amber-400', Alta: 'bg-red-500' }
function PriorityDot({ priority }: { priority: CasePriority }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${priorityColors[priority]}`} />
}

function OptionGroup({ label, required, error, source, fill = 'flex flex-wrap items-center gap-2', children }: { label: string; required?: boolean; error?: string; source?: FieldSource; fill?: string; children: ReactNode }) {
  return (
    <Box role="group" aria-label={label}>
      <Typography component="p" className="mb-2 text-[13px] font-semibold text-slate-800">
        {label}{required && <span className="text-red-600"> *</span>}{source && <SourceTag source={source} />}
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
      className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        selected ? 'border-brand bg-tint text-brand shadow-card ring-1 ring-brand' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-tech hover:bg-tint/50'
      }`}
    >
      {icon}{children}
    </button>
  )
}

function SquareChoice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        selected ? 'border-brand bg-tint text-brand ring-1 ring-brand' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-tech'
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
      className={`flex h-[68px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-1 text-center text-xs font-medium leading-tight transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        selected ? 'border-brand bg-tint text-brand ring-1 ring-brand' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-tech'
      }`}
    >
      {errorIcon(label)}{label}
    </button>
  )
}

function TriStateButtons({ label, value, onChange, source = 'analista' }: { label: string; value: TriState; onChange: (value: TriState) => void; source?: FieldSource }) {
  const options: [TriState, string][] = [['yes', 'Sí'], ['no', 'No'], ['unknown', 'Sin registrar']]
  return (
    <Box role="group" aria-label={label} className="min-w-0">
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}<SourceTag source={source} /></Typography>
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
