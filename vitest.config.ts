import { defineConfig } from 'vitest/config';
import path from 'path';

// Unit tests (`npm test`). Separate from vite.config.ts so the dev server's plugins stay out of it.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
