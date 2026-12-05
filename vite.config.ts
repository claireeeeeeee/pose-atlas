import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Project Pages URL: https://<username>.github.io/pose-atlas/
export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === 'true' ? '/pose-atlas/' : '/',
});
