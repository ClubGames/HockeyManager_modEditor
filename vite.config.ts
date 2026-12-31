import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    root: 'client',
    // Override with VITE_BASE for GitHub Pages project sites (e.g. /HockeyManager_modEditor/).
    base: env.VITE_BASE || '/',
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: false,
      allowedHosts: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8787',
          changeOrigin: false,
        },
      },
    },
    // The preview server imitates static hosting: no /api proxy, so the app
    // falls back to the browser (IndexedDB) storage.
    preview: {
      host: '0.0.0.0',
      port: 4173,
      proxy: {},
    },
    build: {
      outDir: '../dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1200,
    },
  };
});
