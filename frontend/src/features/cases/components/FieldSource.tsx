import { Box, Typography } from '@mui/material'

/** Where a value of the case sheet comes from; it tells the analyst whether she can change it and who owns it. */
export type FieldSource = 'outlook' | 'helpeople' | 'analista' | 'calculado' | 'catalogo'

const SOURCES: Record<FieldSource, { label: string; hint: string; style: string }> = {
  outlook: { label: 'Outlook', hint: 'Capturado del correo de asignación: solo lectura', style: 'bg-slate-100 text-slate-700 ring-slate-200' },
  helpeople: { label: 'Helpeople', hint: 'Viene de Helpeople (Base SN1) y de su importación: solo lectura', style: 'bg-violet-50 text-violet-700 ring-violet-200' },
  analista: { label: 'Analista', hint: 'Lo registra el analista', style: 'bg-blue-50 text-blue-700 ring-blue-200' },
  calculado: { label: 'Automático', hint: 'Lo calcula o fija el sistema: no se edita', style: 'bg-amber-50 text-amber-800 ring-amber-200' },
  catalogo: { label: 'Catálogo', hint: 'Sale de un catálogo administrado: solo lectura', style: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
}

/** Text pill (never color alone): the origin of one field. */
export function SourceTag({ source }: { source: FieldSource }) {
  const { label, hint, style } = SOURCES[source]
  return <span title={hint} className={`ml-2 inline-block rounded-full px-1.5 py-px align-middle text-[10px] font-semibold uppercase tracking-wide ring-1 ${style}`}>{label}</span>
}

/** One-line key shown at the top of the case sheet. */
export function SourceLegend() {
  return (
    <Box className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-white px-4 py-2.5 shadow-card" role="note" aria-label="Origen de los datos">
      <Typography component="span" className="text-xs font-semibold text-brand-dark">Origen de cada dato:</Typography>
      {(Object.keys(SOURCES) as FieldSource[]).map((key) => (
        <Typography key={key} component="span" className="text-xs text-slate-600"><SourceTag source={key} />{' '}<span className="ml-0.5">{SOURCES[key].hint}</span></Typography>
      ))}
    </Box>
  )
}
