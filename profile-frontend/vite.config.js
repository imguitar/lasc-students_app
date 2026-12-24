import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// hostname เดียวกันสามระบบ: lasc-erp อยู่ที่ / (มีหน้า /profile ของตัวเอง), profile ที่ /student-profile, coop ที่ /coop
const BASE = '/student-profile'
const backend = {
  target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:5001',
  changeOrigin: true,
  rewrite: (url) => url.slice(BASE.length),
}

export default defineConfig({
  base: `${BASE}/`,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 3000,
    proxy: {
      [`${BASE}/api`]: backend,
      [`${BASE}/uploads`]: backend,
      [`${BASE}/socket.io`]: { ...backend, ws: true },
    },
  },
})
