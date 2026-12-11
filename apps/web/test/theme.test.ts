import { describe, expect, it } from 'vitest';
import { palettes, readStoredPreference, resolveTheme } from '../src/lib/theme';

describe('resolveTheme', () => {
  it('follows the system setting when the preference is "system"', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('uses an explicit choice regardless of the system setting', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });
});

describe('readStoredPreference', () => {
  it('accepts the three known values', () => {
    expect(readStoredPreference('dark')).toBe('dark');
    expect(readStoredPreference('light')).toBe('light');
    expect(readStoredPreference('system')).toBe('system');
  });

  it('falls back to "system" for missing or unknown values', () => {
    expect(readStoredPreference(null)).toBe('system');
    expect(readStoredPreference('sepia')).toBe('system');
  });
});

describe('palettes', () => {
  it('defines the same tokens in both themes', () => {
    const keys = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    expect(keys(palettes.dark)).toEqual(keys(palettes.light));
  });

  it('uses a different base map in dark mode', () => {
    expect(palettes.dark.mapStyle).not.toBe(palettes.light.mapStyle);
  });
});
