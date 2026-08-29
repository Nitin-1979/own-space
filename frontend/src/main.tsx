import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { KeyVaultProvider } from './components/KeyVault.tsx'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <KeyVaultProvider>
        <App />
      </KeyVaultProvider>
    </BrowserRouter>
  </StrictMode>,
)
