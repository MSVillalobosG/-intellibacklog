import type { ReactNode } from 'react'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import GpsFixedIcon from '@mui/icons-material/GpsFixed'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import ReplayIcon from '@mui/icons-material/Replay'
import SyncAltIcon from '@mui/icons-material/SyncAlt'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import { Box, Typography } from '@mui/material'
import { formatDateTime } from '../data/caseDisplay'
import type { CaseHistoryEvent } from '../types/SupportCase'

/** Icon and color by event, derived from the recorded field. */
function eventVisual(event: CaseHistoryEvent): { icon: ReactNode; tone: string } {
  if (event.note) return { icon: <ChatBubbleOutlineIcon />, tone: 'bg-tint text-brand' }
  const field = event.changes?.[0]?.field ?? ''
  if (/reabierto/i.test(event.title)) return { icon: <ReplayIcon />, tone: 'bg-amber-50 text-warn' }
  if (field === 'priority') return { icon: <FlagOutlinedIcon />, tone: 'bg-amber-50 text-warn' }
  if (field === 'escalatedToN3' || field === 'escalatedToN3At' || /escalado/i.test(event.title)) return { icon: <TrendingUpIcon />, tone: 'bg-violet-50 text-ai' }
  if (event.changes?.[0]?.to === 'Cerrada' || /cerrado/i.test(event.title)) return { icon: <CheckCircleOutlineIcon />, tone: 'bg-green-50 text-ok' }
  if (field.endsWith('At')) return { icon: <CalendarMonthOutlinedIcon />, tone: 'bg-tint text-brand' }
  if (field === 'group' || field === 'description') return { icon: <GpsFixedIcon />, tone: 'bg-tint text-brand' }
  return { icon: <SyncAltIcon />, tone: 'bg-tint text-brand' }
}

/** Vertical timeline of the case history, newest first. Events are real records; nothing is synthesized here. */
function CaseTimeline({ history, storedLocally }: { history?: CaseHistoryEvent[]; storedLocally: boolean }) {
  const events = [...(history ?? [])].reverse()
  return (
    <Box className="rounded-xl border border-line bg-white p-4 shadow-card sm:p-6">
      <Box className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <Typography component="h3" className="text-[17px] font-bold text-brand-dark">Historial del caso</Typography>
        {storedLocally && (
          <span title="El historial se guarda solo en este navegador; no es una auditoría centralizada." className="whitespace-nowrap rounded bg-tint px-2 py-0.5 text-[11px] font-medium text-brand">
            Demostración · almacenamiento local
          </span>
        )}
      </Box>
      {events.length === 0 ? (
        <Typography className="text-[13px] text-slate-500">Este caso aún no tiene eventos registrados. Cada cambio quedará aquí con su fecha, responsable y valores anterior y nuevo.</Typography>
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
  )
}

export default CaseTimeline
