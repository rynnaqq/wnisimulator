export type ThemePreference = 'light' | 'dark' | 'system';
export const PREFERENCE_KEYS = { theme: 'wni-theme', muted: 'wni-muted', volume: 'wni-audio-volume' } as const;
export function themePreference(value: unknown): ThemePreference {
  return value === 'dark' || value === 'system' ? value : 'light';
}
export function audioVolume(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return .55;
  return Math.min(1, Math.max(0, value));
}
export function readPreference(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function savePreference(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* Keep preferences in memory. */ }
}
