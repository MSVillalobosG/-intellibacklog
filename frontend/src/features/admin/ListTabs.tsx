import { useCallback, useState } from 'react'
import { Box, Button, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material'
import * as admin from './adminService'
import { useAsyncData } from '../../lib/useAsyncData'
import { ActiveSwitch, EditableName, OrderInput, Section } from './catalogParts'
import { headSx, useAction } from './catalogHelpers'

const MANAGEMENT_CATEGORIES = [
  { value: 'en_gestion', label: 'En gestión (Mis casos asignados)' }, { value: 'pendiente_tercero', label: 'Pendiente de tercero (Casos pendientes)' },
  { value: 'escalado', label: 'Escalado (Casos escalados)' },
]
const SYSTEM_STATE_REASON = 'Este nombre lo usan las reglas del sistema; no se renombra ni se desactiva.'
const SYSTEM_CASE_STATUSES = ['Abierta', 'Aceptada', 'Pendiente por Aceptación', 'Suspendida', 'Cerrada', 'Anulada']
const CASE_STATUS_REASON = 'Este estado lo usan la importación de SN1 y las inconsistencias; no se renombra ni se desactiva.'
const table = (cls = '') => `rounded-xl ${cls}`

/** ESTADO de gestión (Excel: parametros, columna ESTADO). */
export function ManagementStatusesTab() {
  const fetchData = useCallback(() => admin.listStatuses(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  const [category, setCategory] = useState('pendiente_tercero')
  const system = (s: admin.StatusRow) => s.is_closing || ['Escalado Al Proveedor', 'Diagnostico SN2'].includes(s.name)
  const nextOrder = Math.max(0, ...(data ?? []).map((s) => s.sort_order)) + 1
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo estado de gestión" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select size="small" label="Categoría (menú)" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 280 }}>
          {MANAGEMENT_CATEGORIES.map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { if (await run(() => admin.createStatus(name, category, nextOrder))) setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">Renombrar un estado actualiza también los casos que ya lo tienen. La categoría decide en qué bandeja aparece el caso. Los estados con candado los usan las reglas del sistema.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Estados de gestión">
        <TableHead><TableRow sx={headSx}><TableCell>Orden</TableCell><TableCell>Estado</TableCell><TableCell>Categoría</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((s) => (
          <TableRow key={s.id}>
            <TableCell><OrderInput value={s.sort_order} label={s.name} disabled={busy} onSave={(n) => run(() => admin.setStatusOrder(s.id, n))} /></TableCell>
            <TableCell><EditableName value={s.name} disabled={busy} lockedReason={system(s) ? SYSTEM_STATE_REASON : undefined} onSave={(n) => run(() => admin.renameStatus(s.id, n))} />{s.is_closing && <span className="text-xs text-slate-500">cierra el caso</span>}</TableCell>
            <TableCell>{s.is_closing ? 'Resueltos y cerrados' : (
              <TextField select size="small" value={s.category} disabled={busy} sx={{ minWidth: 280 }} onChange={(e) => run(() => admin.setStatusCategory(s.id, e.target.value))} slotProps={{ htmlInput: { 'aria-label': `Categoría de ${s.name}` } }}>
                {MANAGEMENT_CATEGORIES.map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
              </TextField>)}</TableCell>
            <TableCell align="center"><ActiveSwitch checked={s.is_active} label={s.name} disabled={busy || system(s)} onChange={(v) => run(() => admin.setStatusActive(s.id, v))} /></TableCell>
          </TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

/** APLICACIÓN → PROVEEDOR (Excel: parametros, columnas APLICACIÓN y PROVEEDOR). Providers are listed below the applications. */
export function ApplicationsProvidersTab() {
  const fetchApps = useCallback(() => admin.listApplications(), [])
  const fetchProviders = useCallback(() => admin.listProviders(), [])
  const { data, loading, error, reload } = useAsyncData(fetchApps)
  const { data: providers, reload: reloadProviders } = useAsyncData(fetchProviders)
  const { run, busy, error: actionError } = useAction(() => { reload(true); reloadProviders(true) })
  const [name, setName] = useState('')
  const [provider, setProvider] = useState('')
  const [newProvider, setNewProvider] = useState('')
  const [aliasFor, setAliasFor] = useState<Record<string, string>>({})
  const activeProviders = (providers ?? []).filter((p) => p.is_active)
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nueva aplicación" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select size="small" label="Proveedor" value={provider} onChange={(e) => setProvider(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Sin proveedor</MenuItem>{activeProviders.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { if (await run(() => admin.createApplication(name, provider || null))) setName('') }}>Agregar aplicación</Button>
      </Box>
      <Typography className="text-xs text-slate-500">Renombrar una aplicación actualiza los casos que ya la tienen y deja el nombre anterior como equivalencia, para que el reporte de Helpeople siga reconociéndola. El proveedor se asigna solo cuando el caso se escala al proveedor.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Aplicaciones">
        <TableHead><TableRow sx={headSx}><TableCell>Aplicación</TableCell><TableCell>Proveedor</TableCell><TableCell>Equivalencias de nombre</TableCell><TableCell align="center">Activa</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((a) => (
          <TableRow key={a.id}>
            <TableCell className="whitespace-nowrap"><EditableName value={a.name} disabled={busy} onSave={(n) => run(() => admin.renameApplication(a.id, n))} /></TableCell>
            <TableCell>
              <TextField select size="small" value={a.provider_id ?? ''} disabled={busy} onChange={(e) => run(() => admin.setApplicationProvider(a.id, e.target.value || null))} sx={{ minWidth: 170 }} slotProps={{ htmlInput: { 'aria-label': `Proveedor de ${a.name}` } }}>
                <MenuItem value="">Sin proveedor</MenuItem>{activeProviders.concat((providers ?? []).filter((p) => !p.is_active && p.id === a.provider_id)).map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
            </TableCell>
            <TableCell>
              <Box className="flex flex-wrap items-center gap-1">
                {a.application_aliases.map((x) => <span key={x.alias} className="rounded bg-tint px-2 py-0.5 text-xs text-brand">{x.alias}</span>)}
                <TextField size="small" placeholder="Agregar equivalencia" value={aliasFor[a.id] ?? ''} onChange={(e) => setAliasFor((c) => ({ ...c, [a.id]: e.target.value }))}
                  onKeyDown={async (e) => { if (e.key === 'Enter' && aliasFor[a.id]?.trim()) { e.preventDefault(); if (await run(() => admin.addAlias(a.id, aliasFor[a.id]))) setAliasFor((c) => ({ ...c, [a.id]: '' })) } }}
                  slotProps={{ htmlInput: { 'aria-label': `Equivalencia de nombre para ${a.name}` } }} sx={{ width: 190 }} />
              </Box>
            </TableCell>
            <TableCell align="center"><ActiveSwitch checked={a.is_active} label={a.name} disabled={busy} onChange={(v) => run(() => admin.setApplicationActive(a.id, v))} /></TableCell>
          </TableRow>
        ))}</TableBody></Table></TableContainer>

      <Typography className="pt-2 text-sm font-semibold">Proveedores</Typography>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo proveedor" value={newProvider} onChange={(e) => setNewProvider(e.target.value)} />
        <Button variant="contained" disabled={busy || !newProvider.trim()} onClick={async () => { if (await run(() => admin.createProvider(newProvider))) setNewProvider('') }}>Agregar proveedor</Button>
      </Box>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Proveedores">
        <TableHead><TableRow sx={headSx}><TableCell>Proveedor</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(providers ?? []).map((p) => (
          <TableRow key={p.id}><TableCell><EditableName value={p.name} disabled={busy} onSave={(n) => run(() => admin.renameProvider(p.id, n))} /></TableCell>
            <TableCell align="center"><ActiveSwitch checked={p.is_active} label={p.name} disabled={busy} onChange={(v) => run(() => admin.setProviderActive(p.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

/** TIPOERROR (Excel: parametros, columna TIPOERROR). */
export function ErrorTypesTab() {
  const fetchData = useCallback(() => admin.listErrorTypes(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo tipo de error" value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { if (await run(() => admin.createErrorType(name))) setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">Renombrar un tipo de error actualiza también los casos que ya lo tienen.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Tipos de error">
        <TableHead><TableRow sx={headSx}><TableCell>Tipo de error</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((t) => (
          <TableRow key={t.id}><TableCell><EditableName value={t.name} disabled={busy} onSave={(n) => run(() => admin.renameErrorType(t.id, n))} /></TableCell>
            <TableCell align="center"><ActiveSwitch checked={t.is_active} label={t.name} disabled={busy} onChange={(v) => run(() => admin.setErrorTypeActive(t.id, v))} /></TableCell></TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

/** ESTADOCASO (Excel: parametros, columna ESTADOCASO) = case_status del caso. */
export function CaseStatusesTab() {
  const fetchData = useCallback(() => admin.listCaseStatuses(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  const nextOrder = Math.max(0, ...(data ?? []).map((s) => s.sort_order)) + 1
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo estado del caso" value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { if (await run(() => admin.createCaseStatus(name, nextOrder))) setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">Es la lista del campo ESTADO CASO que elige el analista. Un estado desactivado deja de ofrecerse, pero los casos que ya lo tienen lo conservan. Los estados con candado los usa la importación de SN1.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Estados del caso">
        <TableHead><TableRow sx={headSx}><TableCell>Orden</TableCell><TableCell>Estado del caso</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((s) => {
          const locked = SYSTEM_CASE_STATUSES.includes(s.name)
          return (
            <TableRow key={s.name}>
              <TableCell><OrderInput value={s.sort_order} label={s.name} disabled={busy} onSave={(n) => run(() => admin.setCaseStatusOrder(s.name, n))} /></TableCell>
              <TableCell><EditableName value={s.name} disabled={busy} lockedReason={locked ? CASE_STATUS_REASON : undefined} onSave={(n) => run(() => admin.renameCaseStatus(s.name, n))} /></TableCell>
              <TableCell align="center"><ActiveSwitch checked={s.is_active} label={s.name} disabled={busy || locked} onChange={(v) => run(() => admin.setCaseStatusActive(s.name, v))} /></TableCell>
            </TableRow>
          )
        })}</TableBody></Table></TableContainer>
    </Section>
  )
}

/** Groups of root cause (Excel: parametros, CAUSARAIZ groups). Each group says which KPI it counts for. */
export function RootCauseGroupsTab() {
  const fetchData = useCallback(() => admin.listRootCauseGroups(), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  const { run, busy, error: actionError } = useAction(() => reload(true))
  const [name, setName] = useState('')
  const [bucket, setBucket] = useState<admin.GroupBucket>('otro')
  const nextOrder = Math.max(0, ...(data ?? []).map((g) => g.sort_order)) + 1
  const buckets = Object.entries(admin.BUCKET_LABELS) as [admin.GroupBucket, string][]
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={actionError}>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField size="small" label="Nuevo grupo de causa raíz" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select size="small" label="Cuenta para el indicador" value={bucket} onChange={(e) => setBucket(e.target.value as admin.GroupBucket)} sx={{ minWidth: 330 }}>
          {buckets.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={busy || !name.trim()} onClick={async () => { if (await run(() => admin.createRootCauseGroup(name, bucket, nextOrder))) setName('') }}>Agregar</Button>
      </Box>
      <Typography className="text-xs text-slate-500">Los grupos se usan al registrar las causas raíz (pestaña Catálogos → Causas raíz). El indicador decide si sus casos cuentan en el porcentaje tecnológico o no tecnológico del tablero; no se cambia cuando el grupo ya tiene causas. Los grupos base no se desactivan.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Grupos de causa raíz">
        <TableHead><TableRow sx={headSx}><TableCell>Grupo</TableCell><TableCell>Cuenta para el indicador</TableCell><TableCell align="center">Activo</TableCell></TableRow></TableHead>
        <TableBody>{(data ?? []).map((g) => (
          <TableRow key={g.id}>
            <TableCell><EditableName value={g.name} disabled={busy} onSave={(n) => run(() => admin.renameRootCauseGroup(g.id, n))} />{g.is_base && <span className="text-xs text-slate-500">base</span>}</TableCell>
            <TableCell>
              <TextField select size="small" value={g.bucket} disabled={busy} sx={{ minWidth: 330 }} onChange={(e) => run(() => admin.setRootCauseGroupBucket(g.id, e.target.value as admin.GroupBucket))} slotProps={{ htmlInput: { 'aria-label': `Indicador de ${g.name}` } }}>
                {buckets.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
            </TableCell>
            <TableCell align="center"><ActiveSwitch checked={g.is_active} label={g.name} disabled={busy || g.is_base} onChange={(v) => run(() => admin.setRootCauseGroupActive(g.id, v))} /></TableCell>
          </TableRow>
        ))}</TableBody></Table></TableContainer>
    </Section>
  )
}

/** RESPUESTA Sí/No (Excel: parametros, columna RESPUESTA). Fixed by design: the rules (outage minutes, provider reply) depend on it. */
export function YesNoTab() {
  return (
    <Box className="space-y-2">
      <Typography className="text-sm">Las respuestas <b>Sí</b> y <b>No</b> son fijas: las reglas de «Se indispuso el servicio» y «Respuesta del proveedor» dependen de ellas, por eso no se renombran ni se amplían.</Typography>
      <Typography className="text-xs text-slate-500">La lista de «Primera respuesta» 1 a 9 del Excel no se incluye: la primera respuesta N2 ahora se calcula sola con la fecha del primer cambio del analista asignado.</Typography>
    </Box>
  )
}

/** Who changed which catalog entry and when (insert-only log kept by the database). */
export function ChangeHistoryTab() {
  const fetchData = useCallback(() => admin.listCatalogChanges(100), [])
  const { data, loading, error, reload } = useAsyncData(fetchData)
  return (
    <Section loading={loading} error={error} onRetry={() => reload()} actionError={null}>
      <Typography className="text-xs text-slate-500">Últimos 100 cambios en las listas. Este historial no se puede modificar.</Typography>
      <TableContainer component={Paper} variant="outlined" className={table()}><Table size="small" aria-label="Historial de cambios">
        <TableHead><TableRow sx={headSx}><TableCell>Fecha</TableCell><TableCell>Quién</TableCell><TableCell>Lista</TableCell><TableCell>Acción</TableCell><TableCell>Antes</TableCell><TableCell>Después</TableCell></TableRow></TableHead>
        <TableBody>
          {(data ?? []).map((c) => (
            <TableRow key={c.id}><TableCell className="whitespace-nowrap">{new Date(c.created_at).toLocaleString('es-CO')}</TableCell><TableCell>{c.actor_name}</TableCell>
              <TableCell>{c.catalog}</TableCell><TableCell>{c.action}</TableCell><TableCell>{c.old_value ?? c.entity}</TableCell><TableCell>{c.new_value ?? ''}</TableCell></TableRow>
          ))}
          {!data?.length && <TableRow><TableCell colSpan={6} className="text-slate-500">Todavía no hay cambios registrados.</TableCell></TableRow>}
        </TableBody></Table></TableContainer>
    </Section>
  )
}
