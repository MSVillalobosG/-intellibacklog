import { Alert, Box, Typography } from '@mui/material'
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined'
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined'
import TagOutlinedIcon from '@mui/icons-material/TagOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import { formatDateTime } from '../data/caseDisplay'
import type { CaseOrigin, SupportCase } from '../types/SupportCase'
import CollapsibleSection from './CollapsibleSection'

/** Where the record came from. The repository only distinguishes these origins; nothing here pretends a sync happened. */
const ORIGIN_TEXT: Record<CaseOrigin['source'], string> = {
  outlook: 'Capturado del buzón de Outlook por el conector.',
  excel: 'Importado desde el reporte de Helpeople o migrado del histórico (Excel).',
  manual: 'Registrado manualmente.',
  demo: 'Dato de demostración: no proviene de Outlook ni de Helpeople.',
}

type Tone = 'blue' | 'purple' | 'green'
const TONES: Record<Tone, { tile: string; head: string; body: string; title: string }> = {
  blue: { tile: 'bg-blue-100 text-blue-700', head: 'bg-gradient-to-r from-blue-100 to-blue-50', body: 'bg-blue-50/40', title: 'text-blue-900' },
  purple: { tile: 'bg-violet-100 text-violet-700', head: 'bg-gradient-to-r from-violet-100 to-violet-50', body: 'bg-violet-50/40', title: 'text-violet-900' },
  green: { tile: 'bg-emerald-100 text-emerald-700', head: 'bg-gradient-to-r from-emerald-100 to-emerald-50', body: 'bg-emerald-50/40', title: 'text-emerald-900' },
}

function Item({ label, hint, icon, tone = 'blue', children }: { label: string; hint?: string; icon?: React.ReactNode; tone?: Tone; children: React.ReactNode }) {
  return (
    <Box className="flex min-w-0 gap-2.5 rounded-lg bg-white/80 p-2 ring-1 ring-black/5">
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONES[tone].tile} [&_svg]:text-[19px]`} aria-hidden>{icon ?? <DescriptionOutlinedIcon />}</span>
      <Box className="min-w-0">
        <Typography component="dt" className="block text-[12px] font-medium leading-tight text-slate-600">{label}</Typography>
        {hint && <Typography component="p" className="m-0 text-[11px] leading-tight text-slate-400">{hint}</Typography>}
        <Typography component="dd" className="m-0 mt-0.5 break-words text-[14px] font-bold leading-snug text-brand-dark">{children}</Typography>
      </Box>
    </Box>
  )
}

/** One coloured block of the request data (presentation only). */
function Group({ title, icon, tone, children }: { title: string; icon: React.ReactNode; tone: Tone; children: React.ReactNode }) {
  const t = TONES[tone]
  return (
    <Box component="section" className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
      <Typography component="h4" className={`m-0 flex items-center gap-2 px-3 py-2 text-[14px] font-bold ${t.head} ${t.title} [&_svg]:text-[20px]`}>{icon}{title}</Typography>
      <Box component="dl" className={`m-0 grid grid-cols-1 gap-x-4 gap-y-4 px-3 py-3 sm:grid-cols-2 2xl:grid-cols-3 ${t.body}`}>
        {children}
      </Box>
    </Box>
  )
}

/**
 * Section A: the request as it arrived, read-only. The true source of each datum follows the Excel formulas (CASOS → Base SN1):
 * IDSOLICITUD and ASUNTO come from the Outlook assignment mail; APLICACIÓN, DUEÑO, ESTADO, FECHA RECEPCION SN2 and the due date are
 * XLOOKUPs on Base SN1 (Helpeople). Affected user and description come from the mail when the case arrived by Outlook and from
 * Helpeople otherwise. A value that is not available says so; no other status or date is shown in its place.
 */
// `closed` se conserva en la firma (lo pasa la ficha) aunque ya no se calcula ningún vencimiento aquí.
function CaseRequestSection({ supportCase }: { supportCase: SupportCase; closed?: boolean }) {
  const origin = supportCase.origin?.source
  const sn1 = supportCase.sn1
  const NA = 'No disponible'
  const flags = supportCase.origin?.flags ?? []
  return (
    <CollapsibleSection
      title="Datos de la solicitud"
      subtitle="Solo consulta: con los nombres de las columnas del Excel (Base SN1). Ningún dato de aquí se edita."
      icon={<AssignmentOutlinedIcon />}
    >
      <Box className="space-y-3">
        <Group title="Identificación" tone="blue" icon={<BadgeOutlinedIcon />}>
          <Item icon={<TagOutlinedIcon />} label="IDSOLICITUD">{supportCase.identifiers?.requestId ?? NA}</Item>
          <Item icon={<TagOutlinedIcon />} label="# ORDEN SERVICIO">{supportCase.identifiers?.orderNumber ?? NA}</Item>
          <Item icon={<LayersOutlinedIcon />} label="APLICACIÓN">{supportCase.application ?? NA}</Item>
          <Item icon={<DescriptionOutlinedIcon />} label="ASUNTO DEL CASO">{supportCase.subject ?? NA}</Item>
          <Item icon={<FactCheckOutlinedIcon />} label="ESTADO" hint="ESTADO ORDEN de Base SN1 (Helpeople)">{sn1?.orderStatus ?? NA}</Item>
          <Item icon={<FactCheckOutlinedIcon />} label="Cumplimiento SLA">{sn1?.slaCompliance ?? NA}</Item>
        </Group>
        <Group title="Fechas" tone="green" icon={<CalendarMonthOutlinedIcon />}>
          <Item tone="green" icon={<CalendarTodayOutlinedIcon />} label="FECHA RECEPCION SN2 (FORMATO DD/MM/YYYY/ :HH:MM)">{supportCase.dates?.receivedByN2At ? formatDateTime(supportCase.dates.receivedByN2At) : NA}</Item>
          <Item tone="green" icon={<CalendarTodayOutlinedIcon />} label="FECHA INICIO ORS" hint="Inicio en SN1; no es la recepción real de N2">{sn1?.startedAt ? formatDateTime(sn1.startedAt) : NA}</Item>
          <Item tone="green" icon={<CalendarTodayOutlinedIcon />} label="FECHA CIERRE ORDEN SERVICIO" hint="Cierre en SN1; no es el cierre de N2">{sn1?.closedAt ? formatDateTime(sn1.closedAt) : NA}</Item>
        </Group>
        <Box component="section" className="overflow-hidden rounded-xl border border-amber-200 shadow-card">
          <Typography component="h4" className="m-0 flex items-center gap-2 bg-gradient-to-r from-amber-200 to-amber-100 px-3 py-2 text-[14px] font-bold text-amber-900 [&_svg]:text-[20px]"><DescriptionOutlinedIcon />DESCRIPCION SOLICITUD</Typography>
          <Box className="bg-amber-50 px-4 py-3 text-sm text-slate-800">
            {supportCase.originalRequest?.description
              ? <span className="block max-h-56 overflow-y-auto whitespace-pre-wrap break-words">{supportCase.originalRequest.description}</span>
              : <span className="text-slate-500">{NA}: la solicitud no trae descripción.</span>}
          </Box>
        </Box>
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
