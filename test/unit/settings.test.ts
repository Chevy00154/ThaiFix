import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  isSiteEnabled,
  migrateSettings,
} from '../../src/shared/settings.ts';

describe('migrateSettings', () => {
  it('returns defaults for non-object input', () => {
    const s = migrateSettings(null);
    expect(s.enabled).toBe(true);
    expect(s.layout).toBe('kedmanee');
    expect(s.theme).toBe('auto');
    expect(s.features.advisory).toBe(false);
    expect(s.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
  });

  it('sanitizes garbage fields and keeps valid ones', () => {
    const s = migrateSettings({
      enabled: 'yes',
      siteOverrides: { 'a.example': 1, 'b.example': false, '': true, 'c.example': true },
      layout: 'dvorak',
      theme: 'dark',
      features: { spell: false, nonsense: true },
      hotkey: { convertSelection: '' },
      schemaVersion: 99,
    });
    expect(s.enabled).toBe(true);
    expect(s.siteOverrides).toEqual({ 'b.example': false, 'c.example': true });
    expect(s.layout).toBe('kedmanee');
    expect(s.theme).toBe('dark');
    expect(s.features).toEqual({ layoutConvert: true, spell: false, advisory: false });
    expect(s.hotkey.convertSelection).toBe('Alt+Shift+K');
    expect(s.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
  });

  it('does not mutate the frozen DEFAULT_SETTINGS', () => {
    const before = JSON.stringify(DEFAULT_SETTINGS);
    migrateSettings({ enabled: false, layout: 'pattachote', siteOverrides: { x: false } });
    expect(JSON.stringify(DEFAULT_SETTINGS)).toBe(before);
    expect(Object.isFrozen(DEFAULT_SETTINGS.features)).toBe(true);
  });
});

describe('isSiteEnabled', () => {
  const base = migrateSettings({});
  it('enables by default', () => expect(isSiteEnabled(base, 'gmail.com')).toBe(true));
  it('global off wins', () =>
    expect(isSiteEnabled(migrateSettings({ enabled: false }), 'gmail.com')).toBe(false));
  it('per-site false wins', () =>
    expect(isSiteEnabled(migrateSettings({ siteOverrides: { 'fb.com': false } }), 'fb.com')).toBe(
      false,
    ));
  it('per-site true enables', () =>
    expect(isSiteEnabled(migrateSettings({ siteOverrides: { 'fb.com': true } }), 'fb.com')).toBe(
      true,
    ));
});
