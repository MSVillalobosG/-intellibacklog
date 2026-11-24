import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Paper, Select, TextField, Typography } from '@mui/material'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getDashboard, listAnalysts, type DashboardFilters, type NamedCount } from './leaderService'
import { casesRepository } from '../cases/data/casesRepository'
import { useAsyncData } from '../../lib/useAsyncData'

// Reference categorical palette (validated slots 1 and 2); text always uses ink tokens, never the series color.
const BLUE = '#2a78d6'
const ORANGE = '#eb6834'
const GRID = '#e5e7eb'
const INK = '#52514e'

const pct = (value: number | null) => (value === null ? '—' : `${value.toLocaleString('es-CO')} %`)
const num = (value: number) => value.toLocaleString('es-CO')

function Kpi({ label, value, help }: { label: string; value: string; help: string }) {
  return (
    <Paper variant="outlined" className="rounded-lg p-4">
      <Typography variant="caption" className="font-medium uppercase tracking-wide text-slate-500">{label}</Typography>
      <Typography component="p" variant="h4" className="font-semibold text-slate-900">{value}</Typography>
      <Typography component="p" variant="caption" className="text-slate-500">{help}</Typography>
    </Paper>
  )
}

/** Chart card: title, the chart, and a data table so the numbers are readable without the colors. */
function ChartCard({ title, rows, children, empty }: { title: string; rows: { name: string; values: (string | number)[] }[]; children: ReactNode; empty: boolean }) {
  return (
    <Paper variant="outlined" className="rounded-xl p-4 shadow-card">
      <Typography component="h3" className="mb-2 text-[15px] font-bold text-brand-dark">{title}</Typography>
      {empty ? <Typography className="py-8 text-center text-sm text-muted">Sin datos para los filtros elegidos.</Typography> : (
        <>
          <Box role="img" aria-label={`${title}: ${rows.slice(0, 5).map((r) => `${r.name} ${r.values.join('/')}`).join(', ')}`}>{children}</Box>
          <details className="mt-2 text-xs text-slate-600">
            <summary className="cursor-pointer">Ver datos</summary>
            <table className="mt-1 w-full"><tbody>{rows.map((r) => <tr key={r.name}><td className="py-0.5 pr-3">{r.name}</td>{r.values.map((v, i) => <td key={i} className="py-0.5 text-right">{v}</td>)}</tr>)}</tbody></table>
          </details>
        </>
      )}
    </Paper>
  )
}

const axis = { tick: { fill: INK, fontSize: 12 }, axisLine: { stroke: GRID }, tickLine: false } as const

function CountBars({ data, horizontal }: { data: NamedCount[]; horizontal?: boolean }) {
  const short = (name: string) => (name.length > 34 ? `${name.slice(0, 33)}…` : name)
  const height = horizontal ? Math.max(220, data.length * 34) : 260
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data.map((d) => ({ ...d, name: short(d.name) }))} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: horizontal ? 8 : 0, right: 16, top: 8 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? <><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="name" width={210} {...axis} /></>
          : <><XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={70} {...axis} /><YAxis allowDecimals={false} {...axis} /></>}
        <Tooltip formatter={(value) => [num(Number(value)), 'Casos']} cursor={{ fill: 'rgba(42,120,214,0.08)' }} />
        <Bar dataKey="count" name="Casos" fill={BLUE} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={22} label={{ position: horizontal ? 'right' : 'top', fill: INK, fontSize: 11 }} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function DashboardPage() {
  const [filters, setFilters] = useState<DashboardFilters>({ from: '', to: '', application: '', owner: '' })
  const fetchMetrics = useCallback(() => getDashboard(filters), [filters])
  const { data: m, loading, error, reload } = useAsyncData(fetchMetrics)
  const fetchApps = useCallback(() => casesRepository.getApplications(), [])
  const { data: applications } = useAsyncData(fetchApps)
  const fetchAnalysts = useCallback(() => listAnalysts(), [])
  const { data: analysts } = useAsyncData(fetchAnalysts)
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to)
  const set = (patch: Partial<DashboardFilters>) => setFilters((current) => ({ ...current, ...patch }))
  const hasFilters = Object.values(filters).some(Boolean)
  const groups = useMemo(() => (m ? [{ name: 'Tecnológico', value: m.technological_pct ?? 0 }, { name: 'No tecnológico', value: m.non_technological_pct ?? 0 }] : []), [m])

  return (
    <Box className="space-y-5">
      <Typography component="p" className="text-sm text-muted">
        Indicadores calculados en la base de datos. Los filtros de fecha se aplican a la fecha de recepción del caso; los casos anulados no cuentan.
      </Typography>
      <Paper variant="outlined" className="rounded-xl p-4 shadow-card">
        <Box className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-center">
          <TextField size="small" type="date" label="Desde" value={filters.from} onChange={(e) => set({ from: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} error={invalidRange} />
          <TextField size="small" type="date" label="Hasta" value={filters.to} onChange={(e) => set({ to: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} error={invalidRange} helperText={invalidRange ? 'La fecha final debe ser posterior.' : undefined} />
          <FormControl size="small" fullWidth><InputLabel id="d-app">Aplicación</InputLabel>
            <Select labelId="d-app" label="Aplicación" value={filters.application} onChange={(e) => set({ application: e.target.value })}>
              <MenuItem value="">Todas</MenuItem>{(applications ?? []).map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}
            </Select></FormControl>
          <FormControl size="small" fullWidth><InputLabel id="d-own">Analista</InputLabel>
            <Select labelId="d-own" label="Analista" value={filters.owner} onChange={(e) => set({ owner: e.target.value })}>
              <MenuItem value="">Todos</MenuItem>{(analysts ?? []).map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
            </Select></FormControl>
          <Button color="inherit" disabled={!hasFilters} onClick={() => setFilters({ from: '', to: '', application: '', owner: '' })}>Limpiar filtros</Button>
        </Box>
      </Paper>

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Cargando tablero…</Box>
      ) : error || !m ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error ?? 'No se pudo cargar el tablero.'}</Alert>
      ) : (
        <>
          <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Casos abiertos" value={num(m.open)} help="Asignados, en gestión, pendientes o escalados." />
            <Kpi label="Abiertos que cumplen SLA" value={num(m.sla_cumple_open)} help="«Cumple» en Cumplimiento SLA de la Base SN1." />
            <Kpi label="Abiertos que no cumplen SLA" value={num(m.sla_no_cumple_open)} help={`«No Cumple» en la Base SN1. ${num(m.sla_sin_dato_open)} abiertos aún sin dato de SLA.`} />
            <Kpi label="Cerrados en el mes" value={num(m.closed_this_month)} help={`${num(m.closed)} cerrados en total con estos filtros.`} />
            <Kpi label="Cumplimiento SLA" value={pct(m.sla_pct)} help="% de casos con «Cumple» entre los que traen el dato en la Base SN1." />
            <Kpi label="Resueltos en primera entrega" value={pct(m.first_delivery_pct)} help="Sobre los cerrados con el dato registrado." />
            <Kpi label="Cerrados sin causa raíz" value={pct(m.without_root_cause_pct)} help="Sobre el total de cerrados." />
            <Kpi label="Afectaron al cliente" value={num(m.customer_affected)} help={`${num(Number(m.outage_minutes))} min de indisponibilidad.`} />
          </section>

          <Box className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title="Carga por analista (casos abiertos)" empty={m.load_by_analyst.length === 0} rows={m.load_by_analyst.map((d) => ({ name: d.name, values: [d.count] }))}><CountBars data={m.load_by_analyst} /></ChartCard>
            <ChartCard title="Casos por aplicación" empty={m.by_application.length === 0} rows={m.by_application.map((d) => ({ name: d.name, values: [d.count] }))}><CountBars data={m.by_application} /></ChartCard>
            <ChartCard title="Top 10 causas raíz (cerrados)" empty={m.top_root_causes.length === 0} rows={m.top_root_causes.map((d) => ({ name: d.name, values: [d.count] }))}><CountBars data={m.top_root_causes} horizontal /></ChartCard>
            <ChartCard title="Tecnológico vs no tecnológico (cerrados)" empty={m.technological_pct === null} rows={groups.map((g) => ({ name: g.name, values: [`${g.value} %`] }))}>
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={groups} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} stroke="#fff" strokeWidth={2} label={({ name, value }) => `${name} ${value} %`}>
                    <Cell fill={BLUE} /><Cell fill={ORANGE} />
                  </Pie>
                  <Tooltip formatter={(value) => `${value} %`} /><Legend formatter={(value) => <span style={{ color: INK }}>{value}</span>} />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>
          </Box>
          <ChartCard title="Tendencia mensual: recibidos y cerrados" empty={m.monthly_trend.length === 0} rows={m.monthly_trend.map((d) => ({ name: d.month, values: [d.received, d.closed] }))}>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={m.monthly_trend} margin={{ right: 16, top: 8 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" {...axis} /><YAxis allowDecimals={false} {...axis} />
                <Tooltip /><Legend formatter={(value) => <span style={{ color: INK }}>{value}</span>} />
                <Line type="monotone" dataKey="received" name="Recibidos" stroke={BLUE} strokeWidth={2} dot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
                <Line type="monotone" dataKey="closed" name="Cerrados" stroke={ORANGE} strokeWidth={2} dot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </>
      )}
    </Box>
  )
}

export default DashboardPage
