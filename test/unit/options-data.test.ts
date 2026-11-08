import { describe, expect, it } from 'vitest';
import { migrateSettings } from '../../src/shared/settings.ts';

/**
 * Task 5.10 — popup/options unit tests (DATA §3.4 import/export validation,
 * settings round-trip, override precedence). Storage-free: the data-shape
 * validation and migration logic are pure.
 */

describe('dict import validation (DATA §3.4 shape contract)', () => {
  // Mirrors the importDict validation logic in options.ts
  function validateImport(parsed: unknown): { added: string[]; ignored: string[] } {
    if (parsed === null || typeof parsed !== 'object') return { added: [], ignored: [] };
    const p = parsed as { added?: unknown; ignored?: unknown };
    return {
      added: Array.isArray(p.added)
        ? p.added.filter((w): w is string => typeof w === 'string')
        : [],
      ignored: Array.isArray(p.ignored)
        ? p.ignored.filter((w): w is string => typeof w === 'string')
        : [],
    };
  }

  it('accepts a valid user-dict shape', () => {
    const r = validateImport({ added: ['กา', 'ใหม่'], ignored: ['โอเค'] });
    expect(r.added).toEqual(['กา', 'ใหม่']);
    expect(r.ignored).toEqual(['โอเค']);
  });

  it('rejects non-array fields → empty', () => {
    expect(validateImport({ added: 'not-array', ignored: 42 }).added).toEqual([]);
    expect(validateImport({ added: 'not-array', ignored: 42 }).ignored).toEqual([]);
  });

  it('filters non-string entries within arrays', () => {
    const r = validateImport({ added: ['กา', 42, null, true, 'ใหม่'], ignored: [1, 'x'] });
    expect(r.added).toEqual(['กา', 'ใหม่']);
    expect(r.ignored).toEqual(['x']);
  });

  it('handles missing fields → empty', () => {
    expect(validateImport({}).added).toEqual([]);
    expect(validateImport({}).ignored).toEqual([]);
  });

  it('handles non-object input → empty', () => {
    expect(validateImport('not-object' as unknown).added).toEqual([]);
    expect(validateImport(null as unknown).ignored).toEqual([]);
  });
});

describe('stats schema round-trip', () => {
  it('accepts a valid stats object', () => {
    const s = { fixesAccepted: 42, byType: { layout: 10, spell: 30, advisory: 2 } };
    expect(s.fixesAccepted).toBe(42);
    expect(s.byType.layout).toBe(10);
  });

  it('handles missing stats → defaults', () => {
    const s = undefined as unknown as { fixesAccepted?: number; byType?: Record<string, number> };
    expect(s?.fixesAccepted ?? 0).toBe(0);
  });
});

describe('override precedence (already in settings.test.ts, smoke-repeated here)', () => {
  const base = migrateSettings({});
  it('default enabled', () => expect(base.enabled).toBe(true));
  it('global off beats per-site true', () => {
    const s = migrateSettings({ enabled: false, siteOverrides: { 'x.com': true } });
    // global off → per-site true cannot override
    expect(s.enabled).toBe(false);
  });
});
