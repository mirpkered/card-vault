import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

declare const process: { env: { GITHUB_PAGES?: string; GITHUB_SHA?: string; VITE_APP_BUILD_ID?: string } };

const buildId = process.env.GITHUB_SHA?.slice(0, 12)
  || process.env.VITE_APP_BUILD_ID?.slice(0, 12)
  || 'local';

export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === 'true' ? '/card-vault/' : '/',
  define: { __APP_BUILD_ID__: JSON.stringify(buildId) },
});
