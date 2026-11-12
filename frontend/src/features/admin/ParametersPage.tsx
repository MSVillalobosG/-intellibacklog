import { useCallback, useState } from 'react'
import { Alert, Box, Button, CircularProgress, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { listParameters, updateParameter, type ParameterRow } from './adminService'
import { useAsyncData } from '../../lib/useAsyncData'

type Spec = { label: string; help: string; kind: 'number' | 'select' | 'fixed'; options?: { value: string; label: string }[]; unit?: string }

/** Names and allowed values of each parameter; the database validates them again. Options not built yet are shown as fixed. */
const SPECS: Record<string, Spec> = {
  days_without_management: { label: 'Días sin gestión', help: 'Un caso abierto sin movimiento por más de estos días aparece en Inconsistencias.', kind: 'number', unit: 'días' },
  days_without_provider_response: { label: 'Días sin respuesta del proveedor', help: 'Un caso escalado al proveedor sin respuesta por más de estos días aparece en Inconsistencias.', kind: 'number', unit: 'días' },
  hours_due_soon: { label: 'Horas para «por vencer»', help: 'Ventana para considerar que un caso está por vencer (hoy el semáforo usa hoy y 2 días).', kind: 'number', unit: 'horas' },
  helpeople_owner_column: { label: 'Columna del dueño en el reporte de Helpeople', help: 'Con qué columna se decide si una solicitud nueva es de N2 y quién es su dueño.', kind: 'select',
    options: [{ value: 'USUARIO RADICA', label: 'USUARIO RADICA' }, { value: 'USUARIO RESPONSABLE OT', label: 'USUARIO RESPONSABLE OT' }] },
  helpeople_unregistered_mode: { label: 'Solicitudes de N2 que no existen en la plataforma', help: 'Qué hacer al importar el reporte de Helpeople.', kind: 'select',
    options: [{ value: 'sin_registrar', label: 'Dejarlas «sin registrar»' }, { value: 'crear', label: 'Crear el caso' }] },
  solution_time_mode: { label: 'Cálculo del tiempo de solución', help: 'Minutos calendario. El horario hábil queda pendiente de confirmar con el líder.', kind: 'fixed' },
  first_response_rule: { label: 'Primera respuesta SN2', help: 'El primer cambio real del analista N2 asignado al caso. No cuentan el líder, otros usuarios, las reasignaciones ni las importaciones. Regla aprobada; la valida la base de datos.', kind: 'fixed' },
  priority_source: { label: 'Quién define la prioridad', help: 'El analista. Tomarla de Helpeople queda pendiente de confirmar.', kind: 'fixed' },
}
const fixedText: Record<string, string> = { calendario: 'Minutos calendario', primer_evento: 'Primer cambio del analista asignado', analista: 'El analista' }

function ParameterRowEditor({ row, spec, onSaved }: { row: ParameterRow; spec: Spec; onSaved: () => void }) {
  const [value, setValue] = useState(row.value)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function save() {
    setBusy(true); setMessage(null)
    try {
      await updateParameter(row.key, value)
      setMessage({ ok: true, text: 'Guardado.' })
      onSaved()
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'No se pudo guardar.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <TableRow>
      <TableCell className="align-top"><Typography className="text-sm font-semibold">{spec.label}</Typography><Typography className="text-xs text-slate-500">{spec.help}</Typography></TableCell>
      <TableCell className="min-w-[280px] align-top">
        {spec.kind === 'fixed' ? <Typography className="text-sm">{fixedText[row.value] ?? row.value}</Typography> : spec.kind === 'select' ? (
          <TextField select size="small" fullWidth value={value} onChange={(e) => setValue(e.target.value)} slotProps={{ htmlInput: { 'aria-label': spec.label } }}>
            {spec.options?.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
          </TextField>
        ) : (
          <TextField size="small" type="number" value={value} onChange={(e) => setValue(e.target.value)} slotProps={{ htmlInput: { 'aria-label': spec.label, min: 1 }, input: { endAdornment: <span className="text-xs text-slate-500">{spec.unit}</span> } }} />
        )}
        {message && <Typography role="status" className={`mt-1 text-xs ${message.ok ? 'text-ok' : 'text-red-600'}`}>{message.text}</Typography>}
      </TableCell>
      <TableCell className="align-top">
        {spec.kind !== 'fixed' && <Button variant="contained" size="small" disabled={busy || value === row.value} onClick={save} startIcon={busy ? <CircularProgress size={14} color="inherit" /> : undefined}>Guardar</Button>}
      </TableCell>
    </TableRow>
  )
}

function ParametersPage() {
  const fetchParams = useCallback(() => listParameters(), [])
  const { data, loading, error, reload } = useAsyncData(fetchParams)
  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">Valores que usan las inconsistencias y la importación de Helpeople. Los cambios se validan en la base de datos.</Typography>
      {loading ? <Box className="flex items-center gap-3 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{error}</Alert>
        : (
          <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
            <Table size="small" aria-label="Parámetros">
              <TableHead><TableRow sx={{ '& th': { backgroundColor: '#f8fafd', fontWeight: 600 } }}><TableCell>Parámetro</TableCell><TableCell>Valor</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {(data ?? []).filter((row) => SPECS[row.key]).map((row) => <ParameterRowEditor key={`${row.key}-${row.value}`} row={row} spec={SPECS[row.key]} onSaved={() => reload(true)} />)}
              </TableBody>
            </Table>
          </TableContainer>
        )}
    </Box>
  )
}

export default ParametersPage
