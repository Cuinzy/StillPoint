import { defineConfig } from 'vitest/config';

// base './' keeps every asset path relative, so the same build runs on Vercel,
// inside an iframe (CrazyGames, Poki) and from a zip on itch.io.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: { host: true },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
