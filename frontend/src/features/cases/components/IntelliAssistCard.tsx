import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import { Box, Button, Tooltip, Typography } from '@mui/material'
import { INTELLIASSIST_ENDPOINT, isIntelliAssistAvailable } from '../data/intelliAssistService'

/** Entry point for IntelliAssist drafts. Disabled until the backend service in intelliAssistService.ts exists. */
function IntelliAssistCard() {
  return (
    <Box className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5">
      <Box className="flex items-center gap-2">
        <AutoAwesomeOutlinedIcon fontSize="small" className="text-ai" />
        <Typography component="p" className="text-sm font-semibold text-ink">IntelliAssist</Typography>
        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-muted ring-1 ring-line">
          {isIntelliAssistAvailable ? 'Conectado' : 'No conectado'}
        </span>
      </Box>
      <Typography component="p" className="mt-1.5 text-xs text-muted">
        Resumen de la solicitud, pasos de diagnóstico y borradores de novedad o cierre, siempre editables antes de guardar.
        Requiere el servicio <span className="font-mono">{INTELLIASSIST_ENDPOINT}</span>.
      </Typography>
      <Tooltip title={isIntelliAssistAvailable ? '' : 'Disponible cuando el backend de IntelliAssist esté conectado'}>
        <span className="mt-2.5 inline-block">
          <Button size="small" variant="outlined" disabled={!isIntelliAssistAvailable} startIcon={<AutoAwesomeOutlinedIcon />}>
            Generar borrador
          </Button>
        </span>
      </Tooltip>
    </Box>
  )
}

export default IntelliAssistCard
