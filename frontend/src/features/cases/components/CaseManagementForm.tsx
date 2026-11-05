import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import AccessTimeIcon from '@mui/icons-material/AccessTime'
import AppsIcon from '@mui/icons-material/Apps'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import CheckIcon from '@mui/icons-material/Check'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined'
import EditNoteIcon from '@mui/icons-material/EditNote'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GpsFixedIcon from '@mui/icons-material/GpsFixed'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import SearchIcon from '@mui/icons-material/Search'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import { Alert, Autocomplete, Box, Button, CircularProgress, TextField, Typography, type TextFieldProps } from '@mui/material'
import CollapsibleSection from './CollapsibleSection'
import IntelliAssistCard from './IntelliAssistCard'
import { formatDateTime } from '../data/caseDisplay'
import type { CaseCatalogs, RootCauseOption } from '../data/repositoryTypes'
import type { CasePriority, CaseManagementUpdate, SupportCase } from '../types/SupportCase'

type CaseManagementFormProps = {
  supportCase: SupportCase
  onSave: (updates: CaseManagementUpdate) => Promise<{ supportCase: SupportCase; changed: boolean } | undefined>
  catalogs?: CaseCatalogs
  loadRootCauses: () => Promise<RootCauseOption[]>
  /** Confirmation shown after a successful save; must start with "Cambios guardados". */
  savedMessage?: string
  /** Discards unsaved edits and leaves the form (the page navigates back to the inbox). */
  onCancel: () => void
  /** Extra read-only sections rendered at the end of the main column. */
  children?: ReactNode
}

type TriState = 'unknown' | 'yes' | 'no'
type FormValues = {
  currentManagementStatus: string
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
function CaseManagementForm({ supportCase, onSave, onCancel, children, catalogs, loadRootCauses, savedMessage = 'Cambios guardados en este navegador (demostración); no se enviaron a un servidor.' }: CaseManagementFormProps) {
  const [values, setValues] = useState(() => getInitialValues(supportCase))
  const [errors, setErrors] = useState<FormErrors>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const saving = useRef(false)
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
        errorType: optionalText(values.errorType),
        customerAffected: toBoolean(values.customerAffected),
        priority: toPriority(values.priority),
      },
      results: {
        causedOutage: toBoolean(values.causedOutage),
        outageMinutes: values.causedOutage === 'yes' && minutes ? Number(minutes) : undefined,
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
  const helpeopleStatus = supportCase.operations?.caseStatus
  const n3 = supportCase.operations?.escalatedToN3 === true

  return (
    <Box component="form" id={formId} onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,72fr)_minmax(320px,28fr)]">
      <Box className="min-w-0 space-y-4">
        <CollapsibleSection title="Gestión del caso" subtitle="Actualiza el estado y la clasificación. Las novedades y los escalamientos se registran con las acciones rápidas." icon={<EditNoteIcon />} collapsible={false}>
          <Box className="space-y-4">
            <OptionGroup label="Estado de gestión" fill="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] items-center gap-2">
              {currentIsClosing && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(values.currentManagementStatus)}>{values.currentManagementStatus}</ChoiceChip>}
              {statusOptions.filter((option) => !option.isClosing).map((option) => (
                <ChoiceChip key={option.name} selected={values.currentManagementStatus === option.name} onClick={() => updateField('currentManagementStatus', option.name)} icon={statusIcon(option.name)}>{option.name}</ChoiceChip>
              ))}
              {values.currentManagementStatus && !currentIsClosing && !statusOptions.some((s) => s.name === values.currentManagementStatus) && (
                <ChoiceChip selected onClick={() => undefined}>{values.currentManagementStatus} (valor heredado)</ChoiceChip>
              )}
            </OptionGroup>

            <Box className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
              <OptionGroup label="Prioridad (opcional)" fill="grid grid-cols-3 gap-2">
                {(['Baja', 'Media', 'Alta'] as const).map((option) => (
                  <SquareChoice key={option} selected={values.priority === option} onClick={() => updateField('priority', values.priority === option ? '' : option)}><PriorityDot priority={option} />{option}</SquareChoice>
                ))}
              </OptionGroup>
              <OptionGroup label="Tipo de error" fill="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
                {errorTypeOptions.map((option) => (
                  <ErrorTile key={option} selected={values.errorType === option} onClick={() => updateField('errorType', values.errorType === option ? '' : option)} label={option} />
                ))}
                {values.errorType && !errorTypeOptions.includes(values.errorType) && <ErrorTile selected onClick={() => updateField('errorType', '')} label={`${values.errorType} (heredado)`} />}
              </OptionGroup>
            </Box>

            <Box className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <LabeledInput label="Ticket del proveedor (Helpdesk proveedor)" placeholder="Obligatorio para escalar al proveedor" value={values.providerTicket} onChange={(e) => updateField('providerTicket', e.target.value)} />
              <ReadOnly label="Proveedor (según la aplicación)">{supportCase.operations?.providerName ?? 'Sin escalar al proveedor'}</ReadOnly>
              <ReadOnly label="Escalado a N3">{n3 ? `Sí · ${formatDateTime(supportCase.dates?.escalatedToN3At)}` : 'No'}</ReadOnly>
            </Box>
            <ReadOnly label="Estado en Helpeople (lo importa el sistema)">{helpeopleStatus ?? 'Sin importar todavía'}</ReadOnly>
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="Resultado y causa raíz" subtitle="Datos que se exigen al cerrar el caso. También puedes completarlos con «Cerrar caso»." icon={<GpsFixedIcon />}>
          <Box className="space-y-4">
            <Box className="grid grid-cols-1 items-end gap-4 md:grid-cols-2 xl:grid-cols-4">
              <TriStateButtons label="¿Afectó al cliente?" value={values.customerAffected} onChange={(v) => updateField('customerAffected', v)} />
              <TriStateButtons label="¿Resuelto en primera entrega?" value={values.resolvedOnFirstDelivery} onChange={(v) => updateField('resolvedOnFirstDelivery', v)} />
              <TriStateButtons label="¿Causó indisponibilidad?" value={values.causedOutage} onChange={(v) => updateField('causedOutage', v)} />
              <TriStateButtons label="¿Se realizó corrección?" value={values.correctionApplied} onChange={(v) => updateField('correctionApplied', v)} />
            </Box>
            {values.causedOutage === 'yes' && (
              <LabeledInput label="Minutos de indisponibilidad" placeholder="Ej. 60" type="number" slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={values.outageMinutes} onChange={(e) => updateField('outageMinutes', e.target.value)} error={Boolean(errors.outageMinutes)} helperText={errors.outageMinutes} className="md:max-w-xs" />
            )}
            <Box className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
              <Field label="Causa raíz (del catálogo de la aplicación)">
                <Autocomplete
                  size="small" options={rootCauses} value={selectedCause} onChange={(_, option) => updateField('rootCauseId', option?.id ?? '')}
                  groupBy={(option) => option.group} getOptionLabel={(option) => `${option.code} · ${option.label}`} isOptionEqualToValue={(a, b) => a.id === b.id}
                  noOptionsText="No hay causas raíz para la aplicación de este caso."
                  renderInput={(params) => <TextField {...params} sx={fieldSx} placeholder="Busca por código o texto" error={Boolean(rootCauseError)} helperText={rootCauseError ?? undefined} slotProps={{ ...params.slotProps, htmlInput: { ...(params.slotProps?.htmlInput as object), 'aria-label': 'Causa raíz' } }} />}
                />
              </Field>
              <ReadOnly label="Grupo de causa raíz (automático)">{selectedCause?.group ?? supportCase.rootCause?.group ?? 'Se completa al elegir la causa'}</ReadOnly>
            </Box>
            {!selectedCause && supportCase.rootCause?.description && (
              <Typography className="text-xs text-slate-600">Causa registrada sin enlazar al catálogo: «{supportCase.rootCause.description}». Elige la del catálogo para corregirla.</Typography>
            )}
          </Box>
        </CollapsibleSection>

        {children}
      </Box>

      <Box component="aside" className="min-w-0 space-y-4">
        <Box className="rounded-xl border border-line bg-white p-4 shadow-card">
          <Typography component="h3" className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-3 text-[17px] font-bold text-brand-dark"><DescriptionOutlinedIcon className="text-brand" />Resumen de gestión</Typography>
          <Box component="dl" className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-[13px]">
            <SummaryRow label="Número de solicitud">{supportCase.identifiers?.requestId ?? 'No disponible'}</SummaryRow>
            <SummaryRow label="Aplicación">{supportCase.application ?? 'No disponible'}</SummaryRow>
            <SummaryRow label="Estado de gestión">{values.currentManagementStatus ? <StatePill>{values.currentManagementStatus}</StatePill> : 'Sin registrar'}</SummaryRow>
            <SummaryRow label="Estado en Helpeople">{helpeopleStatus || 'Sin registrar'}</SummaryRow>
            <SummaryRow label="Prioridad">{toPriority(values.priority) ? <span className="inline-flex items-center gap-1.5"><PriorityDot priority={toPriority(values.priority)!} />{values.priority}</span> : 'Sin registrar'}</SummaryRow>
            <SummaryRow label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? 'No disponible'}</SummaryRow>
            <SummaryRow label="Dueño del caso">{supportCase.operations?.owner ?? 'Sin asignar'}</SummaryRow>
            <SummaryRow label="Fecha de última gestión"><span className="inline-flex items-center gap-1.5"><CalendarMonthOutlinedIcon sx={{ fontSize: 16 }} className="text-brand" />{formatDateTime(supportCase.dates?.lastManagedAt)}</span></SummaryRow>
            {supportCase.dates?.dueDate && <SummaryRow label="Fecha de vencimiento">{formatDateTime(supportCase.dates.dueDate)}</SummaryRow>}
          </Box>
          <Box className="mt-4 flex gap-3 rounded-lg bg-tint p-3">
            <LightbulbOutlinedIcon className="text-brand" />
            <Box>
              <Typography className="text-[13px] font-bold text-brand-dark">Siguiente paso</Typography>
              <Typography className="text-xs text-slate-600">{nextStep(values.currentManagementStatus, helpeopleStatus ?? '')}</Typography>
            </Box>
          </Box>
        </Box>

        <IntelliAssistCard />

        <CollapsibleSection title="Fechas y tiempos (calculados)" subtitle="Los fija el sistema; no se editan." icon={<CalendarMonthOutlinedIcon />}>
          <Box className="@container">
            <Box className="grid grid-cols-1 gap-3 @[34rem]:grid-cols-2 @[60rem]:grid-cols-4">
              <ReadOnly label="Recepción por SN2">{formatDateTime(supportCase.dates?.receivedByN2At)}</ReadOnly>
              <ReadOnly label="Primera respuesta por SN2">{formatDateTime(supportCase.dates?.firstResponseByN2At)}</ReadOnly>
              <ReadOnly label="Última gestión">{formatDateTime(supportCase.dates?.lastManagedAt)}</ReadOnly>
              <ReadOnly label="Última respuesta del proveedor">{formatDateTime(supportCase.dates?.lastProviderResponseAt)}</ReadOnly>
              <ReadOnly label="Escalado a N3">{formatDateTime(supportCase.dates?.escalatedToN3At)}</ReadOnly>
              <ReadOnly label="Cierre">{formatDateTime(supportCase.dates?.closedAt)}</ReadOnly>
              <ReadOnly label="Tiempo de solución">{supportCase.results?.solutionMinutes === undefined ? 'No disponible' : `${supportCase.results.solutionMinutes} min`}</ReadOnly>
            </Box>
          </Box>
        </CollapsibleSection>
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
function ReadOnly({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography component="p" className="mb-1.5 text-[13px] font-medium text-slate-600">{label}</Typography>
      <Typography component="p" className="m-0 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{children}</Typography>
    </Box>
  )
}

/** Orientation only; it never changes case data. Based on the selected statuses. */
function nextStep(managementStatus: string, caseStatus: string): string {
  const text = managementStatus.toLocaleLowerCase()
  if (caseStatus === 'Cerrada' || text === 'cerrada') return 'Verifica que el resultado y la causa raíz estén registrados antes de dar por terminada la gestión.'
  if (text.includes('pendiente')) return 'Haz seguimiento a la respuesta pendiente y registra la novedad cuando llegue.'
  if (text.includes('escalado')) return 'Haz seguimiento al escalamiento y registra la respuesta recibida.'
  if (!managementStatus) return 'Selecciona el estado de gestión y registra la novedad del caso.'
  return 'Registra el avance realizado y actualiza el estado según corresponda.'
}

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

const priorityColors: Record<CasePriority, string> = { Baja: 'bg-green-500', Media: 'bg-amber-400', Alta: 'bg-red-500' }
function PriorityDot({ priority }: { priority: CasePriority }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${priorityColors[priority]}`} />
}

function StatePill({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-full border border-brand bg-tint px-3 py-0.5 text-xs font-semibold text-brand">{children}</span>
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <Typography component="dt" className="text-[13px] text-slate-500">{label}</Typography>
      <Typography component="dd" className="m-0 break-words text-[13px] font-medium text-slate-900">{children}</Typography>
    </>
  )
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
