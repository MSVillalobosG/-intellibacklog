import { useCallback, useMemo } from 'react'
import { Alert, Box, Button, Chip, CircularProgress, Typography } from '@mui/material'
import { useAuth } from '../../auth/authContext'
import { useAsyncData } from '../../../lib/useAsyncData'
import { computeAnalystIndicators, formatDuration } from '../data/analystIndicators'
import { casesRepository } from '../data/casesRepository'
import { KpiCard } from '../components/CaseKpis'
import IndicatorChart from '../components/IndicatorChart'

/**
 * Indicators of the signed-in analyst's own cases. Everything is calculated from the repository's data
 * (case_full under RLS in Supabase mode); a figure that the data cannot support shows "No disponible", never a zero.
 */
function AnalystIndicatorsPage() {
  const { mode } = useAuth()
  const fetchSource = useCallback(() => casesRepository.getIndicatorSource(), [])
  const { data: source, loading, error, reload } = useAsyncData(fetchSource)
  const r = useMemo(() => (source ? computeAnalystIndicators(source) : undefined), [source])

  if (loading) return <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Calculando indicadores…</Box>
  if (error || !r) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error ?? 'No se pudieron calcular los indicadores.'}</Alert>

  const base = (n: number, what: string) => (n === 0 ? `No disponible: ningún caso tiene ${what}.` : `Calculado con ${n} ${n === 1 ? 'caso' : 'casos'}.`)

  return (
    <Box className="space-y-5">
      <Box className="flex flex-wrap items-start justify-between gap-3">
        <Typography component="p" className="max-w-3xl text-sm text-muted">
          Indicadores de tus {r.total} {r.total === 1 ? 'caso' : 'casos'} (sin anulados). Los promedios usan solo los casos que tienen los datos necesarios.
        </Typography>
        {mode === 'demo' && <Chip label="Datos de demostración" size="small" variant="outlined" color="info" />}
      </Box>

      {r.total === 0 ? (
        <Alert severity="info">Aún no tienes casos asignados: no hay nada que calcular.</Alert>
      ) : (
        <>
          <section aria-label="Estado de mis casos" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Casos activos" value={r.active} help="Asignados, en gestión, pendientes o escalados." />
            <KpiCard label="Casos pendientes" value={r.pending} help="A la espera de un tercero." />
            <KpiCard label="Casos escalados" value={r.escalated} help="Al proveedor o al administrador." />
            <KpiCard label="Casos cerrados" value={r.closed} help="Con cierre registrado." />
          </section>
          <section aria-label="Impacto" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <KpiCard label="Con afectación al cliente" value={r.customerAffected} help="Casos marcados «afectó al cliente: Sí»." />
            <KpiCard label="Con indisponibilidad" value={r.outage} help="Casos marcados «causó indisponibilidad: Sí»." />
            <KpiCard label="Escalados a N3" value={r.escalatedToN3} help="Casos con escalamiento a N3 registrado." />
          </section>
          <section aria-label="Tiempos y calidad" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <KpiCard label="Tiempo promedio de solución" value={formatDuration(r.avgSolutionMinutes)} help={base(r.basis.solution, 'cierre con tiempo de solución')} />
            <KpiCard label="Tiempo promedio de primera respuesta" value={formatDuration(r.avgFirstResponseMinutes)}
              help={r.basis.firstResponse === 0 ? 'No disponible: ningún caso tiene recepción y primera respuesta con hora.' : `${base(r.basis.firstResponse, '')} Se omiten fechas sin hora.`} />
            <KpiCard label="Resueltos en primera entrega" value={r.firstDeliveryPct === null ? 'No disponible' : `${r.firstDeliveryPct.toLocaleString('es-CO')} %`}
              help={base(r.basis.firstDelivery, 'cierre con la respuesta registrada')} />
          </section>
          <Box className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <IndicatorChart title="Casos por aplicación" data={r.byApplication} emptyText="Sin datos." />
            <IndicatorChart title="Casos por tipo de error" data={r.byErrorType} emptyText="Sin datos." />
            <IndicatorChart title="Casos cerrados por grupo de causa raíz" data={r.byRootCauseGroup} emptyText="Aún no tienes casos cerrados." />
          </Box>
        </>
      )}
    </Box>
  )
}

export default AnalystIndicatorsPage
