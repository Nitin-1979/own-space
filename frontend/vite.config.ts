import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Development/preview are intentionally reachable from any network interface
// and host. Do not use these permissive settings on an untrusted network.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    cors: true,
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
    cors: true,
  },
})
