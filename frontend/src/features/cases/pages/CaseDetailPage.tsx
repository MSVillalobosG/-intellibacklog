import { useCallback, useState, type ReactNode } from 'react'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import LinkIcon from '@mui/icons-material/Link'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import SyncAltIcon from '@mui/icons-material/SyncAlt'
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { Alert, Box, Button, CircularProgress, Paper, Tab, Tabs, Typography } from '@mui/material'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import CaseActionsBar from '../components/CaseActionsBar'
import CaseManagementForm from '../components/CaseManagementForm'
import CaseSummary from '../components/CaseSummary'
import CaseTimeline from '../components/CaseTimeline'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import { DUE_LABELS, dueSemaphore, type DueSemaphore } from '../data/caseRules'
import type { CaseAction } from '../data/repositoryTypes'
import { useAsyncData } from '../../../lib/useAsyncData'

function StripItem({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <Box className="flex min-w-0 items-center gap-3 px-4 py-3">
      <span className="flex shrink-0 text-brand [&_svg]:text-[26px]">{icon}</span>
      <Box className="min-w-0">
        <Typography component="p" className="text-xs text-slate-500">{label}</Typography>
        <Typography component="div" className="break-words text-sm font-bold text-slate-900">{children}</Typography>
      </Box>
    </Box>
  )
}

const dueTone: Record<DueSemaphore, string> = {
  vencido: 'border-red-300 bg-red-50 text-red-700', hoy: 'border-amber-300 bg-amber-50 text-amber-800',
  dos_dias: 'border-yellow-300 bg-yellow-50 text-yellow-800', al_dia: 'border-green-300 bg-green-50 text-green-700',
  sin_fecha: 'border-slate-200 bg-slate-50 text-slate-600',
}

const doneMessage: Record<CaseAction['type'], string> = {
  note: 'Novedad registrada en el historial.', status: 'Estado de gestión actualizado.', provider_escalation: 'Caso escalado al proveedor.',
  provider_response: 'Respuesta del proveedor registrada.', n3: 'Caso escalado a N3.', close: 'Caso cerrado. El resultado quedó en el historial.',
  reopen: 'Caso reabierto. El motivo quedó en el historial.', void: 'Caso anulado. El motivo quedó en el historial.',
}

function CaseDetailPage() {
  const { caseId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { mode, user, can } = useAuth()
  const fetchCase = useCallback(() => casesRepository.getById(caseId ?? ''), [caseId])
  const { data: supportCase, loading, error: loadError, reload, setData } = useAsyncData(fetchCase)
  const fetchCatalogs = useCallback(() => casesRepository.getCatalogs(), [])
  const { data: catalogs } = useAsyncData(fetchCatalogs)
  const [tab, setTab] = useState<'gestion' | 'historial'>('gestion')
  const [notice, setNotice] = useState<string | null>(null)

  const applicationId = supportCase?.applicationId
  const applicationName = supportCase?.application
  const loadRootCauses = useCallback(() => casesRepository.getRootCauses({ id: applicationId, name: applicationName }), [applicationId, applicationName])

  const managementStatus = supportCase?.operations?.currentManagementStatus ?? ''
  const closed = catalogs?.managementStatuses.some((s) => s.name === managementStatus && s.isClosing) ?? false
  // The owner analyst edits while the case is open; leaders edit any case. RLS enforces the same rules in the database.
  const isOwner = can('cases.manage.own') && supportCase?.operations?.ownerId === user?.id
  const canEdit = mode === 'demo' || can('cases.manage.team') || (isOwner && !closed)
  const readOnlyReason = closed && !can('cases.manage.team') && mode !== 'demo'
    ? 'Este caso está cerrado: solo el líder puede reabrirlo.'
    : 'Estás en modo de consulta: solo el analista responsable puede modificar la gestión de este caso.'
  const backToList = `/${location.search}`
  const semaphore = dueSemaphore(supportCase?.dates?.dueDate, new Date(), closed)

  async function handleAction(action: CaseAction) {
    if (!supportCase) return
    const result = await casesRepository.runAction(supportCase.id, action)
    if (!result) throw new Error('No se pudo aplicar la acción a este caso.')
    setData(result.supportCase)
    setNotice(doneMessage[action.type])
  }

  return (
    <Box className="w-full space-y-5">
      <Button component={Link} to={backToList} startIcon={<ArrowBackIcon />} className="-ml-2 uppercase" sx={{ fontSize: 13 }}>
        Volver a mis casos
      </Button>

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted"><CircularProgress size={22} />Cargando caso…</Box>
      ) : loadError ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{loadError}</Alert>
      ) : supportCase ? (
        <>
          <Typography component="h2" className="text-2xl font-bold leading-tight text-brand-dark">
            {supportCase.identifiers?.requestId ?? supportCase.id} · {supportCase.subject ?? 'Sin asunto'}
          </Typography>
          <Paper variant="outlined" className="grid grid-cols-2 divide-slate-100 rounded-xl border-line shadow-card sm:grid-cols-3 xl:grid-cols-4 xl:[&>*]:border-b xl:[&>*]:border-slate-100">
            <StripItem icon={<StorageOutlinedIcon />} label="Aplicación">{supportCase.application ?? 'No disponible'}</StripItem>
            <StripItem icon={<LinkIcon />} label="Ticket del proveedor">{supportCase.identifiers?.providerServiceNumber ?? 'Sin ticket'}</StripItem>
            <StripItem icon={<PersonOutlinedIcon />} label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? 'No disponible'}</StripItem>
            <StripItem icon={<WarningAmberIcon className="text-red-500" />} label="Prioridad">{supportCase.operations?.priority ?? 'Sin registrar'}</StripItem>
            <StripItem icon={<SyncAltIcon />} label="Estado de gestión">
              <span className="inline-block rounded-full border border-brand bg-tint px-3 py-0.5 text-xs font-semibold text-brand">{managementStatus || supportCase.status}</span>
            </StripItem>
            <StripItem icon={<VerifiedOutlinedIcon />} label="Estado en Helpeople">{supportCase.operations?.caseStatus ?? 'Sin importar'}</StripItem>
            <StripItem icon={<EventOutlinedIcon />} label="Plazo">
              <span className={`inline-block rounded-full border px-3 py-0.5 text-xs font-semibold ${dueTone[semaphore]}`}>{DUE_LABELS[semaphore]}</span>
            </StripItem>
            <StripItem icon={<FlagOutlinedIcon />} label="Responsable">{supportCase.operations?.owner ?? 'Sin asignar'}</StripItem>
          </Paper>

          {!canEdit && <Alert severity="info">{readOnlyReason}</Alert>}
          {notice && <Alert severity="success" role="status" onClose={() => setNotice(null)}>{notice}</Alert>}

          <CaseActionsBar supportCase={supportCase} catalogs={catalogs} canEdit={canEdit} canReopen={can('cases.reopen')} canVoid={can('cases.void')} onAction={handleAction} loadRootCauses={loadRootCauses} />

          <Tabs value={tab} onChange={(_, next: 'gestion' | 'historial') => setTab(next)} aria-label="Secciones del caso">
            <Tab value="gestion" label="Gestión" id="tab-gestion" aria-controls="panel-gestion" />
            <Tab value="historial" label={`Historial (${supportCase.history?.length ?? 0})`} id="tab-historial" aria-controls="panel-historial" />
          </Tabs>

          <Box role="tabpanel" id="panel-gestion" aria-labelledby="tab-gestion" hidden={tab !== 'gestion'}>
            <fieldset disabled={!canEdit} className="m-0 min-w-0 border-0 p-0">
              <CaseManagementForm
                key={`${supportCase.id}-${supportCase.history?.length ?? 0}`}
                supportCase={supportCase}
                catalogs={catalogs}
                loadRootCauses={loadRootCauses}
                savedMessage={mode === 'supabase' ? 'Cambios guardados en la base de datos; el historial quedó registrado.' : undefined}
                onSave={async (updates) => {
                  const result = await casesRepository.updateOperations(supportCase.id, updates)
                  if (result) setData(result.supportCase)
                  return result
                }}
                onCancel={() => navigate(backToList)}
              >
                <CaseSummary supportCase={supportCase} />
              </CaseManagementForm>
            </fieldset>
          </Box>
          <Box role="tabpanel" id="panel-historial" aria-labelledby="tab-historial" hidden={tab !== 'historial'}>
            <CaseTimeline history={supportCase.history} storedLocally={mode === 'demo'} />
          </Box>
        </>
      ) : (
        <Paper variant="outlined" className="rounded-lg p-5 sm:p-6">
          <Typography component="h2" variant="h6" className="font-semibold text-slate-900">
            No se encontró el caso solicitado
          </Typography>
        </Paper>
      )}
    </Box>
  )
}

export default CaseDetailPage
