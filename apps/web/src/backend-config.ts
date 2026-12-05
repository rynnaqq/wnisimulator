import { resolveBackendConfig } from '../../../packages/config/src/browser';
export { resolveBackendConfig, authRedirectUrl } from '../../../packages/config/src/browser';

export const backendConfig = resolveBackendConfig({
  VITE_GAME_BACKEND: import.meta.env.VITE_GAME_BACKEND,
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});
