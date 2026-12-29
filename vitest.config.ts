import path from 'path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@edition': path.resolve(__dirname, 'edition/community/index.ts'),
    },
  },
  define: {
    __APP_EDITION__: JSON.stringify('community'),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true,
  },
});
