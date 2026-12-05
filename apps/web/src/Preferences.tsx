import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Desktop, Moon, Sun } from '@phosphor-icons/react';
import { audioVolume, PREFERENCE_KEYS, readPreference, savePreference, themePreference, type ThemePreference } from './preference-storage';

interface Preferences {
  theme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setTheme: (value: ThemePreference) => void;
  muted: boolean;
  setMuted: (value: boolean) => void;
  volume: number;
  setVolume: (value: number) => void;
}
const Context = createContext<Preferences | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, updateTheme] = useState<ThemePreference>(() => themePreference(readPreference(PREFERENCE_KEYS.theme)));
  const [darkSystem, setDarkSystem] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [muted, updateMuted] = useState(() => readPreference(PREFERENCE_KEYS.muted) === 'true');
  const [volume, updateVolume] = useState(() => {
    const saved = readPreference(PREFERENCE_KEYS.volume);
    return audioVolume(saved === null || !saved.trim() ? undefined : Number(saved));
  });
  const resolvedTheme = theme === 'system' ? darkSystem ? 'dark' : 'light' : theme;
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setDarkSystem(media.matches);
    media.addEventListener('change', change);
    const storage = (event: StorageEvent) => {
      if (event.key === PREFERENCE_KEYS.theme || event.key === null) updateTheme(themePreference(readPreference(PREFERENCE_KEYS.theme)));
      if (event.key === PREFERENCE_KEYS.muted || event.key === null) updateMuted(readPreference(PREFERENCE_KEYS.muted) === 'true');
      if (event.key === PREFERENCE_KEYS.volume || event.key === null) {
        const saved = readPreference(PREFERENCE_KEYS.volume);
        updateVolume(audioVolume(saved === null || !saved.trim() ? undefined : Number(saved)));
      }
    };
    window.addEventListener('storage', storage);
    return () => { media.removeEventListener('change', change); window.removeEventListener('storage', storage); };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'dark' ? '#111e19' : '#f7f7f2');
  }, [resolvedTheme]);
  return <Context.Provider value={{ theme, resolvedTheme, muted, volume,
    setTheme: value => { updateTheme(value); savePreference(PREFERENCE_KEYS.theme, value); },
    setMuted: value => { updateMuted(value); savePreference(PREFERENCE_KEYS.muted, String(value)); },
    setVolume: value => { const next = audioVolume(value); updateVolume(next); savePreference(PREFERENCE_KEYS.volume, String(next)); },
  }}>{children}</Context.Provider>;
}

export function usePreferences(): Preferences {
  const value = useContext(Context);
  if (!value) throw new Error('PreferencesProvider is required.');
  return value;
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = usePreferences();
  const dark = resolvedTheme === 'dark';
  return <button type="button" className="icon-button theme-toggle" data-testid="theme-toggle" aria-label={dark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'} title={dark ? 'Mode terang' : 'Mode gelap'} aria-pressed={dark} onClick={() => setTheme(dark ? 'light' : 'dark')}>
    {dark ? <Sun size={20} weight="bold" aria-hidden="true" /> : <Moon size={20} weight="bold" aria-hidden="true" />}
  </button>;
}

export function AppearanceSettings() {
  const { theme, setTheme } = usePreferences();
  return <section className="appearance-settings" aria-labelledby="appearance-title"><h3 className="settings-section-title" id="appearance-title">Tampilan</h3>
    <div className="theme-options" role="radiogroup" aria-label="Tema tampilan">
      {([{ value: 'light', label: 'Terang', Icon: Sun }, { value: 'dark', label: 'Gelap', Icon: Moon }, { value: 'system', label: 'Sistem', Icon: Desktop }] as const).map(({value,label,Icon}, index, choices) => <button key={value} type="button" className="theme-option" role="radio" aria-checked={theme === value} tabIndex={theme === value ? 0 : -1} onClick={() => setTheme(value)} onKeyDown={event => {
        const offset = ['ArrowRight','ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 0;
        if (!offset && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (index + offset + choices.length) % choices.length;
        setTheme(choices[next].value);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
      }}><Icon size={19} weight="duotone" aria-hidden="true" /><span>{label}</span></button>)}
    </div>
  </section>;
}
