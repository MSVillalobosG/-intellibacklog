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
    // Tablas cuadriculadas (todas las del sistema): borde exterior, separadores verticales y horizontales, encabezado azul intenso,
    // filas alternadas, hover y fila seleccionada. Solo presentación.
    MuiTableContainer: {
      styleOverrides: {
        root: { border: '1px solid #c3d3ee', borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 1px 2px rgba(23,37,84,0.05), 0 2px 8px rgba(23,37,84,0.06)', overflowX: 'auto' },
      },
    },
    MuiTable: { styleOverrides: { root: { borderCollapse: 'separate', borderSpacing: 0 } } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: '1px solid #dce5f2', borderRight: '1px solid #dce5f2', padding: '9px 12px', fontSize: 13.5, '&:last-of-type': { borderRight: 0 } },
        head: {
          backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap', fontSize: 13, letterSpacing: 0.2,
          borderBottom: '1px solid #1e40af', borderRight: '1px solid rgba(255,255,255,0.22)', height: 46,
          '& .MuiCheckbox-root, & .MuiCheckbox-root.Mui-checked, & .MuiCheckbox-root.MuiCheckbox-indeterminate': { color: '#ffffff' },
        },
        sizeSmall: { padding: '8px 12px' },
      },
    },
    MuiTableSortLabel: {
      styleOverrides: {
        root: {
          '.MuiTableCell-head &': { color: '#ffffff' },
          '.MuiTableCell-head &:hover, .MuiTableCell-head &:focus': { color: '#dbeafe' },
          '.MuiTableCell-head &.Mui-active': { color: '#ffffff' },
          '.MuiTableCell-head & .MuiTableSortLabel-icon': { color: '#ffffff !important', opacity: 0.85 },
        },
      },
    },
    MuiTableBody: {
      styleOverrides: {
        root: {
          '& > tr:nth-of-type(even) > td': { backgroundColor: '#f5f8ff' },
          '& > tr:hover > td': { backgroundColor: '#e7efff' },
          '& > tr.Mui-selected > td': { backgroundColor: '#dbe7ff' },
          '& > tr:last-of-type > td': { borderBottom: 0 },
        },
      },
    },
    MuiTablePagination: {
      styleOverrides: {
        root: { borderTop: '1px solid #dce5f2', backgroundColor: '#f8fafd' },
        toolbar: { minHeight: 52 },
        actions: { '& .MuiIconButton-root': { border: '1px solid #c3d3ee', borderRadius: 8, marginLeft: 6, padding: 4 } },
      },
    },
  },
})

export default theme
