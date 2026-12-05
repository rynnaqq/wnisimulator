import { SealCheck } from '@phosphor-icons/react';
import './admin-badge.css';

export function AdminBadge({ compact = false }: { compact?: boolean }) {
  return <span className={`admin-badge${compact ? ' admin-badge-compact' : ''}`} aria-label="Admin terverifikasi" title="Admin terverifikasi">
    <SealCheck size={compact ? 13 : 15} weight="fill" aria-hidden="true" />
    <span>ADMIN</span>
  </span>;
}
