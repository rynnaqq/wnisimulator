import { createClient } from '@supabase/supabase-js';
import { backendConfig } from './backend-config';

export const supabase = backendConfig.mode === 'supabase' && backendConfig.configured
  ? createClient(backendConfig.url, backendConfig.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 10 } },
  }) : null;
