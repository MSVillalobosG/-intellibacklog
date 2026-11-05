import { Box, Typography } from '@mui/material'
import MailOutlineIcon from '@mui/icons-material/MailOutlined'
import type { SupportCase } from '../types/SupportCase'
import CollapsibleSection from './CollapsibleSection'

/** Read-only original request (Outlook assignment); editable fields live in CaseManagementForm. */
function CaseSummary({ supportCase }: { supportCase: SupportCase }) {
  const request = supportCase.originalRequest
  const originalFields = request ? [
    ['Asunto del correo', request.emailSubject],
    ['Destinatario asignado', request.assignedRecipient],
    ['Usuario afectado', request.affectedUser],
    ['Ubicación', request.location],
    ['Teléfono', request.phone],
    ['Descripción original', request.description],
    ['Referencias relacionadas', request.relatedRequestIds?.join(', ')],
  ].filter((field): field is [string, string] => Boolean(field[1])) : []

  return (
    <CollapsibleSection title="Información original de la solicitud" subtitle="Datos de consulta; no editables." icon={<MailOutlineIcon />} defaultOpen={false}>
      {originalFields.length > 0 ? (
        <Box component="dl" className="m-0 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          {originalFields.map(([label, value]) => (
            <Box key={label} className="min-w-0">
              <Typography component="dt" variant="caption" className="font-medium uppercase tracking-wide text-slate-500">{label}</Typography>
              <Typography component="dd" variant="body2" className="m-0 mt-1 whitespace-pre-wrap break-words text-slate-800">{value}</Typography>
            </Box>
          ))}
        </Box>
      ) : (
        <Typography variant="body2" className="text-slate-500">No hay datos originales de correo disponibles para este caso.</Typography>
      )}
    </CollapsibleSection>
  )
}

export default CaseSummary
