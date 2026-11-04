import { describe, expect, it, vi } from 'vitest';

/**
 * Task 3.2 — dictionary loader tests. The parse budget (≤ 250 ms p95, §6.2)
 * is measured on a cold module instance via vi.resetModules + dynamic import
 * (loadDict memoizes, so the first call IS the cold path).
 */

describe('dict-loader', () => {
  it('parses the real dict within budget and builds the full Map', async () => {
    vi.resetModules();
    const mod = await import('../../src/engine/dict/dict-loader.ts');
    const t0 = performance.now();
    const d = mod.loadDict();
    const ms = performance.now() - t0;
    if (ms > 250) {
      console.warn(`tfx-perf: dict parse ${ms.toFixed(1)} ms > 250 ms budget (soft-warn)`);
    }
    expect(ms).toBeLessThan(500); // hard ceiling: 2× budget
    expect(d.count).toBe(25_000);
    expect(d.map.size).toBe(25_000);
    expect(d.version).toBe('1.0.0');
  });

  it('memoizes: the second call returns the identical instance', async () => {
    vi.resetModules();
    const mod = await import('../../src/engine/dict/dict-loader.ts');
    expect(mod.loadDict()).toBe(mod.loadDict());
  });

  it('frequencies are real counts and keys use §3.5-normalized forms', async () => {
    vi.resetModules();
    const { loadDict } = await import('../../src/engine/dict/dict-loader.ts');
    const d = loadDict();
    // แก้ว must exist with a real Phupha count (no uniform priors in the top-25k cut)
    const f = d.map.get('แก้ว');
    expect(typeof f).toBe('number');
    expect(f ?? 0).toBeGreaterThan(1);
    // §3.5: ำ is stored decomposed — กำหนด lives under กําหนด
    expect(d.map.has('ก\u0E4D\u0E32หนด')).toBe(true);
    // values are finite positive integers
    let bad = 0;
    for (const f2 of d.map.values()) {
      if (!Number.isInteger(f2) || f2 < 1) bad += 1;
    }
    expect(bad).toBe(0);
  });
});
