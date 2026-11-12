import { Alert, Box, Typography } from '@mui/material'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import { formatDateTime } from '../data/caseDisplay'
import { DUE_LABELS, dueSemaphore } from '../data/caseRules'
import type { CaseOrigin, SupportCase } from '../types/SupportCase'
import CollapsibleSection from './CollapsibleSection'
import { SourceTag, type FieldSource } from './FieldSource'

/** Where the record came from. The repository only distinguishes these origins; nothing here pretends a sync happened. */
const ORIGIN_TEXT: Record<CaseOrigin['source'], string> = {
  outlook: 'Capturado del buzón de Outlook por el conector.',
  excel: 'Importado desde el reporte de Helpeople o migrado del histórico (Excel).',
  manual: 'Registrado manualmente.',
  demo: 'Dato de demostración: no proviene de Outlook ni de Helpeople.',
}

function Item({ label, children, source, wide = false }: { label: string; children: React.ReactNode; source: FieldSource; wide?: boolean }) {
  return (
    <Box className={`min-w-0 ${wide ? 'sm:col-span-2 xl:col-span-3' : ''}`}>
      <Typography component="dt" variant="caption" className="flex items-center gap-1 font-medium uppercase tracking-wide text-slate-500">
        {label}<LockOutlinedIcon sx={{ fontSize: 12 }} titleAccess="Solo lectura" /><SourceTag source={source} />
      </Typography>
      <Typography component="dd" variant="body2" className="m-0 mt-1 break-words font-medium text-slate-900">{children}</Typography>
    </Box>
  )
}

/**
 * Section A: the request as it arrived, read-only. The true source of each datum follows the Excel formulas (CASOS → Base SN1):
 * IDSOLICITUD and ASUNTO come from the Outlook assignment mail; APLICACIÓN, DUEÑO, ESTADO, FECHA RECEPCION SN2 and the due date are
 * XLOOKUPs on Base SN1 (Helpeople). Affected user and description come from the mail when the case arrived by Outlook and from
 * Helpeople otherwise. A value that is not available says so; no other status or date is shown in its place.
 */
function CaseRequestSection({ supportCase, closed }: { supportCase: SupportCase; closed: boolean }) {
  const origin = supportCase.origin?.source
  const requestSource: FieldSource = origin === 'outlook' ? 'outlook' : 'helpeople'
  const due = supportCase.dates?.dueDate
  const sn1 = supportCase.sn1
  const ops = supportCase.operations
  const semaphore = dueSemaphore(due, new Date(), closed)
  const NA = 'No disponible'
  const flags = supportCase.origin?.flags ?? []
  return (
    <CollapsibleSection
      title="A · Información de la solicitud"
      subtitle="Solo consulta: ningún dato de esta sección se pide ni se edita."
      icon={<AssignmentOutlinedIcon />} collapsible={false}
    >
      <Box component="dl" className="m-0 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        <Item source="outlook" label="ID de solicitud (IDSOLICITUD)">{supportCase.identifiers?.requestId ?? NA}</Item>
        <Item source="outlook" label="Asunto del caso">{supportCase.subject ?? NA}</Item>
        <Item source="helpeople" label="Aplicación">{supportCase.application ?? NA}</Item>
        <Item source="helpeople" label="Dueño del caso (analista N2 asignado)">{ops?.owner ?? 'Sin asignar'}</Item>
        <Item source={requestSource} label="Usuario afectado">{supportCase.originalRequest?.affectedUser ?? NA}</Item>
        <Item source="helpeople" label="ESTADO original de Helpeople">{sn1?.orderStatus ?? NA}</Item>
        <Item source="helpeople" label="Fecha de recepción N2">{supportCase.dates?.receivedByN2At ? formatDateTime(supportCase.dates.receivedByN2At) : NA}</Item>
        <Item source={requestSource} label="Orden de servicio (# ORDEN SERVICIO)">{supportCase.identifiers?.orderNumber ?? NA}</Item>
        <Item source="helpeople" label="Plazo (vencimiento)">{due ? `${DUE_LABELS[semaphore]} · ${formatDateTime(due)}` : DUE_LABELS.sin_fecha}</Item>
        <Item source="helpeople" label="Inicio de ORS en SN1 (no es la recepción de N2)">{sn1?.startedAt ? formatDateTime(sn1.startedAt) : NA}</Item>
        <Item source="helpeople" label="Cierre de la orden en SN1 (no es el cierre de N2)">{sn1?.closedAt ? formatDateTime(sn1.closedAt) : NA}</Item>
        <Item source="helpeople" label="Cumplimiento SLA (Helpeople)">{sn1?.slaCompliance ?? NA}</Item>
        <Item source="helpeople" label="Radicado por (USUARIO RADICA, SN1)">{sn1?.filedBy ?? NA}</Item>
        <Item source="helpeople" label="Responsable de la OT (SN1)">{sn1?.responsibleName ?? NA}</Item>
        {ops?.emailOwnerName && <Item source="outlook" label="Analista indicado en el correo">{ops.emailOwnerName}</Item>}
        {ops?.legacyOwner && <Item source="helpeople" label="Dueño en el Excel histórico">{ops.legacyOwner}</Item>}
        <Item source={requestSource} label="Descripción original" wide>
          {supportCase.originalRequest?.description
            ? <span className="block max-h-40 overflow-y-auto whitespace-pre-wrap font-normal">{supportCase.originalRequest.description}</span>
            : <span className="font-normal text-slate-500">{NA}: la solicitud no trae descripción.</span>}
        </Item>
      </Box>
      <Typography className="mt-4 rounded-lg bg-tint px-3 py-2 text-xs text-slate-700" role="note">
        <strong className="font-semibold text-brand-dark">Origen del registro: </strong>
        {origin ? ORIGIN_TEXT[origin] : 'Origen no registrado.'}
        {origin === 'outlook' && supportCase.originalRequest?.emailSubject ? ` Asunto del correo: «${supportCase.originalRequest.emailSubject}».` : ''}
        {origin === 'outlook' && supportCase.dates?.receivedByN2At ? ` Recibido: ${formatDateTime(supportCase.dates.receivedByN2At)}.` : ''}
      </Typography>
      {flags.includes('pendiente_validacion_sn1') && (
        <Alert severity="info" className="mt-2" role="note">
          IDSOLICITUD pendiente de confirmar en Base SN1: el reporte de Helpeople aún no trae esta solicitud. La aplicación y el vencimiento se completarán cuando llegue; no se suponen.
        </Alert>
      )}
      {flags.includes('analista_sin_identificar') && (
        <Alert severity="warning" className="mt-2" role="note">
          El nombre del analista del correo no coincidió con un único analista registrado, así que el caso quedó sin responsable. El líder puede asignarlo desde la vista completa.
        </Alert>
      )}
      {flags.includes('orden_distinta_sn1') && (
        <Alert severity="warning" className="mt-2" role="note">
          La orden de servicio de Base SN1 no coincide con la del correo. Se conserva la del correo; revisa cuál es la correcta.
        </Alert>
      )}
    </CollapsibleSection>
  )
}

export default CaseRequestSection
