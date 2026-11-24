import { useState, type ReactNode } from 'react'
import AccessTimeIcon from '@mui/icons-material/AccessTime'
import BoltOutlinedIcon from '@mui/icons-material/BoltOutlined'
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined'
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined'
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material'
import MailOutlineIcon from '@mui/icons-material/MailOutlined'
import { openCaseEmail } from '../data/caseEmail'
import { formatDateTime, minutesLabel } from '../data/caseDisplay'
import type { SupportCase } from '../types/SupportCase'
import { SlaBadge, StatusBadge } from './CaseBadges'

function Fact({ icon, label, tone = 'bg-tint text-brand', children }: { icon: ReactNode; label: string; tone?: string; children: ReactNode }) {
  return (
    <Box className="flex min-w-0 items-center gap-3 2xl:border-l 2xl:border-line 2xl:pl-5 2xl:first:border-l-0 2xl:first:pl-0">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone} [&_svg]:text-[22px]`} aria-hidden>{icon}</span>
      <Box className="min-w-0">
        <Typography component="dt" className="text-[12px] font-medium leading-tight text-slate-500">{label}</Typography>
        <Typography component="dd" className="m-0 mt-1 break-words text-[15px] font-bold leading-snug text-brand-dark">{children}</Typography>
      </Box>
    </Box>
  )
}

function StateLine({ label, children }: { label: string; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">{label}: {children}</span>
}

/**
 * What the analyst needs to see at a glance: the request, who has it, where it is in Helpeople, whether it meets the Helpeople SLA and what the system has
 * already recorded by itself. The rest of the request data is one click away in «Datos de la solicitud».
 */
function CaseHeaderCard({ supportCase, closed }: { supportCase: SupportCase; closed: boolean }) {
  const [abriendo, setAbriendo] = useState(false)
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null)
  async function abrirCorreo() {
    if (!supportCase.emailMsgPath) return
    setAbriendo(true); setErrorCorreo(null)
    try { await openCaseEmail(supportCase.emailMsgPath, supportCase.identifiers?.requestId) } catch (e) { setErrorCorreo(e instanceof Error ? e.message : 'No se pudo abrir el correo.') } finally { setAbriendo(false) }
  }
  const dates = supportCase.dates
  return (
    <Box className="overflow-hidden rounded-2xl border border-line bg-white shadow-card" aria-label="Resumen del caso">
      <Box className="flex flex-wrap items-center gap-4 border-b border-line bg-gradient-to-r from-tint via-white to-white px-5 py-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d4ed8] to-brand-tech text-white shadow-[0_4px_12px_rgba(37,99,235,0.35)] [&_svg]:text-[30px]" aria-hidden><SupportAgentOutlinedIcon /></span>
        <Typography component="h2" className="m-0 flex shrink-0 items-center gap-3 text-[22px] font-bold leading-tight text-brand-dark">
          Caso N.° <span className="rounded-xl bg-tint px-3 py-0.5 text-[28px] font-extrabold tracking-tight text-brand ring-1 ring-blue-200">{supportCase.identifiers?.requestId ?? supportCase.id}</span>
        </Typography>
        <span aria-hidden className="hidden h-12 w-px bg-line md:block" />
        <Box className="min-w-0 flex-1 basis-[280px]">
          <Typography className="text-[12px] font-semibold text-brand">ASUNTO DEL CASO</Typography>
          <Typography className="line-clamp-2 break-words text-[16px] font-semibold leading-snug text-brand-dark">{supportCase.subject ?? 'Sin asunto'}</Typography>
        </Box>
        {supportCase.emailMsgPath && (
          <Button variant="contained" onClick={abrirCorreo} disabled={abriendo} startIcon={abriendo ? <CircularProgress size={16} color="inherit" /> : <MailOutlineIcon />}
            sx={{ borderRadius: '12px', fontWeight: 700, px: 2.5, height: 44, boxShadow: '0 4px 12px rgba(37,99,235,0.3)' }}>
            Abrir correo original
          </Button>
        )}
        {(
          <Box className="flex items-center gap-3 rounded-2xl bg-white/70 px-4 py-2">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-tint to-[#dbe7ff] text-brand [&_svg]:text-[28px]" aria-hidden><LayersOutlinedIcon /></span>
            <Box>
              <Typography className="text-[13px] font-medium text-slate-600">Aplicación</Typography>
              <span className="mt-0.5 inline-block rounded-xl bg-tint px-4 py-1 text-[17px] font-extrabold tracking-wide text-brand-dark ring-1 ring-blue-200">{supportCase.application ?? 'No disponible'}</span>
            </Box>
          </Box>
        )}
      </Box>

      {errorCorreo && <Alert severity="error" className="mx-5 mt-3" onClose={() => setErrorCorreo(null)}>{errorCorreo}</Alert>}
      <Box component="dl" className="m-0 grid grid-cols-1 gap-x-5 gap-y-4 px-5 py-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <Fact icon={<PersonOutlineIcon />} label="DUEÑO DEL CASO">{supportCase.operations?.owner ?? 'Sin asignar'}</Fact>
        <Fact tone="bg-violet-50 text-violet-600" icon={<PersonOutlineIcon />} label="NOMBRE USUARIO">{supportCase.originalRequest?.affectedUser ?? 'No disponible'}</Fact>
        <Fact tone="bg-emerald-50 text-emerald-600" icon={<CalendarTodayOutlinedIcon />} label="Cumplimiento SLA"><SlaBadge status={supportCase.slaStatus} /></Fact>
        <Fact tone="bg-sky-50 text-sky-600" icon={<AccessTimeIcon />} label="FECHA DE ULTIMA GESTIÓN">{dates?.lastManagedAt ? formatDateTime(dates.lastManagedAt) : 'Sin gestión'}</Fact>
        <Fact tone="bg-amber-50 text-amber-500" icon={<BoltOutlinedIcon />} label="FECHA PRIMERA RESPUESTA SN2">{dates?.firstResponseByN2At ? formatDateTime(dates.firstResponseByN2At) : 'Se registra con el primer cambio del analista asignado'}</Fact>
        <Fact tone="bg-red-50 text-red-500" icon={<FlagOutlinedIcon />} label="Estado del caso (ESTADO CASO)"><StatusBadge label={supportCase.operations?.caseStatus} /></Fact>
      </Box>

      <Box className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-slate-50/70 px-5 py-3">
        <StateLine label="Estado actual de gestión"><StatusBadge label={supportCase.operations?.currentManagementStatus ?? supportCase.status} /></StateLine>
        <StateLine label="Estado de tu gestión"><StatusBadge label={supportCase.operations?.caseStatus} /></StateLine>
        <StateLine label="Estado Helpeople"><StatusBadge label={supportCase.sn1?.orderStatus} /></StateLine>
        <span className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
          <span><strong className="font-semibold text-slate-700">Fecha en que se escalo a SN3:</strong> {supportCase.operations?.escalatedToN3 ? formatDateTime(dates?.escalatedToN3At) : 'No'}</span>
          <span>
            <strong className="font-semibold text-slate-700">{closed ? 'FECHA CIERRE · TIEMPO SOLUCION' : 'FECHA ULTIMA RESPUESTA DEL PROVEEDOR'}:</strong>{' '}
            {closed
              ? `${dates?.closedAt ? formatDateTime(dates.closedAt) : 'Sin fecha'}${supportCase.results?.solutionMinutes === undefined ? '' : ` · ${minutesLabel(supportCase.results.solutionMinutes)}`}`
              : dates?.lastProviderResponseAt ? formatDateTime(dates.lastProviderResponseAt) : 'Sin respuesta'}
          </span>
        </span>
      </Box>
    </Box>
  )
}

export default CaseHeaderCard
