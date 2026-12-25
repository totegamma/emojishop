import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { OverlayStackProvider, ThemeProvider, type Theme } from '@concrnt/ui'
import '@concrnt/ui/style.css'
import './index.css'
import App from './App.tsx'

const theme: Theme = {
  content: { text: '#171717', link: '#171717', background: '#ffffff' },
  ui: { text: '#ffffff', background: '#0476d9' },
  backdrop: { text: '#171717', background: '#ffffff' },
  divider: 'rgb(23 23 23 / 0.1)',
  variant: 'world',
  space: '4px',
  round: '8px',
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <OverlayStackProvider>
        <App />
      </OverlayStackProvider>
    </ThemeProvider>
  </StrictMode>,
)
