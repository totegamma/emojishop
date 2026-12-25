import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { cloudflare } from "@cloudflare/vite-plugin";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cloudflare()],
  // cloudflare.config.ts の PUBLIC_BASE (開発時) がこのポートを指す
  server: { port: 5180, strictPort: true },
})
