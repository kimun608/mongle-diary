import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { chatAPI } from './chat-server.js'
import { createAuth } from './auth-server.js'

function mount(server) {
  server.middlewares.use(createAuth())
  server.middlewares.use(chatAPI)
}
const headers={'Cross-Origin-Opener-Policy':'same-origin-allow-popups','Referrer-Policy':'no-referrer-when-downgrade','X-Frame-Options':'DENY'}
export default defineConfig(({mode})=>({
  plugins: [
    react(), mode!=='firebase' && viteSingleFile(),
    { name: 'mongle-chat', configureServer: mount, configurePreviewServer: mount }
  ],
  server: { host: '127.0.0.1', strictPort:true, headers, fs:{strict:true,deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.mongle/**','**/.firebase/**','**/*.log','**/.secret*']} },
  preview: { host: '127.0.0.1', headers },
  build: { chunkSizeWarningLimit: 4100 },
}))
