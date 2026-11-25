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
import { groupHistory, type HistoryGroup } from '../data/historyGroups'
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
  CASE_REJECTED: { label: 'Rechazo (no era del analista)', icon: <BlockOutlinedIcon />, tone: 'bg-red-50 text-red-600' },
  CASE_RESTORED: { label: 'Restauración', icon: <ReplayIcon />, tone: TINT },
  PRIORITY_CHANGED: { label: 'Cambio de prioridad', icon: <FlagOutlinedIcon />, tone: 'bg-amber-50 text-warn' },
  DATES_UPDATED: { label: 'Cambio de fechas', icon: <CalendarMonthOutlinedIcon />, tone: TINT },
  RESULT_UPDATED: { label: 'Resultado actualizado', icon: <SyncAltIcon />, tone: TINT },
  IMPORTED: { label: 'Importación', icon: <UploadFileOutlinedIcon />, tone: TINT },
}
const OTHER: Kind = { label: 'Otro cambio', icon: <SyncAltIcon />, tone: TINT }

/** Etiqueta e icono de una acción del historial. */
function kindOfGroup(group: HistoryGroup): Kind {
  if (KINDS[group.type]) return KINDS[group.type]
  if (group.notes.length) return KINDS.NOVELTY
  return OTHER
}

/** Detalle de una acción: tabla «dato · antes · ahora» y la novedad como cita. */
export function GroupDetail({ group, compact = false }: { group: HistoryGroup; compact?: boolean }) {
  const changes = compact ? group.changes.slice(0, 2) : group.changes
  return (
    <>
      {group.notes.map((note, i) => (
        <Box key={i} className={`mt-1.5 rounded-lg border-l-4 border-brand bg-tint/60 px-3 py-1.5 ${compact ? 'line-clamp-2' : ''}`}>
          <Typography className="whitespace-pre-wrap break-words text-[13px] text-slate-800">«{note}»</Typography>
        </Box>
      ))}
      {changes.length > 0 && (
        <Box component="table" className="mt-1.5 w-full border-collapse text-[12.5px]">
          {!compact && (
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-0.5 pr-3 font-semibold">Dato</th><th className="py-0.5 pr-3 font-semibold">Antes</th><th className="py-0.5 font-semibold">Ahora</th></tr></thead>
          )}
          <tbody>
            {changes.map((change) => (
              <tr key={change.field} className="align-top">
                <td className="py-0.5 pr-3 font-medium text-slate-700">{change.label}</td>
                <td className="break-words py-0.5 pr-3 text-slate-500 line-through decoration-slate-300">{change.from}</td>
                <td className="break-words py-0.5 font-semibold text-brand-dark">{compact ? '→ ' : ''}{change.to}</td>
              </tr>
            ))}
          </tbody>
        </Box>
      )}
      {compact && group.changes.length > 2 && <Typography className="text-[11px] text-slate-500">y {group.changes.length - 2} dato(s) más</Typography>}
    </>
  )
}

/** Vertical timeline of the case history, newest first. Events are real, read-only records; nothing is synthesized here. */
function CaseTimeline({ history, storedLocally }: { history?: CaseHistoryEvent[]; storedLocally: boolean }) {
  const [group, setGroup] = useState('')
  const all = groupHistory(history)
  const events = group ? all.filter((g) => g.types.some((t) => activityTypeOf(t) === group)) : all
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
          {events.map((entry) => {
            const kind = kindOfGroup(entry)
            return (
              <li key={entry.id} className="relative min-h-9 pb-6 pl-11 last:pb-0 before:absolute before:left-[15px] before:top-9 before:bottom-1 before:w-0.5 before:bg-blue-200 last:before:hidden">
                <span className={`absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-white [&_svg]:text-[17px] ${kind.tone}`}>{kind.icon}</span>
                <Box className="rounded-xl border border-line bg-white px-4 py-3 shadow-card">
                  <Box className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <Typography className="text-[11px] font-semibold uppercase tracking-wide text-brand">{kind.label}</Typography>
                    <Typography className="text-xs text-slate-500">{formatDateTime(entry.at).replace(' ', ' · ')}</Typography>
                  </Box>
                  <Typography className="text-[14px] font-bold text-slate-900">{entry.headline}</Typography>
                  <Typography className="flex items-center gap-1 text-xs text-slate-600"><PersonOutlinedIcon sx={{ fontSize: 14 }} />{entry.actor}</Typography>
                  <GroupDetail group={entry} />
                </Box>
              </li>
            )
          })}
        </ol>
      )}
    </Box>
  )
}

export default CaseTimeline
