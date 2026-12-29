import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-api-origin',
      configureServer(server) {
        // The preview proxy forwards a public host that differs from Vite's
        // internal host. Match it to the local API origin for this dev server only.
        server.middlewares.use((req, _res, next) => {
          if (req.url?.startsWith('/api/') && req.headers.origin) {
            req.headers.origin = 'http://local-preview.invalid';
          }
          next();
        });
      },
    },
  ],
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
  },
});
