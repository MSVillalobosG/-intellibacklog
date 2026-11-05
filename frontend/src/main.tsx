import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GlobalStyles, StyledEngineProvider, ThemeProvider } from '@mui/material'
import theme from './theme'
import './index.css'
import App from './App.tsx'

// Put MUI in a CSS layer below Tailwind utilities so className utilities (font weight, color…) apply to MUI components.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StyledEngineProvider enableCssLayer>
      <GlobalStyles styles="@layer theme, base, mui, components, utilities;" />
      <ThemeProvider theme={theme}>
        <App />
      </ThemeProvider>
    </StyledEngineProvider>
  </StrictMode>,
)
