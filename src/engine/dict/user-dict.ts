/**
 * User dictionary mirror — task 3.8 (.docs/6_TASKS.md), spec: 4_DATA_MAPPING.md §3.4.
 *
 * PURE engine module: an in-memory, mutation-in-place store for the user's
 * `tfx:user_dict` (added / ignored words). The chrome wiring lives OUTSIDE the
 * engine (content-main reads `chrome.storage.local` and listens to
 * `chrome.storage.onChanged`, then calls `setAll` — the engine boundary rule
 * bans chrome.* here).
 *
 * Mutation-in-place contract: `setAll` clears and refills the EXISTING Set
 * instances so references captured earlier (segmenter, spell checker, facade)
 * observe updates without re-wiring.
 */
import { normalizeThaiWord } from './normalize.ts';

export interface UserDictWords {
  added: readonly string[];
  ignored: readonly string[];
}

export class UserDictStore {
  /** §3.5-normalized words accepted by spell and never layout-converted. */
  readonly added: Set<string> = new Set();
  /** §3.5-normalized words never flagged. */
  readonly ignored: Set<string> = new Set();
  #listeners = new Set<() => void>();

  /** Replace contents IN PLACE (clear + refill), then notify listeners. */
  setAll(words: UserDictWords): void {
    this.added.clear();
    for (const w of words.added) {
      const n = normalizeThaiWord(w);
      if (n.length > 0) this.added.add(n);
    }
    this.ignored.clear();
    for (const w of words.ignored) {
      const n = normalizeThaiWord(w);
      if (n.length > 0) this.ignored.add(n);
    }
    for (const cb of this.#listeners) cb();
  }

  /** Subscribe to content changes (engine-internal consumers/tests). */
  onChange(cb: () => void): () => void {
    this.#listeners.add(cb);
    return () => this.#listeners.delete(cb);
  }

  isAdded(word: string): boolean {
    return this.added.has(normalizeThaiWord(word));
  }

  isIgnored(word: string): boolean {
    return this.ignored.has(normalizeThaiWord(word));
  }
}
