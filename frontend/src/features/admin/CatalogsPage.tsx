import { useCallback, useMemo, useState, type ReactNode } from 'react'
import {
  Alert, Box, Button, CircularProgress, FormControl, InputLabel, MenuItem, Paper, Select, Switch, Tab, Table, TableBody, TableCell, TableContainer, TableHead,
  TablePagination, TableRow, Tabs, TextField, Typography,
} from '@mui/material'
import * as admin from './adminService'
import { useAsyncData } from '../../lib/useAsyncData'

const headSx = { '& th': { backgroundColor: '#f8fafd', fontWeight: 600, whiteSpace: 'nowrap' } }
const categories = [
  { value: 'en_gestion', label: 'En gestión (Mis casos asignados)' }, { value: 'pendiente_tercero', label: 'Pendiente de tercero (Casos pendientes)' },
  { value: 'escalado', label: 'Escalado (Casos escalados)' },
]

/** Runs a change, shows its error (the database messages are already written for the user) and reloads the list. */
function useAction(reload: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function run(change: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await change(); reload() } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar. Inténtalo de nuevo.') } finally { setBusy(false) }
    return true
  }
  return { error, busy, run, clear: () => setError(null) }
}

function Section({ loading, error, onRetry, actionError, children }: { loading: boolean; error?: string; onRetry: () => void; actionError: string | null; children: ReactNode }) {
  return (
    <Box className="space-y-3">
      {actionError && <Alert severity="error" role="alert">{actionError}</Alert>}
      {loading ? <Box className="flex items-center gap-3 py-6 text-muted" role="status"><CircularProgress size={20} />Cargando…</Box>
        : error ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Reintentar</Button>}>{error}</Alert> : children}
    </Box>
  )
}

function ActiveSwitch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: (value: boolean) => void }) {
  return <Switch checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} slotProps={{ input: { 'aria-label': `${checked ? 'Desactivar' : 'Activar'} ${label}` } }} />
}

function ProvidersTab() {
  const fetchData = useCallback(() => admin.listProviders(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo proveedor" value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { await run(() => admin.createProvider(name)); setName('') }}>Agregar</Button>
      </Box>
      <TableContainer component={Paper} variant="outlined" className="rounded-xl"><Table size="small" aria-label="Proveedores">
        <TableHead><TableRow sx={headSx}><TableCell>Proveedor</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((p) => (
          <TableRow key={p.id}><TableCell>{p.name}</TableCell><TableCell align="center"><ActiveSwitch checked={p.is_active} label={p.name} disabled={busy} onChange={(v) => run(() => admin.setProviderActive(p.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

function ApplicationsTab() {
  const fetchApps = useCallback(() => admin.listApplications(), [])
  const fetchProviders = useCallback(() => admin.listProviders(), [])
  const { data, loading, error, reload } = useAsyncData(fetchApps)
  const { data: providers } = useAsyncData(fetchProviders)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  const [provider, setProvider] = useState('')
  const [aliasFor, setAliasFor] = useState<Record<string, string>>({})
  const activeProviders = (providers ?? []).filter((p) => p.is_active)
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nueva aplicación" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select size="small" label="Proveedor" value={provider} onChange={(e) => setProvider(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Sin proveedor</MenuItem>{activeProviders.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { await run(() => admin.createApplication(name, provider || null)); setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">El nombre de una aplicación no se cambia (los casos lo usan): agrega una equivalencia para otra grafía. El proveedor se asigna solo cuando el caso se escala al proveedor.</Typography>
      <TableContainer component={Paper} variant="outlined" className="rounded-xl"><Table size="small" aria-label="Aplicaciones">
        <TableHead><TableRow sx={headSx}><TableCell>Aplicación</TableCell><TableCell>Proveedor</TableCell><TableCell>Equivalencias de nombre</TableCell><TableCell align="center">Activa</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((a) => (
          <TableRow key={a.id}>
            <TableCell className="whitespace-nowrap font-medium">{a.name}</TableCell>
            <TableCell>
              <TextField select size="small" value={a.provider_id ?? ''} disabled={busy} onChange={(e) => run(() => admin.setApplicationProvider(a.id, e.target.value || null))} sx={{ minWidth: 170 }} slotProps={{ htmlInput: { 'aria-label': `Proveedor de ${a.name}` } }}>
                <MenuItem value="">Sin proveedor</MenuItem>{activeProviders.concat((providers ?? []).filter((p) => !p.is_active && p.id === a.provider_id)).map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
            </TableCell>
            <TableCell>
              <Box className="flex flex-wrap items-center gap-1">
                {a.application_aliases.map((x) => <span key={x.alias} className="rounded bg-tint px-2 py-0.5 text-xs text-brand">{x.alias}</span>)}
                <TextField size="small" placeholder="Agregar equivalencia" value={aliasFor[a.id] ?? ''} onChange={(e) => setAliasFor((c) => ({ ...c, [a.id]: e.target.value }))}
                  onKeyDown={async (e) => { if (e.key === 'Enter' && aliasFor[a.id]?.trim()) { e.preventDefault(); await run(() => admin.addAlias(a.id, aliasFor[a.id])); setAliasFor((c) => ({ ...c, [a.id]: '' })) } }}
                  slotProps={{ htmlInput: { 'aria-label': `Equivalencia de nombre para ${a.name}` } }} sx={{ width: 190 }} />
              </Box>
            </TableCell>
            <TableCell align="center"><ActiveSwitch checked={a.is_active} label={a.name} disabled={busy} onChange={(v) => run(() => admin.setApplicationActive(a.id, v))} /></TableCell>
          </TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

function StatusesTab() {
  const fetchData = useCallback(() => admin.listStatuses(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  const [category, setCategory] = useState('pendiente_tercero')
  const system = (s: admin.StatusRow) => s.is_closing || ['Escalado Al Proveedor', 'Diagnostico SN2'].includes(s.name)
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo estado de gestión" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select size="small" label="Categoría (menú)" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 280 }}>
          {categories.map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { await run(() => admin.createStatus(name, category, (data?.length ?? 0) + 1)); setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">La categoría decide en qué bandeja aparece el caso. Un estado no se renombra ni cambia de categoría; los que usan las reglas del sistema no se desactivan.</Typography>
      <TableContainer component={Paper} variant="outlined" className="rounded-xl"><Table size="small" aria-label="Estados de gestión">
        <TableHead><TableRow sx={headSx}><TableCell>Orden</TableCell><TableCell>Estado</TableCell><TableCell>Categoría</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((s) => (
          <TableRow key={s.id}><TableCell>{s.sort_order}</TableCell><TableCell className="font-medium">{s.name}{s.is_closing ? ' (cierra el caso)' : ''}</TableCell>
            <TableCell>{s.is_closing ? 'Resueltos y cerrados' : categories.find((c) => c.value === s.category)?.label ?? s.category}</TableCell>
            <TableCell align="center"><ActiveSwitch checked={s.is_active} label={s.name} disabled={busy || system(s)} onChange={(v) => run(() => admin.setStatusActive(s.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

function ErrorTypesTab() {
  const fetchData = useCallback(() => admin.listErrorTypes(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo tipo de error" value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { await run(() => admin.createErrorType(name)); setName('') }}>Agregar</Button>
      </Box>
      <TableContainer component={Paper} variant="outlined" className="rounded-xl"><Table size="small" aria-label="Tipos de error">
        <TableHead><TableRow sx={headSx}><TableCell>Tipo de error</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((t) => (
          <TableRow key={t.id}><TableCell>{t.name}</TableCell><TableCell align="center"><ActiveSwitch checked={t.is_active} label={t.name} disabled={busy} onChange={(v) => run(() => admin.setErrorTypeActive(t.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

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
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { data: apps } = useAsyncData(fetchApps)
  const { run, busy, error: actionError } = useAction(() => reload(true))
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
            <MenuItem value="Tecnológico">Tecnológico</MenuItem><MenuItem value="No tecnológico">No tecnológico</MenuItem>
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
            <TableCell align="center"><ActiveSwitch checked={r.is_active} label={`${r.code} ${r.final_cause.slice(0, 30)}`} disabled={busy} onChange={(v) => run(() => admin.setRootCauseActive(r.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table>
        <TablePagination component="div" count={total} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50]} labelRowsPerPage="Filas"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} onPageChange={(_, next) => setPage(next)} onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }} />
      </TableContainer>
    </Section>
  )
}

const TABS = [
  { id: 'aplicaciones', label: 'Aplicaciones', panel: <ApplicationsTab /> }, { id: 'proveedores', label: 'Proveedores', panel: <ProvidersTab /> },
  { id: 'estados', label: 'Estados de gestión', panel: <StatusesTab /> }, { id: 'errores', label: 'Tipos de error', panel: <ErrorTypesTab /> },
  { id: 'causas', label: 'Causas raíz', panel: <RootCausesTab /> },
]

function CatalogsPage() {
  const [tab, setTab] = useState('aplicaciones')
  return (
    <Box className="space-y-4">
      <Typography component="p" className="text-sm text-muted">Los catálogos se activan y desactivan, nunca se borran, para no perder la trazabilidad de los casos que ya los usan.</Typography>
      <Tabs value={tab} onChange={(_, next: string) => setTab(next)} variant="scrollable" scrollButtons="auto" aria-label="Catálogos">
        {TABS.map((t) => <Tab key={t.id} value={t.id} label={t.label} id={`cat-${t.id}`} aria-controls={`panel-cat-${t.id}`} />)}
      </Tabs>
      {TABS.filter((t) => t.id === tab).map((t) => <Box key={t.id} role="tabpanel" id={`panel-cat-${t.id}`} aria-labelledby={`cat-${t.id}`}>{t.panel}</Box>)}
    </Box>
  )
}

export default CatalogsPage
