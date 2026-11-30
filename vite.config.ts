import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const edition = process.env.VITE_EDITION === 'commercial' ? 'commercial' : 'community';
const editionEntry =
  edition === 'commercial'
    ? path.resolve(__dirname, 'commercial/frontend/index.ts')
    : path.resolve(__dirname, 'edition/community/index.ts');

if (edition === 'commercial' && !fs.existsSync(editionEntry)) {
  throw new Error(
    `VITE_EDITION=commercial requested, but private commercial module entry was not found at: ${editionEntry}`
  );
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './', // Electron 실행을 위해 상대 경로 사용
  resolve: {
    alias: {
      '@edition': editionEntry,
    },
  },
  define: {
    __APP_EDITION__: JSON.stringify(edition),
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    hmr: false,
    ws: false,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:8081',
        changeOrigin: true,
        ws: false,
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
});

