/* eslint-disable react-refresh/only-export-components */
import { StrictMode, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material'
import '@fontsource/kanit/300.css'
import '@fontsource/kanit/400.css'
import '@fontsource/kanit/500.css'
import '@fontsource/kanit/700.css'
import './index.css'
import './styles/theme-system.css'
import App from './App.jsx'
import GlobalAlertModalProvider from './components/GlobalAlertModalProvider.jsx'
import { CoopThemeProvider, useTheme } from './context/ThemeContext.jsx'

const createCoopMuiTheme = (mode) => createTheme({
  typography: {
    fontFamily: '"Prompt", "Noto Sans Thai", "Kanit", "Segoe UI", "Roboto", "Helvetica", "Arial", sans-serif',
  },
  shape: {
    borderRadius: 12,
  },
  palette: {
    mode,
    primary: {
      main: mode === 'dark' ? '#A855F7' : '#7C3AED',
      light: mode === 'dark' ? '#C084FC' : '#F5F3FF',
      dark: mode === 'dark' ? '#9333EA' : '#6D28D9',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: mode === 'dark' ? '#CBD5E1' : '#64748B',
      light: mode === 'dark' ? '#191134' : '#F1F5F9',
      dark: mode === 'dark' ? '#94A3B8' : '#334155',
      contrastText: mode === 'dark' ? '#090416' : '#FFFFFF',
    },
    background: mode === 'dark'
      ? { default: '#090416', paper: '#191134' }
      : { default: '#F8F7FC', paper: '#FFFFFF' },
    text: mode === 'dark'
      ? { primary: '#F8FAFC', secondary: '#CBD5E1' }
      : { primary: '#1D1530', secondary: '#493D5E' },
    divider: mode === 'dark' ? 'rgba(216, 180, 254, 0.16)' : '#EAE3F3',
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: {
          borderRadius: 12,
          textTransform: 'none',
          fontWeight: 600,
          fontFamily: '"Prompt", "Noto Sans Thai", "Kanit", "Segoe UI", "Roboto", "Helvetica", "Arial", sans-serif',
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
        },
      },
    },
    MuiModal: {
      defaultProps: {
        disableScrollLock: true,
      },
    },
    MuiDialog: {
      defaultProps: {
        disableScrollLock: true,
      },
    },
    MuiPopover: {
      defaultProps: {
        disableScrollLock: true,
      },
    },
    MuiMenu: {
      defaultProps: {
        disableScrollLock: true,
      },
    },
  },
})

function ThemedApp() {
  const { theme } = useTheme()
  const muiTheme = useMemo(() => createCoopMuiTheme(theme), [theme])

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      <GlobalAlertModalProvider>
        <App />
      </GlobalAlertModalProvider>
    </ThemeProvider>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CoopThemeProvider>
      <ThemedApp />
    </CoopThemeProvider>
  </StrictMode>,
)
