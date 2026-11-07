import { describe, expect, it, vi } from 'vitest';

/**
 * Task 3.3 — English suppressor list tests (DATA §3.2). The Set is lowercase;
 * consumers lowercase before probing (validation.ts does this already).
 */
describe('loadEnDict', () => {
  it('parses within budget and exposes the full Set', async () => {
    vi.resetModules();
    const mod = await import('../../src/engine/dict/dict-loader.ts');
    const t0 = performance.now();
    const d = mod.loadEnDict();
    const ms = performance.now() - t0;
    if (ms > 250) {
      console.warn(`tfx-perf: en dict parse ${ms.toFixed(1)} ms > 250 ms budget (soft-warn)`);
    }
    expect(ms).toBeLessThan(500); // hard ceiling: 2× budget
    expect(d.count).toBe(10_058);
    expect(d.set.size).toBe(10_058);
    expect(d.version).toBe('1.0.0');
  });

  it('memoizes per dictionary (th and en caches are independent)', async () => {
    vi.resetModules();
    const mod = await import('../../src/engine/dict/dict-loader.ts');
    expect(mod.loadEnDict()).toBe(mod.loadEnDict());
    expect(mod.loadDict()).not.toBe(mod.loadEnDict()); // different artifacts
  });

  it('suppresses embedded-English and reverse-direction words', async () => {
    vi.resetModules();
    const { loadEnDict } = await import('../../src/engine/dict/dict-loader.ts');
    const d = loadEnDict();
    // mixed-language guard + tech vocab (DATA §3.2)
    for (const w of ['report', 'deadline', 'javascript', 'the', 'chrome']) {
      expect(d.set.has(w)).toBe(true);
    }
    // conversational supplement — reverse flagship ้ำสสน → hello (§2.3/§6 L2)
    for (const w of ['hello', 'thank', 'tomorrow']) {
      expect(d.set.has(w)).toBe(true);
    }
    // lowercase storage contract
    expect(d.set.has('HELLO')).toBe(false);
    expect(d.set.has('hello')).toBe(true);
    // non-words must NOT be suppressed
    expect(d.set.has('cdh')).toBe(false);
  });
});
