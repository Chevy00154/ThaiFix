import { describe, expect, it, vi } from 'vitest';
import { UserDictStore } from '../../src/engine/dict/user-dict.ts';

/** Task 3.8 — pure user-dict mirror (chrome wiring lives in content-main). */
describe('UserDictStore', () => {
  it('setAll refills in place — captured references observe updates', () => {
    const store = new UserDictStore();
    const addedRef = store.added; // captured BEFORE any content (facade pattern)
    store.setAll({ added: ['จุฬาลงกรณ์มหาวิทยาลัย'], ignored: [] });
    expect(addedRef.size).toBe(1); // same instance, refilled
    store.setAll({ added: [], ignored: ['โอเคเวอร์'] });
    expect(addedRef.size).toBe(0); // cleared in place
  });

  it('normalizes on insert (§3.5): กำ → กํา', () => {
    const store = new UserDictStore();
    store.setAll({ added: ['กำ'], ignored: [] });
    expect(store.isAdded('กำ')).toBe(true);
    expect(store.isAdded('ก\u0E4D\u0E32')).toBe(true); // decomposed form
  });

  it('matches exactly — §3.5 applies NO case folding', () => {
    const store = new UserDictStore();
    store.setAll({ added: [], ignored: ['ok'] });
    expect(store.isIgnored('ok')).toBe(true);
    expect(store.isIgnored('OK')).toBe(false); // spec: no case folding
    expect(store.isIgnored('ko')).toBe(false);
  });

  it('onChange fires on setAll and unsubscribe works', () => {
    const store = new UserDictStore();
    const cb = vi.fn();
    const off = store.onChange(cb);
    store.setAll({ added: ['กา'], ignored: [] });
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    store.setAll({ added: [], ignored: [] });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('drops empty strings', () => {
    const store = new UserDictStore();
    store.setAll({ added: ['', 'กา'], ignored: [''] });
    expect(store.added.size).toBe(1);
    expect(store.ignored.size).toBe(0);
  });
});
