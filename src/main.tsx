import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { OverlayStackProvider, ThemeProvider } from '@concrnt/ui'
import '@concrnt/ui/style.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <OverlayStackProvider>
        <App />
      </OverlayStackProvider>
    </ThemeProvider>
  </StrictMode>,
)
