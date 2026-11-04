/**
 * SuggestionStore — per-field staged issues (2_ARCHITECTURE.md §4.1, task 2.9).
 *
 * The single handoff point between the engine pipeline (issues in) and the
 * overlay (issues out, Phase 4). WeakMap-keyed by field element: state dies
 * with the field, no manual teardown, no user text retained beyond the live
 * issue objects (PRD G3 — cleared on blur).
 */
import type { Issue } from '../shared/types.ts';

export class SuggestionStore {
  #byField = new WeakMap<HTMLElement, Issue[]>();

  setIssues(field: HTMLElement, issues: Issue[]): void {
    this.#byField.set(field, issues);
  }

  getIssues(field: HTMLElement): Issue[] {
    return this.#byField.get(field) ?? [];
  }

  clear(field: HTMLElement): void {
    this.#byField.delete(field);
  }
}

/** Per-frame singleton (2_ARCHITECTURE.md §4.1 pipeline wiring). */
export const suggestionStore = new SuggestionStore();
