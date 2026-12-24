import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// https://vite.dev/config/
export default defineConfig({
  base: '/coop/',
  // main.jsx มี component อยู่ด้วย: Fast Refresh จะ import ไฟล์ตัวเองซ้ำหลังแก้โค้ด ทำให้ createRoot() ทำงานสองครั้งและหน้าพัง (removeChild)
  plugins: [
    {
      name: 'redirect-base-trailing-slash',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!req.url) return next();
          const [pathname, ...rest] = req.url.split('?');
          if (pathname === '/coop') {
            const query = rest.length ? `?${rest.join('?')}` : '';
            res.statusCode = 302;
            res.setHeader('Location', `/coop/${query}`);
            res.end();
            return;
          }
          return next();
        });
      },
    },
    react({ exclude: [/\/node_modules\//, /\/src\/main\.jsx$/] }),
  ],
  resolve: {
    alias: {
      tslib: resolve(__dirname, 'node_modules/tslib/tslib.es6.mjs'),
    },
  },
  optimizeDeps: {
    include: ['tslib'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
})
