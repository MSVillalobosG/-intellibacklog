import { useCallback } from 'react'
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { ImportCard } from './ImportCard'
import { getSn1Cruce, SN1_STATES, type CruceRow } from './leaderService'
import { formatDateTime } from '../cases/data/caseDisplay'
import { useAsyncData } from '../../lib/useAsyncData'

const headSx = { '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' } }
const MISMATCH: Record<string, string> = {
  abierto_en_n2_cerrado_en_sn1: 'Abierto en N2 y cerrado o anulado en SN1', cerrado_en_n2_abierto_en_sn1: 'Cerrado en N2 y abierto, aceptado o suspendido en SN1',
}

function CasesTable({ title, rows, total, empty, showMismatch }: { title: string; rows: CruceRow[]; total: number; empty: string; showMismatch?: boolean }) {
  return (
    <Box className="space-y-2">
      <Typography component="h3" className="text-[15px] font-bold text-brand-dark">{title} ({total})</Typography>
      {rows.length === 0 ? <Paper variant="outlined" className="rounded-xl px-5 py-4 text-sm text-muted">{empty}</Paper> : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl">
          <Table size="small" aria-label={title}>
            <TableHead><TableRow sx={headSx}><TableCell>Solicitud</TableCell><TableCell>Aplicación</TableCell><TableCell>Analista</TableCell><TableCell>Estado en N2</TableCell>{showMismatch && <><TableCell>Estado en SN1</TableCell><TableCell>Qué contradice</TableCell></>}</TableRow></TableHead>
            <TableBody>{rows.map((row) => (
              <TableRow key={row.request_id}><TableCell className="whitespace-nowrap font-medium">{row.request_id}</TableCell><TableCell>{row.application ?? '—'}</TableCell><TableCell>{row.owner_name ?? '—'}</TableCell><TableCell>{row.status}</TableCell>
                {showMismatch && <><TableCell>{row.sn1_status ?? '—'}</TableCell><TableCell>{row.mismatch ? MISMATCH[row.mismatch] ?? row.mismatch : '—'}</TableCell></>}</TableRow>
            ))}</TableBody>
          </Table>
        </TableContainer>
      )}
      {total > rows.length && <Typography className="text-xs text-slate-500">Se muestran los primeros {rows.length}. La lista completa está en Inconsistencias y en la Vista completa.</Typography>}
    </Box>
  )
}

/** Dedicated entry to load the Base SN1 sheet and see how it crosses with the cases of the analysts. */
function Sn1LoadPage() {
  const fetchCruce = useCallback(() => getSn1Cruce(), [])
  const { data, loading, error, reload } = useAsyncData(fetchCruce)
  return (
    <Box className="space-y-5">
      <ImportCard kind="helpeople" title="Cargar Base SN1" onDone={() => reload(true)}
        description="Sube el Excel (o CSV) con la hoja «Base SN1» y nada más. La plataforma une cada fila con los casos por IDSOLICITUD (si una solicitud aparece varias veces, gana la primera fila, igual que el Excel). A los casos que aparecen les actualiza el estado de SN1, el vencimiento, el SLA y la aplicación si faltaba; las solicitudes de N2 que no existen se crean o quedan «sin registrar» según el parámetro; las demás solo se guardan como copia de la base."
        hint="Columnas que se leen: IDSOLICITUD, ESTADO ORS, # ORDEN SERVICIO, ESTADO ORDEN, FECHA INICIO ORS, FECHA VENCIMIENTO SOLICITUD, NATURALEZA, SERVICIO (CAS), ACTIVIDAD, APLICACIÓN, USUARIO y NOMBRE USUARIO, USUARIO RADICA, RECIBIDA POR, USUARIO RESPONSABLE OT y su nombre, DESCRIPCION SOLICITUD, Cumplimiento SLA y FECHA CIERRE ORDEN SERVICIO. No se tocan el estado del caso ni la gestión del analista. Se puede repetir sin duplicar." />

      <Typography component="h3" className="text-[17px] font-bold text-brand-dark">Cruce con los casos de los analistas</Typography>
      {loading && !data ? <Box className="flex items-center gap-3 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
        : data && (
          <Box className="space-y-4">
            <Typography className="text-sm text-slate-700" aria-live="polite">
              {data.lastLoadedAt ? `Última carga terminada: ${formatDateTime(data.lastLoadedAt)}.` : 'Todavía no se ha cargado la Base SN1.'}{' '}
              De {data.open} casos abiertos de los analistas, {data.found} aparecen en la base y {data.open - data.found} no.
            </Typography>
            <Box className="flex flex-wrap gap-3" role="list" aria-label="Casos abiertos por estado en SN1">
              {SN1_STATES.map((state) => (
                <Paper key={state} variant="outlined" role="listitem" className="min-w-[150px] rounded-xl px-4 py-3">
                  <Typography className="text-2xl font-bold text-brand-dark">{data.byState[state]}</Typography>
                  <Typography className="text-xs text-slate-600">{state} en SN1</Typography>
                </Paper>
              ))}
              {data.otherStates > 0 && <Paper variant="outlined" role="listitem" className="min-w-[150px] rounded-xl px-4 py-3"><Typography className="text-2xl font-bold text-brand-dark">{data.otherStates}</Typography><Typography className="text-xs text-slate-600">Otro estado en SN1</Typography></Paper>}
            </Box>
            <CasesTable title="Estados que se contradicen" rows={data.mismatches} total={data.mismatchTotal} showMismatch empty="No hay casos cuyo estado en N2 contradiga al de SN1." />
            <CasesTable title="Casos abiertos que no aparecen en la base" rows={data.notFound} total={data.notFoundTotal} empty="Todos los casos abiertos aparecen en la Base SN1 cargada." />
          </Box>
        )}
    </Box>
  )
}

export default Sn1LoadPage
