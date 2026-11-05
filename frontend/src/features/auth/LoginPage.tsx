import { useState, type FormEvent } from 'react'
import { Alert, Box, Button, CircularProgress, IconButton, InputAdornment, TextField, Typography } from '@mui/material'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './authContext'

function LoginPage() {
  const { status, mode, notice, signIn } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'authenticated') return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    const nextErrors = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? undefined : 'Ingresa un correo electrónico válido.',
      password: password ? undefined : 'Ingresa tu contraseña.',
    }
    setErrors(nextErrors)
    setFormError(null)
    if (nextErrors.email || nextErrors.password) return
    setSubmitting(true)
    try {
      const error = await signIn(email, password)
      if (error) setFormError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Box className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <Box className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <Box className="bg-gradient-to-br from-brand-dark via-[#1e3a8a] to-brand px-8 py-7 text-white">
          <Box className="flex items-center gap-3">
            <svg width="44" height="44" viewBox="0 0 40 40" aria-hidden="true">
              <rect width="40" height="40" rx="11" fill="rgba(255,255,255,0.16)" />
              <path d="M12 13h16M12 20h10M12 27h16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="29" cy="20" r="3.4" fill="#93c5fd" stroke="#fff" strokeWidth="1.6" />
            </svg>
            <Box>
              <Typography component="h1" className="text-2xl font-bold leading-tight">Intellibacklog</Typography>
              <Typography component="p" className="text-sm text-blue-100">Gestión inteligente de casos N2</Typography>
            </Box>
          </Box>
        </Box>

        <Box component="form" onSubmit={handleSubmit} noValidate className="space-y-4 p-8">
          <Typography component="h2" className="text-lg font-bold text-ink">Iniciar sesión</Typography>
          {mode === 'demo' && <Alert severity="info">Supabase no está configurado: la aplicación funciona en modo demostración.</Alert>}
          {notice && <Alert severity="warning" role="status">{notice}</Alert>}
          {formError && <Alert severity="error" role="alert">{formError}</Alert>}
          <TextField
            label="Correo electrónico" type="email" autoComplete="username" autoFocus fullWidth
            value={email} onChange={(e) => setEmail(e.target.value)} error={Boolean(errors.email)} helperText={errors.email}
            disabled={submitting}
          />
          <TextField
            label="Contraseña" type={showPassword ? 'text' : 'password'} autoComplete="current-password" fullWidth
            value={password} onChange={(e) => setPassword(e.target.value)} error={Boolean(errors.password)} helperText={errors.password}
            disabled={submitting}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShowPassword((v) => !v)} edge="end" size="small">
                      {showPassword ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button type="submit" variant="contained" size="large" fullWidth disabled={submitting} startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : undefined}>
            {submitting ? 'Ingresando…' : 'Iniciar sesión'}
          </Button>
          <Typography component="p" className="text-center text-xs text-muted">
            Las cuentas las crea un administrador. Si no tienes acceso, contáctalo.
          </Typography>
        </Box>
      </Box>
    </Box>
  )
}

export default LoginPage
