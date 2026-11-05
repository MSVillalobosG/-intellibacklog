import { useCallback, type ReactNode } from 'react'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import LinkIcon from '@mui/icons-material/Link'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { Alert, Box, Button, CircularProgress, Paper, Typography } from '@mui/material'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import CaseManagementForm from '../components/CaseManagementForm'
import CaseSummary from '../components/CaseSummary'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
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

function CaseDetailPage() {
  const { caseId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { mode, user, can } = useAuth()
  const fetchCase = useCallback(() => casesRepository.getById(caseId ?? ''), [caseId])
  const { data: supportCase, loading, error: loadError, reload, setData } = useAsyncData(fetchCase)

  // Only the owner analyst can edit; everyone else sees the case read-only (RLS enforces this in the database too).
  const canEdit = mode === 'demo' || (can('cases.manage.own') && supportCase?.operations?.ownerId === user?.id)
  const backToList = `/${location.search}`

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
          <Paper variant="outlined" className="grid grid-cols-2 rounded-xl border-line shadow-card sm:grid-cols-3 xl:grid-cols-6 xl:divide-x xl:divide-slate-100">
            <StripItem icon={<StorageOutlinedIcon />} label="Aplicación">{supportCase.application ?? 'No disponible'}</StripItem>
            <StripItem icon={<LinkIcon />} label="Referencia del servicio">{supportCase.identifiers?.providerServiceNumber ?? 'No disponible'}</StripItem>
            <StripItem icon={<PersonOutlinedIcon />} label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? 'No disponible'}</StripItem>
            <StripItem icon={<WarningAmberIcon className="text-red-500" />} label="Prioridad">{supportCase.operations?.priority ?? 'Sin registrar'}</StripItem>
            <StripItem icon={null} label="Estado actual">
              <span className="inline-block rounded-full border border-brand bg-tint px-3 py-0.5 text-xs font-semibold text-brand">{supportCase.operations?.currentManagementStatus ?? supportCase.status}</span>
            </StripItem>
            <StripItem icon={<PersonOutlinedIcon />} label="Dueño del caso">{supportCase.operations?.owner ?? 'No disponible'}</StripItem>
          </Paper>
          {!canEdit && (
            <Alert severity="info">Estás en modo de consulta: solo el analista responsable puede modificar la gestión de este caso.</Alert>
          )}
          <fieldset disabled={!canEdit} className="m-0 min-w-0 border-0 p-0">
            <CaseManagementForm
              key={supportCase.id}
              supportCase={supportCase}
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
