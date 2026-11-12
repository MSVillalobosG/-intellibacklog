import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material'
import { Link, useLocation } from 'react-router-dom'
import type { SupportCase } from '../types/SupportCase'
import { PriorityBadge, StatusBadge } from './CaseBadges'
import { formatDay, managementStatusOf } from '../data/caseDisplay'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box className="flex items-start justify-between gap-4 py-2 text-[13px]">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right font-medium text-ink">{children}</dd>
    </Box>
  )
}

/** Read-only context of the selected case; editing happens in the management screen. The footer with «Abrir gestión del caso» never scrolls away. */
function CaseContextPanel({ supportCase, onClose }: { supportCase: SupportCase; onClose: () => void }) {
  const location = useLocation()
  const lastEvent = supportCase.history?.[supportCase.history.length - 1]
  return (
    <Box className="flex h-full min-h-0 flex-1 flex-col bg-white">
      <Box className="flex items-start justify-between gap-3 border-b border-line p-4">
        <Box className="min-w-0">
          <Typography component="p" className="text-xs font-semibold uppercase tracking-wide text-muted">Detalle del caso</Typography>
          <Typography component="h2" className="text-lg font-bold text-brand-dark">{supportCase.identifiers?.requestId ?? supportCase.id}</Typography>
        </Box>
        <Tooltip title="Cerrar panel">
          <IconButton size="small" onClick={onClose} aria-label="Cerrar panel de detalle"><CloseIcon /></IconButton>
        </Tooltip>
      </Box>
      <Box className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <Typography component="p" title={supportCase.subject} className="line-clamp-4 text-[15px] font-semibold leading-snug text-ink">{supportCase.subject ?? 'Sin asunto'}</Typography>
        <Box component="dl" className="m-0 divide-y divide-line">
          <Row label="Aplicación">{supportCase.application ?? '—'}</Row>
          <Row label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? '—'}</Row>
          <Row label="Responsable">{supportCase.operations?.owner ?? '—'}</Row>
          <Row label="Prioridad"><PriorityBadge priority={supportCase.operations?.priority} /></Row>
          <Row label="Estado de gestión"><StatusBadge label={managementStatusOf(supportCase)} /></Row>
          <Row label="Estado del caso"><StatusBadge label={supportCase.operations?.caseStatus} /></Row>
          <Row label="Última gestión">{formatDay(supportCase.dates?.lastManagedAt)}</Row>
          {supportCase.dates?.dueDate && <Row label="Vencimiento">{formatDay(supportCase.dates.dueDate)}</Row>}
        </Box>
        {supportCase.history && (
          <Box className="rounded-lg bg-tint p-3 text-xs text-slate-700">
            <p className="m-0 font-semibold text-brand-dark">Última actividad registrada</p>
            <p className="m-0 mt-1">{lastEvent ? `${lastEvent.title} · ${lastEvent.actor}` : 'Sin eventos registrados todavía.'}</p>
          </Box>
        )}
      </Box>
      <Box className="shrink-0 border-t border-line p-4">
        <Button component={Link} to={`/cases/${supportCase.id}${location.search}`} variant="contained" fullWidth startIcon={<OpenInNewIcon />}>
          Abrir gestión del caso
        </Button>
      </Box>
    </Box>
  )
}

export default CaseContextPanel
