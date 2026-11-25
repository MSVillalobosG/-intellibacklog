import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import { Box, Button, Typography } from '@mui/material'
import { formatDateTime } from '../data/caseDisplay'
import type { CaseHistoryEvent } from '../types/SupportCase'
import { groupHistory } from '../data/historyGroups'
import { GroupDetail } from './CaseTimeline'

const SHOWN = 5

/** Side card with the latest events of the case (read-only); the full timeline is in the Historial tab. */
function RecentActivityCard({ history, onOpenHistory }: { history?: CaseHistoryEvent[]; onOpenHistory: () => void }) {
  const events = groupHistory(history).slice(0, SHOWN)
  return (
    <Box className="overflow-hidden rounded-2xl border border-line bg-white shadow-card" aria-label="Trazabilidad reciente" role="region">
      <Typography component="h3" className="m-0 flex items-center gap-3 bg-gradient-to-r from-[#1d4ed8] to-[#3b82f6] px-4 py-3 text-[17px] font-bold text-white">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 [&_svg]:text-[22px]" aria-hidden><HistoryOutlinedIcon /></span>Trazabilidad reciente
      </Typography>
      <Box className="px-4 pb-3 pt-4">
        {events.length === 0 ? (
          <Typography className="text-xs text-slate-500">Aún no hay eventos. Cada cambio quedará registrado con fecha, responsable y valores anterior y nuevo.</Typography>
        ) : (
          <ol className="relative m-0 list-none space-y-3 border-l-2 border-blue-500 py-0 pl-5 pr-0">
            {events.map((event) => (
              <li key={event.id} className="relative">
                <span aria-hidden className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-brand ring-4 ring-white" />
                <Box className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <Typography className="text-[13px] font-semibold leading-snug text-brand-dark">{event.headline}</Typography>
                  <Typography className="text-xs text-slate-500">{formatDateTime(event.at)} · {event.actor}</Typography>
                </Box>
                <GroupDetail group={event} compact />
              </li>
            ))}
          </ol>
        )}
        <Button size="small" onClick={onOpenHistory} className="mt-3" sx={{ textTransform: 'none', fontWeight: 600 }}>
          Ver historial completo ({history?.length ?? 0})
        </Button>
      </Box>
    </Box>
  )
}

export default RecentActivityCard
