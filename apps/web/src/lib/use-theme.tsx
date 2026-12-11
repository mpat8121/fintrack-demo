/**
 * Theme state: the user's preference (system / light / dark), persisted in localStorage,
 * resolved against the OS setting and kept live if the OS switches (e.g. at sunset).
 * The resolved theme is written to <html data-theme> for CSS; TS consumers get the palette.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  palettes,
  readStoredPreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type Palette,
  type ResolvedTheme,
  type ThemePreference,
} from './theme';

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  theme: ResolvedTheme;
  colors: Palette;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readStoredPreference(localStorage.getItem(THEME_STORAGE_KEY)),
  );
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);

  useEffect(() => {
    const mq = darkQuery();
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const theme = resolveTheme(preference, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme; // native controls + scrollbars follow
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      setPreference: (p) => {
        localStorage.setItem(THEME_STORAGE_KEY, p);
        setPreferenceState(p);
      },
      theme,
      colors: palettes[theme],
    }),
    [preference, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
