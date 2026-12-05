import { backendConfig } from './backend-config';
import { useSocketRoomConnection } from './socketConnection';
import { useSupabaseRoomConnection } from './supabaseConnection';

// The backend is fixed at build time, so the selected hook never changes at runtime.
export const useRoomConnection = backendConfig.mode === 'socket' ? useSocketRoomConnection : useSupabaseRoomConnection;
