import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { KeyVaultProvider } from './components/KeyVault.tsx'
import { registerServiceWorker } from './pwa.ts'
import './index.css'

registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <KeyVaultProvider>
        <App />
      </KeyVaultProvider>
    </BrowserRouter>
  </StrictMode>,
)
