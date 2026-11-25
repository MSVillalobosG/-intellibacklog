import { useCallback, useEffect, useState } from 'react'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Paper, Tab, Tabs, Typography } from '@mui/material'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom'
import CaseActionsBar from '../components/CaseActionsBar'
import CaseManagementForm from '../components/CaseManagementForm'
import CaseRequestSection from '../components/CaseRequestSection'
import CaseHeaderCard from '../components/CaseHeaderCard'
import CaseSummary from '../components/CaseSummary'
import CaseTimeline from '../components/CaseTimeline'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import type { CaseAction } from '../data/repositoryTypes'
import { useAsyncData } from '../../../lib/useAsyncData'

const doneMessage: Record<CaseAction['type'], string> = {
  note: 'Novedad registrada en el historial.', provider_escalation: 'Caso escalado al proveedor.',
  provider_response: 'Respuesta del proveedor registrada.', n3: 'Caso escalado a N3.', close: 'Caso cerrado. El resultado quedó en el historial.',
  reopen: 'Caso reabierto. El motivo quedó en el historial.', reject: 'Caso rechazado.', void: 'Caso anulado. El motivo quedó en el historial.',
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
  const [dirty, setDirty] = useState(false)

  // Unsaved edits: ask before leaving through any link, the browser's back button, closing the tab or reloading.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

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

  async function handleAction(action: CaseAction) {
    if (!supportCase) return
    const result = await casesRepository.runAction(supportCase.id, action)
    if (!result) throw new Error('No se pudo aplicar la acción a este caso.')
    if (action.type === 'reject') { navigate('/rejected'); return }
    setData(result.supportCase)
    setNotice(doneMessage[action.type])
  }

  return (
    <Box className="w-full space-y-5">
      <Button component={Link} to={backToList} startIcon={<ArrowBackIcon />} className="-ml-2" sx={{ fontSize: 15, fontWeight: 600 }}>
        Volver a mis casos
      </Button>

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted"><CircularProgress size={22} />Cargando caso…</Box>
      ) : loadError ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{loadError}</Alert>
      ) : supportCase ? (
        <>
          <CaseHeaderCard supportCase={supportCase} closed={closed} />

          {!canEdit && <Alert severity="info">{readOnlyReason}</Alert>}
          {notice && <Alert severity="success" role="status" onClose={() => setNotice(null)}>{notice}</Alert>}

          <CaseActionsBar supportCase={supportCase} catalogs={catalogs} canEdit={canEdit} canReopen={can('cases.reopen')} canVoid={can('cases.void')} canReject={mode === 'supabase' && isOwner && !closed && supportCase.status !== 'Anulado'} onAction={handleAction} loadRootCauses={loadRootCauses} />

          <Tabs value={tab} onChange={(_, next: 'gestion' | 'historial') => setTab(next)} aria-label="Secciones del caso" sx={{ borderBottom: 1, borderColor: '#dce5f2', '& .MuiTab-root': { textTransform: 'none', fontWeight: 600, fontSize: 15, minHeight: 48 } }}>
            <Tab value="gestion" icon={<TuneOutlinedIcon />} iconPosition="start" label="Gestión" id="tab-gestion" aria-controls="panel-gestion" />
            <Tab value="historial" icon={<HistoryOutlinedIcon />} iconPosition="start" label={`Historial (${supportCase.history?.length ?? 0})`} id="tab-historial" aria-controls="panel-historial" />
          </Tabs>

          <Box role="tabpanel" id="panel-gestion" aria-labelledby="tab-gestion" hidden={tab !== 'gestion'} className="space-y-4">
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
                  // The form is rebuilt when the history grows, so the page (which stays mounted) shows the confirmation.
                  if (result?.changed) setNotice(mode === 'supabase' ? 'Cambios guardados en la base de datos; el historial quedó registrado.' : 'Cambios guardados en este navegador (demostración); el historial quedó registrado.')
                  return result
                }}
                onDirtyChange={setDirty}
                onOpenHistory={() => setTab('historial')}
                onCancel={() => navigate(backToList)}
                aboveMain={<CaseRequestSection supportCase={supportCase} closed={closed} />}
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
      <Dialog open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} aria-labelledby="leave-title">
        <DialogTitle id="leave-title">Tienes cambios sin guardar</DialogTitle>
        <DialogContent><DialogContentText>Si sales ahora, los cambios del formulario se perderán. Las novedades y acciones ya registradas no se ven afectadas.</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => blocker.reset?.()}>Seguir editando</Button>
          <Button color="error" onClick={() => blocker.proceed?.()}>Descartar y salir</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default CaseDetailPage
