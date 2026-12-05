import type { BroadcastTone } from '../../../packages/admin/src/types';

export const BROADCAST_PREVIEW_EVENT = 'wni:broadcast-preview';

export interface BroadcastPreviewPayload {
  id: number;
  title: string;
  message: string;
  tone: BroadcastTone;
  senderName: string;
  createdAt: number;
  expiresAt: number;
  cancelledAt: null;
  preview: true;
}

export function triggerBroadcastPreview(draft: { title: string; message: string; tone: BroadcastTone; senderName?: string }) {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  const detail: BroadcastPreviewPayload = {
    id: -now,
    title: draft.title.trim() || 'Pratinjau Pengumuman Admin',
    message: draft.message.trim() || 'Ini contoh tampilan pengumuman yang akan muncul di seluruh halaman website.',
    tone: draft.tone,
    senderName: draft.senderName || 'Admin',
    createdAt: now,
    expiresAt: now + 60_000,
    cancelledAt: null,
    preview: true,
  };
  window.dispatchEvent(new CustomEvent<BroadcastPreviewPayload>(BROADCAST_PREVIEW_EVENT, { detail }));
}
