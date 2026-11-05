import { createTheme } from '@mui/material'

/** Shared MUI theme so every module uses the Intellibacklog palette, radii and typography. */
const theme = createTheme({
  palette: {
    primary: { main: '#2563eb', dark: '#172554' },
    success: { main: '#16a34a' },
    warning: { main: '#d97706' },
    error: { main: '#dc2626' },
    text: { primary: '#172033', secondary: '#64748b' },
    divider: '#dce5f2',
    background: { default: '#f3f6fc', paper: '#ffffff' },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Inter", "Segoe UI", Roboto, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { transition: 'all 150ms ease' } } },
    MuiTooltip: { defaultProps: { arrow: true } },
  },
})

export default theme
