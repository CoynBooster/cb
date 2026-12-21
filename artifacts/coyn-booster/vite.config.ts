import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';

const port = Number(process.env.PORT || 5173);
const basePath = process.env.BASE_PATH || '/';
const deployPreset = process.env.VERCEL === '1' ? 'vercel' : 'node-server';

export default defineConfig({
  base: basePath,
  plugins: [
    tanstackStart({
      server: { entry: 'server' },
    }),
    react(),
    tailwindcss({ optimize: false }),
    nitro({ preset: deployPreset }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port,
    strictPort: true,
    proxy: {
      '/api/cb': { target: process.env.BACKEND_API_URL || 'http://localhost:5000' },
      '/api/__clerk': { target: process.env.BACKEND_API_URL || 'http://localhost:5000' },
    },
    host: '0.0.0.0',
    allowedHosts: true,
    watch: { usePolling: true },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
