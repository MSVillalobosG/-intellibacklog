import { useMemo, useState, type FormEvent } from 'react'
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem, Paper, Select,
  Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography, CircularProgress,
} from '@mui/material'
import { useAuth } from '../auth/authContext'
import { roleLabels, type RoleCode } from '../auth/roles'
import { useAsyncData } from '../../lib/useAsyncData'
import { adminUsersService } from './adminUsersService'

const listUsers = () => adminUsersService.list()
const ROLES: RoleCode[] = ['ANALYST_N2', 'LEADER_N2', 'ADMIN']

type Draft = { id?: string; email: string; fullName: string; username: string; role: RoleCode; password: string }
const emptyDraft: Draft = { email: '', fullName: '', username: '', role: 'ANALYST_N2', password: '' }

function formatAccess(value: string | null) {
  return value ? new Date(value).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca'
}

function UsersPage() {
  const { user: me } = useAuth()
  const { data, loading, error: loadError, reload } = useAsyncData(listUsers)
  const users = useMemo(() => data ?? [], [data])
  const [actionError, setActionError] = useState<string | null>(null)
  const error = actionError ?? loadError ?? null
  const [message, setMessage] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'inactive'>('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return users.filter((u) =>
      (!term || u.fullName.toLocaleLowerCase().includes(term) || u.username.includes(term) || (u.email ?? '').toLocaleLowerCase().includes(term))
      && (!statusFilter || (statusFilter === 'active') === u.isActive))
  }, [users, search, statusFilter])

  async function run(action: () => Promise<unknown>, success: string) {
    setMessage(null)
    try {
      await action()
      setMessage(success)
      reload(true)
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'La operación no se pudo completar.')
    }
  }

  async function submitDraft(event: FormEvent) {
    event.preventDefault()
    if (!draft || saving) return
    setDraftError(null)
    if (!draft.fullName.trim() || !draft.username.trim()) return setDraftError('Completa el nombre y el usuario.')
    if (!draft.id && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email) || draft.password.length < 10)) {
      return setDraftError('Ingresa un correo válido y una contraseña temporal de al menos 10 caracteres.')
    }
    setSaving(true)
    try {
      if (draft.id) await adminUsersService.updateProfile(draft.id, draft.fullName, draft.username)
      else await adminUsersService.create({ email: draft.email, fullName: draft.fullName, username: draft.username, role: draft.role, password: draft.password })
      setMessage(draft.id ? 'Perfil actualizado.' : 'Usuario creado.')
      setDraft(null)
      setActionError(null)
      reload(true)
    } catch (cause) {
      setDraftError(cause instanceof Error ? cause.message : 'La operación no se pudo completar.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box className="space-y-4">
      <Box className="flex flex-wrap items-center gap-3">
        <TextField size="small" label="Buscar por nombre, usuario o correo" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-[260px] flex-1" />
        <FormControl size="small" className="min-w-[160px]">
          <InputLabel id="user-status">Estado</InputLabel>
          <Select labelId="user-status" label="Estado" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <MenuItem value="">Todos</MenuItem><MenuItem value="active">Activos</MenuItem><MenuItem value="inactive">Inactivos</MenuItem>
          </Select>
        </FormControl>
        <Button variant="contained" onClick={() => { setDraft(emptyDraft); setDraftError(null) }}>Crear usuario</Button>
      </Box>
      {message && <Alert severity="success" onClose={() => setMessage(null)}>{message}</Alert>}
      {error && <Alert severity="error" onClose={() => setActionError(null)}>{error}</Alert>}

      {loading ? (
        <Box className="flex items-center gap-3 py-10 text-muted" role="status"><CircularProgress size={22} />Cargando usuarios…</Box>
      ) : (
        <TableContainer component={Paper} variant="outlined" className="rounded-xl shadow-card">
          <Table size="small" aria-label="Usuarios" sx={{ minWidth: 860 }}>
            <TableHead>
              <TableRow sx={{ '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700 } }}>
                <TableCell>Nombre</TableCell><TableCell>Usuario</TableCell><TableCell>Correo</TableCell><TableCell>Rol</TableCell>
                <TableCell>Último acceso</TableCell><TableCell>Activo</TableCell><TableCell align="right">Acciones</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted">No hay usuarios que coincidan.</TableCell></TableRow>}
              {visible.map((u) => {
                const isSelf = u.id === me?.id
                return (
                  <TableRow key={u.id} hover>
                    <TableCell className="font-medium">{u.fullName}</TableCell>
                    <TableCell>{u.username}</TableCell>
                    <TableCell>{u.email ?? '—'}</TableCell>
                    <TableCell>
                      <Select size="small" variant="standard" value={u.role ?? ''} disabled={isSelf} aria-label={`Rol de ${u.fullName}`}
                        onChange={(e) => void run(() => adminUsersService.setRole(u.id, e.target.value as RoleCode), 'Rol actualizado.')}>
                        {ROLES.map((role) => <MenuItem key={role} value={role}>{roleLabels[role]}</MenuItem>)}
                      </Select>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted">{formatAccess(u.lastSignInAt)}</TableCell>
                    <TableCell>
                      <Switch checked={u.isActive} disabled={isSelf} slotProps={{ input: { 'aria-label': `${u.isActive ? 'Desactivar' : 'Activar'} a ${u.fullName}` } }}
                        onChange={(e) => void run(() => adminUsersService.setActive(u.id, e.target.checked), e.target.checked ? 'Cuenta activada.' : 'Cuenta desactivada.')} />
                    </TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => { setDraft({ ...emptyDraft, id: u.id, email: u.email ?? '', fullName: u.fullName, username: u.username, role: u.role ?? 'ANALYST_N2' }); setDraftError(null) }}>Editar</Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={draft !== null} onClose={() => !saving && setDraft(null)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={submitDraft} noValidate>
          <DialogTitle>{draft?.id ? 'Editar usuario' : 'Crear usuario'}</DialogTitle>
          <DialogContent className="space-y-3 !pt-2">
            {draftError && <Alert severity="error" role="alert">{draftError}</Alert>}
            <TextField label="Nombre completo" fullWidth size="small" value={draft?.fullName ?? ''} onChange={(e) => setDraft((d) => d && { ...d, fullName: e.target.value })} />
            <TextField label="Usuario" fullWidth size="small" helperText="Minúsculas, números, punto, guion o guion bajo." value={draft?.username ?? ''} onChange={(e) => setDraft((d) => d && { ...d, username: e.target.value.toLowerCase() })} />
            {!draft?.id && (
              <>
                <TextField label="Correo electrónico" type="email" fullWidth size="small" value={draft?.email ?? ''} onChange={(e) => setDraft((d) => d && { ...d, email: e.target.value })} />
                <TextField label="Contraseña temporal" type="password" autoComplete="new-password" fullWidth size="small" helperText="Mínimo 10 caracteres. Compártela por un canal seguro." value={draft?.password ?? ''} onChange={(e) => setDraft((d) => d && { ...d, password: e.target.value })} />
                <FormControl size="small" fullWidth>
                  <InputLabel id="new-role">Rol</InputLabel>
                  <Select labelId="new-role" label="Rol" value={draft?.role ?? 'ANALYST_N2'} onChange={(e) => setDraft((d) => d && { ...d, role: e.target.value as RoleCode })}>
                    {ROLES.map((role) => <MenuItem key={role} value={role}>{roleLabels[role]}</MenuItem>)}
                  </Select>
                </FormControl>
              </>
            )}
          </DialogContent>
          <DialogActions className="px-6 pb-4">
            <Button onClick={() => setDraft(null)} disabled={saving} color="inherit">Cancelar</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>{saving ? 'Guardando…' : 'Guardar'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Typography component="p" className="text-xs text-muted">Las operaciones se validan en el servidor: solo un administrador activo puede ejecutarlas.</Typography>
    </Box>
  )
}

export default UsersPage
