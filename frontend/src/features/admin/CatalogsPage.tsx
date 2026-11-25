import { useCallback, useMemo, useState } from 'react'
import {
  Box, Button, FormControl, InputLabel, MenuItem, Paper, Select, Table, TableBody, TableCell, TableContainer, TableHead,
  TablePagination, TableRow, TextField, Typography,
} from '@mui/material'
import * as admin from './adminService'
import { useAsyncData } from '../../lib/useAsyncData'
import { useAuth } from '../auth/authContext'
import { ActiveSwitch, Section } from './catalogParts'
import { headSx, useAction } from './catalogHelpers'

function RootCausesTab() {
  const [application, setApplication] = useState('')
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<'' | 'true' | 'false'>('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [form, setForm] = useState({ application_id: '', code: '', group_name: 'Tecnológico', final_cause: '' })
  const query = useMemo(() => ({ application, search, active, page, pageSize }), [application, search, active, page, pageSize])
  const fetchData = useCallback(() => admin.listRootCauses(query), [query])
  const fetchApps = useCallback(() => admin.listApplications(), [])
  const fetchGroups = useCallback(() => admin.listRootCauseGroups(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { data: apps } = useAsyncData(fetchApps)
  const { data: groups } = useAsyncData(fetchGroups)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const { can } = useAuth()
  const total = data?.total ?? 0
  const valid = form.application_id && form.code.trim() && form.final_cause.trim()
  return (
    <Section loading={loading && !data} error={error} onRetry={() => reload()} actionError={actionError}>
      <Paper variant="outlined" className="space-y-2 rounded-xl p-3">
        <Typography className="text-sm font-semibold">Nueva causa raíz</Typography>
        <Box className="grid grid-cols-1 gap-2 md:grid-cols-[200px_110px_170px_minmax(0,1fr)_auto] md:items-center">
          <TextField select size="small" label="Aplicación" value={form.application_id} onChange={(e) => setForm({ ...form, application_id: e.target.value })}>
            {(apps ?? []).filter((a) => a.is_active).map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Código" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <TextField select size="small" label="Grupo" value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })}>
            {(groups ?? []).filter((g) => g.is_active).map((g) => <MenuItem key={g.id} value={g.name}>{g.name}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Causa final (se usa en el backlog)" value={form.final_cause} onChange={(e) => setForm({ ...form, final_cause: e.target.value })} />
          <Button variant="contained" disabled={busy || !valid} onClick={async () => { await run(() => admin.createRootCause(form)); setForm({ ...form, code: '', final_cause: '' }) }}>Agregar</Button>
        </Box>
      </Paper>
      <Box className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <FormControl size="small"><InputLabel id="rc-app">Aplicación</InputLabel>
          <Select labelId="rc-app" label="Aplicación" value={application} onChange={(e) => { setApplication(e.target.value); setPage(0) }}>
            <MenuItem value="">Todas</MenuItem>{(apps ?? []).map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
          </Select></FormControl>
        <TextField size="small" label="Buscar por código o texto" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
        <FormControl size="small"><InputLabel id="rc-active">Estado</InputLabel>
          <Select labelId="rc-active" label="Estado" value={active} onChange={(e) => { setActive(e.target.value as typeof active); setPage(0) }}>
            <MenuItem value="">Todas</MenuItem><MenuItem value="true">Activas</MenuItem><MenuItem value="false">Desactivadas</MenuItem>
          </Select></FormControl>
      </Box>
      <Typography className="text-xs text-slate-500" aria-live="polite">{total} causas raíz. Una causa no se modifica ni se borra porque los casos ya la usan: se desactiva.</Typography>
      <TableContainer component={Paper} variant="outlined" className="rounded-xl"><Table size="small" aria-label="Causas raíz">
        <TableHead><TableRow sx={headSx}><TableCell>Aplicación</TableCell><TableCell>Código</TableCell><TableCell>Grupo</TableCell><TableCell>Causa final</TableCell><TableCell align="center">Activa</TableCell></TableRow></TableHead>
        <TableBody>{(data?.rows ?? []).map((r) => (
          <TableRow key={r.id}><TableCell className="whitespace-nowrap">{r.applications?.name}</TableCell><TableCell className="whitespace-nowrap font-medium">{r.code}</TableCell><TableCell className="whitespace-nowrap">{r.group_name}</TableCell>
            <TableCell className="max-w-[520px]">{r.final_cause}</TableCell>
            <TableCell align="center"><ActiveSwitch checked={r.is_active} label={`${r.code} ${r.final_cause.slice(0, 30)}`} disabled={busy || !can('catalogs.manage')} onChange={(v) => run(() => admin.setRootCauseActive(r.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table>
        <TablePagination component="div" count={total} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50]} labelRowsPerPage="Filas"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} onPageChange={(_, next) => setPage(next)} onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }} />
      </TableContainer>
    </Section>
  )
}

function CatalogsPage() {
  const { can } = useAuth()
  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">
        {can('catalogs.manage')
          ? 'Las causas raíz se activan y desactivan, nunca se borran, para no perder la trazabilidad de los casos que ya las usan. Los demás catálogos (estados, aplicaciones, tipos de error, grupos) se administran en Parámetros.'
          : 'Como líder N2 puedes crear causas raíz nuevas; los analistas eligen entre todas las activas. Activarlas o desactivarlas lo hace el administrador.'}
      </Typography>
      <RootCausesTab />
    </Box>
  )
}

export default CatalogsPage
