import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Box, Paper, Typography } from '@mui/material'
import type { NamedCount } from '../data/analystIndicators'

const BLUE = '#2a78d6'
const GRID = '#e5e7eb'
const INK = '#52514e'
const axis = { tick: { fill: INK, fontSize: 12 }, axisLine: { stroke: GRID }, tickLine: false } as const
const short = (name: string) => (name.length > 34 ? `${name.slice(0, 33)}…` : name)

/** Horizontal bar chart card with the same numbers in a table, so nothing depends on color or hover. */
function IndicatorChart({ title, data, emptyText }: { title: string; data: NamedCount[]; emptyText: string }) {
  const rows = data.slice(0, 12)
  const height = Math.max(180, rows.length * 34)
  return (
    <Paper variant="outlined" className="rounded-xl p-4 shadow-card">
      <Typography component="h3" className="mb-2 text-[15px] font-bold text-brand-dark">{title}</Typography>
      {rows.length === 0 ? <Typography className="py-8 text-center text-sm text-muted">{emptyText}</Typography> : (
        <>
          <Box role="img" aria-label={`${title}: ${rows.slice(0, 5).map((r) => `${r.name} ${r.count}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height={height}>
              <BarChart data={rows.map((r) => ({ ...r, name: short(r.name) }))} layout="vertical" margin={{ left: 8, right: 32 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} {...axis} />
                <YAxis type="category" dataKey="name" width={190} {...axis} />
                <Tooltip formatter={(value) => [Number(value), 'Casos']} cursor={{ fill: 'rgba(42,120,214,0.08)' }} />
                <Bar dataKey="count" name="Casos" fill={BLUE} radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: 'right', fill: INK, fontSize: 12 }} />
              </BarChart>
            </ResponsiveContainer>
          </Box>
          <details className="mt-2 text-xs text-slate-600">
            <summary className="cursor-pointer">Ver datos</summary>
            <table className="mt-1 w-full"><tbody>{data.map((r) => <tr key={r.name}><td className="py-0.5 pr-3">{r.name}</td><td className="text-right">{r.count}</td></tr>)}</tbody></table>
          </details>
        </>
      )}
    </Paper>
  )
}

export default IndicatorChart
