/**
 * Colour tokens for both themes, used from TypeScript (map paint, chart options).
 * styles.css mirrors the UI tokens as custom properties under :root and [data-theme='dark'].
 *
 * Map/status colours follow high-performance HMI practice (ISA-101): normal state is a muted
 * neutral, colour is reserved for problems. Validated with the dataviz palette script:
 * all pairs separate under red-green colour blindness (ΔE ≥ 11). Severity is also encoded as
 * dot size, and "no recent position" as a hollow ring, so no state relies on colour alone.
 * Dark mode is its own set of steps checked against the dark surface, not an inversion.
 */
export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const palettes = {
  light: {
    plane: '#eef1f4',
    surface: '#ffffff',
    ink: '#17212b',
    inkSecondary: '#5b6774',
    hairline: '#dce1e6',
    grid: '#e7eaee',
    axis: '#c2c9d0',
    signal: '#1f5fbf', // selection, focus, the speed line
    status: { good: '#6b7785', warning: '#fbb315', critical: '#dc3c3d', stale: '#6b7785' },
    mapStyle: 'https://tiles.openfreemap.org/styles/positron',
  },
  dark: {
    plane: '#121a22',
    surface: '#1a232d',
    ink: '#e6ebf0',
    inkSecondary: '#98a4b0',
    hairline: '#2c3743',
    grid: '#26313c',
    axis: '#3d4a57',
    signal: '#6d9eeb',
    status: { good: '#8996a4', warning: '#fbb315', critical: '#e5484a', stale: '#8996a4' },
    mapStyle: 'https://tiles.openfreemap.org/styles/dark',
  },
} as const;

export type Palette = (typeof palettes)[ResolvedTheme];

export const fontFamily = "'Overpass Variable', system-ui, sans-serif";

export const THEME_STORAGE_KEY = 'theme';

export function resolveTheme(pref: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

export function readStoredPreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
