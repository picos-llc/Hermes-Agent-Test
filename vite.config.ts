import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/Hermes-Agent-Test/',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
