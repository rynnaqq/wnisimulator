import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { resolveBackendConfig } from './packages/config/src/browser.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve('.'), 'VITE_');
  const config = resolveBackendConfig(env);
  if (env.VITE_GAME_BACKEND && !['supabase', 'socket'].includes(env.VITE_GAME_BACKEND)) throw new Error(config.issue);
  // Reject a mistaken secret before Vite can embed environment values in browser assets.
  if (env.VITE_SUPABASE_URL || env.VITE_SUPABASE_PUBLISHABLE_KEY) {
    const cloud = resolveBackendConfig({ ...env, VITE_GAME_BACKEND: 'supabase' });
    if (!cloud.configured) throw new Error(cloud.issue);
  }
  return {
  base: mode === 'integrated' ? '/game/' : '/',
  root: resolve('apps/web'),
  envDir: resolve('.'),
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/socket.io': { target: 'http://127.0.0.1:3001', ws: true }, '/api': 'http://127.0.0.1:3001' },
    fs: { allow: [resolve('.')] }
  },
  build: { outDir: resolve(mode === 'integrated' ? 'dist/pages/game' : 'dist/client'), emptyOutDir: true }
  };
});
