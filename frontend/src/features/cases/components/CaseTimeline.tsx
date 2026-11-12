import { useState, type ReactNode } from 'react'
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GpsFixedIcon from '@mui/icons-material/GpsFixed'
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined'
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import ReplayIcon from '@mui/icons-material/Replay'
import SyncAltIcon from '@mui/icons-material/SyncAlt'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { Box, FormControl, InputLabel, MenuItem, Select, Typography } from '@mui/material'
import { formatDateTime } from '../data/caseDisplay'
import { ACTIVITY_TYPES, activityTypeOf } from '../data/repositoryTypes'
import type { CaseHistoryEvent } from '../types/SupportCase'

type Kind = { label: string; icon: ReactNode; tone: string }
const TINT = 'bg-tint text-brand'

/** What each event type means for the analyst. Types come from case_audit_log; nothing here is synthesized. */
const KINDS: Record<string, Kind> = {
  CASE_CREATED: { label: 'Recepción del caso', icon: <InboxOutlinedIcon />, tone: TINT },
  ASSIGNED: { label: 'Asignación', icon: <PersonOutlinedIcon />, tone: TINT },
  REASSIGNED: { label: 'Reasignación', icon: <PersonOutlinedIcon />, tone: 'bg-amber-50 text-warn' },
  NOVELTY: { label: 'Nota de seguimiento', icon: <ChatBubbleOutlineIcon />, tone: TINT },
  STATUS_CHANGED: { label: 'Cambio de estado', icon: <SyncAltIcon />, tone: TINT },
  PROVIDER_ESCALATED: { label: 'Escalamiento al proveedor', icon: <UploadFileOutlinedIcon />, tone: 'bg-violet-50 text-ai' },
  PROVIDER_RESPONSE: { label: 'Respuesta del proveedor', icon: <MarkEmailReadOutlinedIcon />, tone: 'bg-violet-50 text-ai' },
  ESCALATED: { label: 'Escalamiento a N3', icon: <TrendingUpIcon />, tone: 'bg-violet-50 text-ai' },
  ROOT_CAUSE_UPDATED: { label: 'Clasificación de causa raíz', icon: <GpsFixedIcon />, tone: TINT },
  CASE_CLOSED: { label: 'Resolución y cierre', icon: <CheckCircleOutlineIcon />, tone: 'bg-green-50 text-ok' },
  CASE_REOPENED: { label: 'Reapertura', icon: <ReplayIcon />, tone: 'bg-amber-50 text-warn' },
  CASE_VOIDED: { label: 'Anulación', icon: <BlockOutlinedIcon />, tone: 'bg-slate-100 text-slate-600' },
  PRIORITY_CHANGED: { label: 'Cambio de prioridad', icon: <FlagOutlinedIcon />, tone: 'bg-amber-50 text-warn' },
  DATES_UPDATED: { label: 'Cambio de fechas', icon: <CalendarMonthOutlinedIcon />, tone: TINT },
  RESULT_UPDATED: { label: 'Resultado actualizado', icon: <SyncAltIcon />, tone: TINT },
  IMPORTED: { label: 'Importación', icon: <UploadFileOutlinedIcon />, tone: TINT },
}
const OTHER: Kind = { label: 'Otro cambio', icon: <SyncAltIcon />, tone: TINT }

/** Event type of an entry; history saved before the type existed is classified from its title, as before. */
function kindOf(event: CaseHistoryEvent): Kind {
  if (event.type && KINDS[event.type]) return KINDS[event.type]
  if (event.note) return KINDS.NOVELTY
  const field = event.changes?.[0]?.field ?? ''
  if (/reabierto/i.test(event.title)) return KINDS.CASE_REOPENED
  if (field === 'priority') return KINDS.PRIORITY_CHANGED
  if (field === 'escalatedToN3' || field === 'escalatedToN3At') return KINDS.ESCALATED
  if (event.changes?.[0]?.to === 'Cerrada') return KINDS.CASE_CLOSED
  return OTHER
}

/** Vertical timeline of the case history, newest first. Events are real, read-only records; nothing is synthesized here. */
function CaseTimeline({ history, storedLocally }: { history?: CaseHistoryEvent[]; storedLocally: boolean }) {
  const [group, setGroup] = useState('')
  const all = [...(history ?? [])].reverse()
  const events = group ? all.filter((event) => activityTypeOf(event.type ?? '') === group) : all
  return (
    <Box className="rounded-xl border border-line bg-white p-4 shadow-card sm:p-6">
      <Box className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <Typography component="h3" className="text-[17px] font-bold text-brand-dark">Historial del caso</Typography>
        <Box className="flex flex-wrap items-center gap-3">
          {all.length > 0 && (
            <FormControl size="small" className="min-w-[200px]">
              <InputLabel id="timeline-type">Tipo de evento</InputLabel>
              <Select labelId="timeline-type" label="Tipo de evento" value={group} onChange={(e) => setGroup(e.target.value)}>
                <MenuItem value="">Todos</MenuItem>
                {ACTIVITY_TYPES.map((item) => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
              </Select>
            </FormControl>
          )}
          {storedLocally && (
            <span title="El historial se guarda solo en este navegador; no es una auditoría centralizada." className="whitespace-nowrap rounded bg-tint px-2 py-0.5 text-[11px] font-medium text-brand">
              Demostración · almacenamiento local
            </span>
          )}
        </Box>
      </Box>
      {all.length === 0 ? (
        <Typography className="text-[13px] text-slate-500">Este caso aún no tiene eventos registrados. Cada cambio quedará aquí con su fecha, responsable y valores anterior y nuevo.</Typography>
      ) : events.length === 0 ? (
        <Typography className="text-[13px] text-slate-500">No hay eventos de este tipo en el caso.</Typography>
      ) : (
        <ol className="m-0 list-none p-0">
          {events.map((event) => {
            const kind = kindOf(event)
            return (
              <li key={event.id} className="relative min-h-9 pb-5 pl-10 last:pb-0 before:absolute before:left-[13px] before:top-8 before:bottom-1 before:w-px before:bg-line last:before:hidden">
                <span className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full [&_svg]:text-base ${kind.tone}`}>{kind.icon}</span>
                <Typography className="text-[11px] font-semibold uppercase tracking-wide text-brand">{kind.label}</Typography>
                <Typography className="text-[13px] font-bold text-slate-900">{event.title}</Typography>
                <Typography className="text-xs text-slate-500">{formatDateTime(event.at).replace(' ', ' · ')}</Typography>
                <Typography className="flex items-center gap-1 text-xs text-slate-600"><PersonOutlinedIcon sx={{ fontSize: 14 }} />Responsable: {event.actor}</Typography>
                {event.changes?.map((change) => (
                  <Typography key={change.field} className="break-words text-xs text-slate-700">
                    {change.label}: <span className="text-slate-500">{change.from}</span> → <strong className="font-semibold">{change.to}</strong>
                  </Typography>
                ))}
                {event.note && <Typography className="whitespace-pre-wrap break-words text-xs text-slate-700">Observación: {event.note}</Typography>}
              </li>
            )
          })}
        </ol>
      )}
    </Box>
  )
}

export default CaseTimeline
