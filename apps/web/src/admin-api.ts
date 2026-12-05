import type { AdminResponse } from '../../../packages/admin/src/types';
import { supabase } from './supabase';

export class AdminRequestError extends Error {}

export async function invokeAdmin(body: Record<string, unknown>): Promise<AdminResponse> {
  if (!supabase) throw new AdminRequestError('Layanan admin belum terhubung.');

  const { data, error } = await supabase.functions.invoke<AdminResponse>('admin', {
    body,
    timeout: 12_000,
  });

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        const payload: unknown = await context.json();
        if (payload && typeof payload === 'object' && typeof (payload as AdminResponse).ok === 'boolean') {
          return payload as AdminResponse;
        }
      } catch { /* Platform errors without JSON use a safe message below. */ }

      if (context.status === 401) {
        return { ok: false, code: 'INVALID_SESSION', error: 'Sesi login perlu diperbarui. Keluar akun lalu masuk kembali.' };
      }
      if (context.status === 403) {
        return { ok: false, code: 'FORBIDDEN', error: 'Akses admin tidak tersedia untuk akun ini.' };
      }
    }
    throw new AdminRequestError('Server admin belum menjawab. Periksa koneksi lalu coba lagi.');
  }

  if (!data || typeof data.ok !== 'boolean') {
    throw new AdminRequestError('Jawaban server admin belum lengkap. Coba muat ulang.');
  }
  return data;
}
