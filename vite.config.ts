import fs from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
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

function writeBuildMetadata(): Plugin {
  return {
    name: 'write-build-metadata',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(outDir)) return;
      let version = '0.0.0';
      try {
        const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'));
        if (pkg.version) version = String(pkg.version);
      } catch (_) {}
      fs.writeFileSync(
        path.join(outDir, '.build-meta.json'),
        JSON.stringify({ version, edition, builtAt: new Date().toISOString() }, null, 2) + '\n',
        'utf8'
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), writeBuildMetadata()],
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
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('exceljs')) return 'vendor-excel';
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('dompurify')) return 'vendor-pdf';
          if (id.includes('jszip')) return 'vendor-zip';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'vendor-react';
          return 'vendor-misc';
        },
      },
    },
  }
});

