import { Box, Paper, Typography } from '@mui/material'
import { useAuth } from './authContext'
import { roleLabels } from './roles'

function ProfilePage() {
  const { user, mode } = useAuth()
  if (!user) return null
  const rows: [string, string][] = [
    ['Nombre', user.fullName],
    ['Usuario', user.username],
    ['Correo', user.email || 'No disponible'],
    ['Rol', user.roles.map((role) => roleLabels[role]).join(', ')],
  ]
  return (
    <Box className="max-w-2xl space-y-4">
      <Paper variant="outlined" className="rounded-xl p-5 shadow-card">
        <Box component="dl" className="m-0 divide-y divide-line">
          {rows.map(([label, value]) => (
            <Box key={label} className="flex justify-between gap-4 py-3 text-sm">
              <dt className="text-muted">{label}</dt>
              <dd className="m-0 font-medium text-ink">{value}</dd>
            </Box>
          ))}
        </Box>
      </Paper>
      <Paper variant="outlined" className="rounded-xl p-5 shadow-card">
        <Typography component="h2" className="mb-2 text-base font-bold text-brand-dark">Permisos de tu rol</Typography>
        <Box className="flex flex-wrap gap-2">
          {user.permissions.map((permission) => (
            <span key={permission} className="rounded-full bg-tint px-2.5 py-1 font-mono text-xs text-brand">{permission}</span>
          ))}
        </Box>
        {mode === 'demo' && <Typography component="p" className="mt-3 text-xs text-muted">Modo demostración: usuario y permisos simulados.</Typography>}
      </Paper>
    </Box>
  )
}

export default ProfilePage
