import { useRef, useState, type FormEvent } from 'react'
import IntelliAssistCard from './IntelliAssistCard'
import type { ReactNode } from 'react'
import AddIcon from '@mui/icons-material/Add'
import AccessTimeIcon from '@mui/icons-material/AccessTime'
import AppsIcon from '@mui/icons-material/Apps'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import CheckIcon from '@mui/icons-material/Check'
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined'
import EditNoteIcon from '@mui/icons-material/EditNote'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GpsFixedIcon from '@mui/icons-material/GpsFixed'
import HistoryIcon from '@mui/icons-material/History'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import SearchIcon from '@mui/icons-material/Search'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import SyncAltIcon from '@mui/icons-material/SyncAlt'
import {
  Alert,
  Box,
  CircularProgress,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Select,
  TextField,
  Tooltip,
  Typography,
  type TextFieldProps,
} from '@mui/material'
import CollapsibleSection from './CollapsibleSection'
import type {
  CasePriority,
  CaseDateValue,
  CaseHistoryEvent,
  CaseId,
  CaseManagementUpdate,
  SupportCase,
} from '../types/SupportCase'
import {
  addSessionManagementStatus,
  addSessionErrorType,
  CASE_STATUS_OPTIONS,
  getErrorTypeOptions,
  getManagementStatusOptions,
  ROOT_CAUSE_GROUP_OPTIONS,
} from '../data/caseManagementCatalogs'

type CaseManagementFormProps = {
  supportCase: SupportCase
  onSave: (updates: CaseManagementUpdate) => Promise<{ supportCase: SupportCase; changed: boolean } | undefined>
  /** Confirmation shown after a successful save; must start with "Cambios guardados". */
  savedMessage?: string
  /** Discards unsaved edits and leaves the form (the page navigates back to the inbox). */
  onCancel: () => void
  /** Extra read-only sections rendered at the end of the main column. */
  children?: ReactNode
}

type TriState = 'unknown' | 'yes' | 'no'
type FormValues = {
  owner: string
  providerName: string
  currentManagementStatus: string
  caseStatus: string
  errorType: string
  observations: string
  customerAffected: TriState
  escalatedToN3: TriState
  priority: string
  escalatedToN3At: string
  lastManagedAt: string
  lastProviderResponseAt: string
  receivedByN2At: string
  firstResponseByN2At: string
  closedAt: string
  solutionMinutes: string
  outageMinutes: string
  resolvedOnFirstDelivery: TriState
  causedOutage: TriState
  correctionApplied: TriState
  rootCauseGroup: string
  rootCauseDescription: string
}

type FormErrors = Partial<Record<keyof FormValues, string>>

function triState(value: boolean | undefined): TriState {
  if (value === undefined) return 'unknown'
  return value ? 'yes' : 'no'
}

function dateInput(value?: CaseDateValue): string {
  return value?.includes('T') ? value.slice(0, 16) : value ?? ''
}

function getInitialValues(supportCase: SupportCase): FormValues {
  const { operations, dates, results, rootCause } = supportCase
  return {
    owner: operations?.owner ?? '',
    providerName: operations?.providerName ?? '',
    currentManagementStatus: operations?.currentManagementStatus ?? '',
    caseStatus: operations?.caseStatus ?? '',
    errorType: operations?.errorType ?? '',
    observations: operations?.observations ?? '',
    customerAffected: triState(operations?.customerAffected),
    escalatedToN3: triState(operations?.escalatedToN3),
    priority: operations?.priority ?? '',
    escalatedToN3At: dateInput(dates?.escalatedToN3At),
    lastManagedAt: dateInput(dates?.lastManagedAt),
    lastProviderResponseAt: dateInput(dates?.lastProviderResponseAt),
    receivedByN2At: dateInput(dates?.receivedByN2At),
    firstResponseByN2At: dateInput(dates?.firstResponseByN2At),
    closedAt: dateInput(dates?.closedAt),
    solutionMinutes: results?.solutionMinutes?.toString() ?? '',
    outageMinutes: results?.outageMinutes?.toString() ?? '',
    resolvedOnFirstDelivery: triState(results?.resolvedOnFirstDelivery),
    causedOutage: triState(results?.causedOutage),
    correctionApplied: triState(results?.correctionApplied),
    rootCauseGroup: rootCause?.group ?? '',
    rootCauseDescription: rootCause?.description ?? '',
  }
}

function dateForSave(input: string, original?: CaseDateValue): CaseDateValue | undefined {
  if (!input) return undefined
  if (!original?.includes('T')) return input as CaseDateValue
  return `${input}${original.slice(16)}` as CaseDateValue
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
  if (value === 'Alta' || value === 'Media' || value === 'Baja') return value
  return undefined
}

function isCaseStatusOption(value: string): value is (typeof CASE_STATUS_OPTIONS)[number] {
  return CASE_STATUS_OPTIONS.some((option) => option === value)
}

function optionalText(value: string): string | undefined {
  return value.trim() || undefined
}

function CaseManagementForm({ supportCase, onSave, onCancel, children, savedMessage = 'Cambios guardados en este navegador (demostración); no se enviaron a un servidor.' }: CaseManagementFormProps) {
  const caseId: CaseId = supportCase.id
  const [values, setValues] = useState(() => getInitialValues(supportCase))
  const [errors, setErrors] = useState<FormErrors>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const saving = useRef(false)
  const [isSaving, setIsSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [managementStatusOptions, setManagementStatusOptions] = useState(getManagementStatusOptions)
  const [errorTypeOptions, setErrorTypeOptions] = useState(getErrorTypeOptions)
  const [addOptionKind, setAddOptionKind] = useState<'managementStatus' | 'errorType' | null>(null)

  function updateField(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFeedback(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const nextErrors: FormErrors = {
      currentManagementStatus: values.currentManagementStatus.trim() ? undefined : 'Selecciona el estado actual de gestión.',
      caseStatus: values.caseStatus.trim() ? undefined : 'Selecciona el estado del caso.',
    }

    for (const field of ['solutionMinutes', 'outageMinutes'] as const) {
      const value = values[field].trim()
      if (value && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        nextErrors[field] = 'Ingresa un número de minutos igual o mayor que cero.'
      }
    }
    setErrors(nextErrors)
    if (Object.values(nextErrors).some(Boolean)) {
      setFeedback(null)
      return
    }

    const updates: CaseManagementUpdate = {
      operations: {
        providerName: optionalText(values.providerName),
        currentManagementStatus: values.currentManagementStatus.trim(),
        caseStatus: values.caseStatus.trim(),
        errorType: optionalText(values.errorType),
        observations: optionalText(values.observations),
        customerAffected: toBoolean(values.customerAffected),
        escalatedToN3: toBoolean(values.escalatedToN3),
        priority: toPriority(values.priority),
      },
      dates: {
        escalatedToN3At: values.escalatedToN3 === 'no' ? undefined : dateForSave(values.escalatedToN3At, supportCase.dates?.escalatedToN3At),
        lastProviderResponseAt: dateForSave(values.lastProviderResponseAt, supportCase.dates?.lastProviderResponseAt),
        receivedByN2At: dateForSave(values.receivedByN2At, supportCase.dates?.receivedByN2At),
        firstResponseByN2At: dateForSave(values.firstResponseByN2At, supportCase.dates?.firstResponseByN2At),
      },
      results: {
        solutionMinutes: values.solutionMinutes.trim() ? Number(values.solutionMinutes) : undefined,
        outageMinutes: values.outageMinutes.trim() ? Number(values.outageMinutes) : undefined,
        resolvedOnFirstDelivery: toBoolean(values.resolvedOnFirstDelivery),
        causedOutage: toBoolean(values.causedOutage),
        correctionApplied: toBoolean(values.correctionApplied),
      },
      rootCause: {
        group: optionalText(values.rootCauseGroup),
        description: optionalText(values.rootCauseDescription),
      },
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
      setValues((current) => ({
        ...current,
        escalatedToN3At: dateInput(result.supportCase.dates?.escalatedToN3At),
      }))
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

  function handleAddCatalogOption(value: string): boolean {
    if (addOptionKind === 'managementStatus') {
      if (!addSessionManagementStatus(value)) return false
      setManagementStatusOptions(getManagementStatusOptions())
      updateField('currentManagementStatus', value.trim())
      return true
    }
    if (!addSessionErrorType(value)) return false
    setErrorTypeOptions(getErrorTypeOptions())
    updateField('errorType', value.trim())
    return true
  }

  const legacyManagementStatus = values.currentManagementStatus && !managementStatusOptions.includes(values.currentManagementStatus)
    ? values.currentManagementStatus : null
  const legacyCaseStatus = values.caseStatus && !isCaseStatusOption(values.caseStatus) ? values.caseStatus : null
  const legacyErrorType = values.errorType && !errorTypeOptions.includes(values.errorType)
    ? values.errorType : null

  const formId = `case-form-${caseId}`
  const hasErrors = Object.values(errors).some(Boolean)
  const events = [...(supportCase.history ?? [])].reverse()
  const rootGroupOptions: string[] = [...ROOT_CAUSE_GROUP_OPTIONS]
  if (values.rootCauseGroup && !rootGroupOptions.includes(values.rootCauseGroup)) rootGroupOptions.push(values.rootCauseGroup)

  return (
    <Box component="form" id={formId} onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,72fr)_minmax(320px,28fr)]">
      <Box className="min-w-0 space-y-4">
        <CollapsibleSection title="Gestión del caso" subtitle="Actualiza el estado, registra tus avances y documenta la gestión del caso." icon={<EditNoteIcon />} collapsible={false}>
          <Box className="space-y-4">
            <OptionGroup label="Estado de gestión" required error={errors.currentManagementStatus} fill="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] items-center gap-2">
              {legacyManagementStatus && <ChoiceChip selected onClick={() => undefined} icon={statusIcon(legacyManagementStatus)}>{legacyManagementStatus} (valor heredado)</ChoiceChip>}
              {managementStatusOptions.map((option) => (
                <ChoiceChip key={option} selected={values.currentManagementStatus === option} onClick={() => updateField('currentManagementStatus', option)} icon={statusIcon(option)}>{option}</ChoiceChip>
              ))}
              <AddOptionButton label="Agregar estado actual de gestión" onClick={() => setAddOptionKind('managementStatus')} />
            </OptionGroup>

            <OptionGroup label="Estado del caso" required error={errors.caseStatus} fill="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
              {legacyCaseStatus && <ChoiceChip selected onClick={() => undefined}>{legacyCaseStatus} (valor heredado)</ChoiceChip>}
              {CASE_STATUS_OPTIONS.map((option) => (
                <ChoiceChip key={option} selected={values.caseStatus === option} onClick={() => updateField('caseStatus', option)}>{option}</ChoiceChip>
              ))}
            </OptionGroup>

            <Box className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
              <OptionGroup label="Prioridad (opcional)" fill="grid grid-cols-3 gap-2">
                {(['Baja', 'Media', 'Alta'] as const).map((option) => (
                  <SquareChoice key={option} selected={values.priority === option} onClick={() => updateField('priority', values.priority === option ? '' : option)}><PriorityDot priority={option} />{option}</SquareChoice>
                ))}
                {values.priority && !['Alta', 'Media', 'Baja'].includes(values.priority) && <SquareChoice selected onClick={() => updateField('priority', '')}>{values.priority} (heredado)</SquareChoice>}
              </OptionGroup>
              <OptionGroup label="Tipo de error (opcional)" fill="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
                {legacyErrorType && <ErrorTile selected onClick={() => updateField('errorType', '')} label={`${legacyErrorType} (heredado)`} />}
                {errorTypeOptions.map((option) => (
                  <ErrorTile key={option} selected={values.errorType === option} onClick={() => updateField('errorType', values.errorType === option ? '' : option)} label={option} />
                ))}
                <button type="button" onClick={() => setAddOptionKind('errorType')} aria-label="Agregar tipo de error" className="flex h-[68px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-brand-tech bg-white text-xs font-medium text-brand hover:bg-tint">
                  <AddIcon fontSize="small" />Agregar
                </button>
              </OptionGroup>
            </Box>

            <Box>
              <LabeledInput label="Novedad de gestión (opcional)" placeholder="Describe qué revisaste, qué encontraste y cuál es el siguiente paso..." value={values.observations} onChange={(e) => updateField('observations', e.target.value)} multiline minRows={3} slotProps={{ htmlInput: { maxLength: OBSERVATIONS_MAX } }} />
              <Box className="mt-1 flex justify-between gap-3 text-xs text-slate-500">
                <span>Incluye la información relevante para la trazabilidad del caso.</span>
                <span aria-live="polite">{values.observations.length}/{OBSERVATIONS_MAX}</span>
              </Box>
            </Box>

            <Box className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[1.15fr_1fr_1fr]">
              <TriStateButtons label="¿Afectó al cliente?" value={values.customerAffected} onChange={(v) => updateField('customerAffected', v)} />
              <TriStateButtons label="¿Se escaló a N3?" value={values.escalatedToN3} onChange={(v) => updateField('escalatedToN3', v)} />
              <LabeledInput label="Fecha en que se escaló a N3 (opcional)" disabled={values.escalatedToN3 === 'no'} type={supportCase.dates?.escalatedToN3At?.includes('T') ? 'datetime-local' : 'date'} value={values.escalatedToN3At} onChange={(e) => updateField('escalatedToN3At', e.target.value)} />
            </Box>
            <LabeledInput label="Nombre del proveedor (opcional)" placeholder="Proveedor que atiende el caso" value={values.providerName} onChange={(e) => updateField('providerName', e.target.value)} className="md:max-w-sm" />
          </Box>
        </CollapsibleSection>

        <CollapsibleSection title="Resultado y causa raíz" subtitle="Indica el resultado de la gestión y la causa raíz identificada." icon={<GpsFixedIcon />}>
          <Box className="space-y-4">
            <Box className="grid grid-cols-1 items-end gap-4 md:grid-cols-2 xl:grid-cols-4">
              <TriStateButtons label="¿Resuelto en primera entrega?" value={values.resolvedOnFirstDelivery} onChange={(v) => updateField('resolvedOnFirstDelivery', v)} />
              <TriStateButtons label="¿Causó indisponibilidad?" value={values.causedOutage} onChange={(v) => updateField('causedOutage', v)} />
              <TriStateButtons label="¿Se realizó corrección?" value={values.correctionApplied} onChange={(v) => updateField('correctionApplied', v)} />
              <Field label="Grupo de causa raíz (opcional)">
                <Select size="small" fullWidth displayEmpty value={values.rootCauseGroup} onChange={(e) => updateField('rootCauseGroup', e.target.value)} inputProps={{ 'aria-label': 'Grupo de causa raíz' }} sx={fieldSx} renderValue={(v) => v || <span className="text-slate-400">Selecciona un grupo</span>}>
                  <MenuItem value=""><em>Sin registrar</em></MenuItem>
                  {rootGroupOptions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                </Select>
              </Field>
            </Box>
            <Box>
              <LabeledInput label="Causa raíz (opcional)" placeholder="Describe la causa raíz identificada..." value={values.rootCauseDescription} onChange={(e) => updateField('rootCauseDescription', e.target.value)} multiline minRows={2} slotProps={{ htmlInput: { maxLength: ROOT_CAUSE_MAX } }} />
              <Box className="mt-1 text-right text-xs text-slate-500" aria-live="polite">{values.rootCauseDescription.length}/{ROOT_CAUSE_MAX}</Box>
            </Box>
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
            <SummaryRow label="Estado del caso">{values.caseStatus || 'Sin registrar'}</SummaryRow>
            <SummaryRow label="Prioridad">{toPriority(values.priority) ? <span className="inline-flex items-center gap-1.5"><PriorityDot priority={toPriority(values.priority)!} />{values.priority}</span> : 'Sin registrar'}</SummaryRow>
            <SummaryRow label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? 'No disponible'}</SummaryRow>
            <SummaryRow label="Dueño del caso">{supportCase.operations?.owner ?? 'No disponible'}</SummaryRow>
            <SummaryRow label="Fecha de última gestión"><span className="inline-flex items-center gap-1.5"><CalendarMonthOutlinedIcon sx={{ fontSize: 16 }} className="text-brand" />{formatDateTime(supportCase.dates?.lastManagedAt)}</span></SummaryRow>
            {supportCase.dates?.dueDate && <SummaryRow label="Fecha de vencimiento">{formatDateTime(supportCase.dates.dueDate)}</SummaryRow>}
          </Box>
          <Box className="mt-4 flex gap-3 rounded-lg bg-tint p-3">
            <LightbulbOutlinedIcon className="text-brand" />
            <Box>
              <Typography className="text-[13px] font-bold text-brand-dark">Siguiente paso</Typography>
              <Typography className="text-xs text-slate-600">{nextStep(values.currentManagementStatus, values.caseStatus)}</Typography>
            </Box>
          </Box>
        </Box>

        <IntelliAssistCard />

        <CollapsibleSection title="Fechas y tiempos operativos" subtitle="Fechas clave y tiempos de atención del caso." icon={<CalendarMonthOutlinedIcon />}>
          <Box className="@container">
          <Box className="grid grid-cols-1 gap-3 @[34rem]:grid-cols-2 @[60rem]:grid-cols-4">
            <LabeledInput label="Fecha de última gestión (automática)" disabled value={formatDateTime(supportCase.dates?.lastManagedAt).replace('No disponible', 'Sin registrar')} />
            <DateField label="Fecha última respuesta del proveedor" field="lastProviderResponseAt" value={values.lastProviderResponseAt} original={supportCase.dates?.lastProviderResponseAt} onChange={updateField} />
            <DateField label="Fecha de recepción por SN2" field="receivedByN2At" value={values.receivedByN2At} original={supportCase.dates?.receivedByN2At} onChange={updateField} />
            <DateField label="Fecha de primera respuesta por SN2" field="firstResponseByN2At" value={values.firstResponseByN2At} original={supportCase.dates?.firstResponseByN2At} onChange={updateField} />
            <LabeledInput label="Fecha de cierre (automática al cerrar)" disabled value={formatDateTime(supportCase.dates?.closedAt).replace('No disponible', 'Sin registrar')} />
            <LabeledInput label="Tiempo de solución (min)" placeholder="Ej. 120" type="number" slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={values.solutionMinutes} onChange={(e) => updateField('solutionMinutes', e.target.value)} error={Boolean(errors.solutionMinutes)} helperText={errors.solutionMinutes} />
            <LabeledInput label="Indisponibilidad (min)" placeholder="Ej. 60" type="number" slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={values.outageMinutes} onChange={(e) => updateField('outageMinutes', e.target.value)} error={Boolean(errors.outageMinutes)} helperText={errors.outageMinutes} />
          </Box>
          </Box>
        </CollapsibleSection>

        <Box className="rounded-xl border border-line bg-white p-4 shadow-card">
          <Box className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <Typography component="h3" className="flex items-center gap-2 whitespace-nowrap text-[17px] font-bold text-brand-dark"><HistoryIcon className="text-brand" />Actividad del caso</Typography>
            <span title="El historial se guarda solo en este navegador; no es una auditoría centralizada." className="whitespace-nowrap rounded bg-tint px-2 py-0.5 text-[11px] font-medium text-brand">Demostración · almacenamiento local</span>
          </Box>
          {events.length === 0 ? (
            <Typography className="text-[13px] text-slate-500">Este caso aún no tiene eventos registrados. Cada cambio guardado quedará aquí con su fecha, responsable y valores anterior y nuevo.</Typography>
          ) : (
            <ol className="m-0 list-none p-0">
              {events.map((event) => (
                <li key={event.id} className="relative min-h-9 pb-5 pl-10 last:pb-0 before:absolute before:left-[13px] before:top-8 before:bottom-1 before:w-px before:bg-line last:before:hidden">
                  <span className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full [&_svg]:text-base ${eventVisual(event).tone}`}>{eventVisual(event).icon}</span>
                  <Typography className="text-[13px] font-bold text-slate-900">{event.title}</Typography>
                  <Typography className="text-xs text-slate-500">{formatDateTime(event.at).replace(' ', ' · ')}</Typography>
                  <Typography className="flex items-center gap-1 text-xs text-slate-600"><PersonOutlinedIcon sx={{ fontSize: 14 }} />Responsable: {event.actor}</Typography>
                  {event.changes?.map((change) => (
                    <Typography key={change.field} className="break-words text-xs text-slate-700">Cambio: {change.from} → {change.to}</Typography>
                  ))}
                  {event.note && <Typography className="whitespace-pre-wrap break-words text-xs text-slate-700">Novedad: {event.note}</Typography>}
                </li>
              ))}
            </ol>
          )}
        </Box>
      </Box>

      <Box className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t border-line bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(30,64,175,0.06)] sm:-mx-8 sm:px-8 xl:col-span-2">
        {feedback && <Alert severity={feedback.startsWith('Cambios guardados') ? 'success' : feedback.startsWith('No hay cambios') ? 'info' : 'error'} role="status">{feedback}</Alert>}
        {hasErrors && <Alert severity="error" role="alert">{Object.values(errors).filter(Boolean).join(' ')}</Alert>}
        <Box className="flex justify-end gap-3">
          <Button type="button" variant="outlined" onClick={onCancel} sx={buttonSx}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={isSaving} color={justSaved ? 'success' : 'primary'} startIcon={isSaving ? <CircularProgress size={16} color="inherit" /> : justSaved ? <CheckCircleOutlineIcon /> : <SaveOutlinedIcon />} sx={{ ...buttonSx, ...(!justSaved && { background: 'linear-gradient(135deg,#2563eb,#3b82f6)' }) }}>{isSaving ? 'Guardando…' : justSaved ? 'Guardado' : 'Guardar gestión'}</Button>
        </Box>
      </Box>

      <AddCatalogOptionDialog
        open={addOptionKind !== null}
        title={addOptionKind === 'managementStatus' ? 'Agregar estado de gestión' : 'Agregar tipo de error'}
        label={addOptionKind === 'managementStatus' ? 'Nuevo estado de gestión' : 'Nuevo tipo de error'}
        onClose={() => setAddOptionKind(null)}
        onAdd={handleAddCatalogOption}
      />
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

const OBSERVATIONS_MAX = 1000
const ROOT_CAUSE_MAX = 500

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

type DateFieldKey = Extract<keyof FormValues, 'lastManagedAt' | 'lastProviderResponseAt' | 'receivedByN2At' | 'firstResponseByN2At' | 'closedAt'>
function DateField({ label, field, value, original, onChange }: { label: string; field: DateFieldKey; value: string; original?: CaseDateValue; onChange: (field: keyof FormValues, value: string) => void }) {
  return <LabeledInput label={label} type={original?.includes('T') ? 'datetime-local' : 'date'} value={value} onChange={(e) => onChange(field, e.target.value)} />
}

/** Icon and color by event type, derived from the recorded field. */
function eventVisual(event: CaseHistoryEvent): { icon: ReactNode; tone: string } {
  if (event.note) return { icon: <ChatBubbleOutlineIcon />, tone: 'bg-tint text-brand' }
  const field = event.changes?.[0]?.field ?? ''
  if (field === 'priority') return { icon: <FlagOutlinedIcon />, tone: 'bg-amber-50 text-warn' }
  if (field === 'escalatedToN3' || field === 'escalatedToN3At') return { icon: <TrendingUpIcon />, tone: 'bg-violet-50 text-ai' }
  if (field === 'closedAt' || event.changes?.[0]?.to === 'Cerrada') return { icon: <CheckCircleOutlineIcon />, tone: 'bg-green-50 text-ok' }
  if (field.endsWith('At')) return { icon: <CalendarMonthOutlinedIcon />, tone: 'bg-tint text-brand' }
  if (field === 'group' || field === 'description') return { icon: <GpsFixedIcon />, tone: 'bg-tint text-brand' }
  return { icon: <SyncAltIcon />, tone: 'bg-tint text-brand' }
}

function formatDateTime(value?: string): string {
  if (!value) return 'No disponible'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const day = date.toLocaleDateString('es-CO')
  return value.includes('T') ? `${day} ${date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}` : day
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

function AddOptionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Tooltip title={label}>
      <button type="button" aria-label={label} onClick={onClick} className="inline-flex h-10 w-10 cursor-pointer items-center justify-center justify-self-start rounded-full border border-dashed border-brand-tech bg-white text-brand transition-colors hover:bg-tint">
        <AddIcon fontSize="small" />
      </button>
    </Tooltip>
  )
}

type AddCatalogOptionDialogProps = { open: boolean; title: string; label: string; onClose: () => void; onAdd: (value: string) => boolean }
function AddCatalogOptionDialog({ open, title, label, onClose, onAdd }: AddCatalogOptionDialogProps) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleClose() {
    setValue('')
    setError(null)
    onClose()
  }

  function handleAdd() {
    if (!value.trim()) {
      setError('Escribe un valor antes de agregarlo.')
      return
    }
    if (!onAdd(value)) {
      setError('Ese valor ya está disponible.')
      return
    }
    handleClose()
  }

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="xs" aria-labelledby="add-catalog-option-title">
      <DialogTitle id="add-catalog-option-title">{title}</DialogTitle>
      <DialogContent>
        <TextField autoFocus fullWidth margin="dense" label={label} value={value} onChange={(e) => { setValue(e.target.value); setError(null) }} error={Boolean(error)} helperText={error ?? 'Solo estará disponible durante esta sesión.'} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd() } }} />
      </DialogContent>
      <DialogActions>
        <Button type="button" onClick={handleClose}>Cancelar</Button>
        <Button type="button" variant="contained" onClick={handleAdd}>Agregar</Button>
      </DialogActions>
    </Dialog>
  )
}

export default CaseManagementForm
