import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement : `npm run dev:api` (API sur :3000) + `npm run dev` (Vite).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
  build: { outDir: 'dist', assetsDir: 'assets', sourcemap: false },
});
