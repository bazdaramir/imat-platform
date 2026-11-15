import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
  preview: { port: 4174, proxy: { '/api': { target: apiTarget } } },
  build: {
    target: 'es2020',
    sourcemap: false,
    // Fonts are emitted as files (never inlined from a CDN).
    assetsInlineLimit: 0,
  },
});
