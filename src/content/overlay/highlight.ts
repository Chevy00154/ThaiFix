/**
 * Highlight rendering for contenteditable — task 4.3 (.docs/6_TASKS.md),
 * spec: 3_UX_FLOW.md §4.2–4.3.
 *
 * CSS Custom Highlight API (`CSS.highlights` + `::highlight()`): issues are
 * painted over the field's own text via Ranges — ZERO DOM mutation (the
 * fixture byte-identity contract). Registry entries are per issue type
 * (tfx-spell / tfx-layout / tfx-advisory); page-side `::highlight()` rules
 * use static colors because highlight pseudos resolve against the PAGE
 * element context, not our shadow tokens.
 *
 * Re-anchoring: Range objects track DOM edits natively, but site mutations
 * that REPLACE text nodes orphan them — a debounced MutationObserver (150 ms)
 * re-renders from the stored issues. The observer detaches on clear.
 */
import type { Issue } from '../../shared/types.ts';
import type { Rect } from './tooltip.ts';
import { log } from '../../shared/log.ts';
import { offsetToPosition, textContentOf, type TextSlot } from '../replacement.ts';

const REGISTRY_NAMES: Record<Issue['type'], string> = {
  layout: 'tfx-layout',
  spell: 'tfx-spell',
  advisory: 'tfx-advisory',
};

/**
 * ::highlight() rules MUST be visible to the PAGE (highlight pseudos style
 * page text; our shadow stylesheet can't reach it). One idempotent
 * <style data-tfx="highlights"> in document.head carries them. Static colors
 * (shadow tokens don't resolve in page context); visible on light and dark
 * page backgrounds. Graceful degradation: a page CSP that blocks inline
 * styles leaves highlights invisible — no breakage (UX Principle 4).
 */
const PAGE_HIGHLIGHT_CSS = `
::highlight(tfx-layout) {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: #2563eb;
  text-decoration-thickness: 2px;
  text-underline-offset: 3px;
}
::highlight(tfx-spell) {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: #dc2626;
  text-decoration-thickness: 2px;
  text-underline-offset: 3px;
}
::highlight(tfx-advisory) {
  text-decoration-line: underline;
  text-decoration-style: dotted;
  text-decoration-color: #059669;
  text-decoration-thickness: 2px;
  text-underline-offset: 3px;
}
`;

/** Inject (once per document) the page-level ::highlight rules. */
function ensurePageStyles(): void {
  const existing = document.head.querySelector('style[data-tfx="highlights"]');
  if (existing !== null) return;
  const style = document.createElement('style');
  style.setAttribute('data-tfx', 'highlights');
  style.textContent = PAGE_HIGHLIGHT_CSS;
  document.head.append(style);
}

const lastIssues = new WeakMap<HTMLElement, Issue[]>();
const observers = new WeakMap<HTMLElement, MutationObserver>();

interface HighlightLike {
  // Real signature: variadic Ranges (Highlight(...ranges)) — TS2556 guard.
  new (...ranges: Range[]): { range?: unknown };
}
interface RegistryLike {
  set(name: string, highlight: HighlightLike): unknown;
  delete(name: string): unknown;
  clear(): unknown;
}

function registry(): RegistryLike | null {
  const css = CSS as unknown as { highlights?: RegistryLike };
  return css.highlights ?? null;
}

function textSlots(field: HTMLElement): { slots: TextSlot[]; nodes: Text[] } {
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) nodes.push(n as Text);
  return { slots: nodes.map((n) => ({ text: n.data })), nodes };
}

function rangeFor(field: HTMLElement, start: number, end: number): Range | null {
  const { slots, nodes } = textSlots(field);
  if (end > textContentOf(field).length) return null;
  const from = offsetToPosition(slots, start);
  const to = offsetToPosition(slots, end);
  if (from === null || to === null) return null;
  const startNode = nodes[slots.indexOf(from.node)];
  const endNode = nodes[slots.indexOf(to.node)];
  if (startNode === undefined || endNode === undefined) return null;
  const range = document.createRange();
  range.setStart(startNode, from.offset);
  range.setEnd(endNode, to.offset);
  return range;
}

// ── Hit-testing & hover (task 4.6, UX §5) ──────────────────────────────────
// Highlight ranges are not clickable — the page text under them belongs to
// the host. Paint stores per-issue client rects; document-level capture
// listeners hit-test pointer coordinates against them.

interface HitEntry {
  issue: Issue;
  rects: Rect[];
}
const hitStore = new Map<HTMLElement, HitEntry[]>();
let ceHandlers: {
  onIssueClick(issue: Issue, rect: Rect, field: HTMLElement): void;
  onIssueHover(issue: Issue | null, rect: Rect | null): void;
} | null = null;
let ceListenersAttached = false;

export function registerCeHitHandlers(handlers: {
  onIssueClick(issue: Issue, rect: Rect, field: HTMLElement): void;
  onIssueHover(issue: Issue | null, rect: Rect | null): void;
}): void {
  ceHandlers = handlers;
  attachCeListeners();
}

function attachCeListeners(): void {
  if (ceListenersAttached || typeof document === 'undefined') return;
  ceListenersAttached = true;

  const inRect = (x: number, y: number, r: Rect): boolean =>
    x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

  let hoverIssue: Issue | null = null;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;

  const cancelDwell = (): void => {
    if (hoverTimer !== undefined) {
      clearTimeout(hoverTimer);
      hoverTimer = undefined;
    }
  };

  document.addEventListener(
    'click',
    (e) => {
      if (ceHandlers === null) return;
      const path = e.composedPath();
      // clicks inside our overlay (card) or the focused field are not hits
      if (path.some((n) => n instanceof HTMLElement && n.hasAttribute('data-tfx-overlay'))) return;
      const x = e.clientX;
      const y = e.clientY;
      for (const [field, entries] of hitStore) {
        for (const entry of entries) {
          for (const r of entry.rects) {
            if (inRect(x, y, r)) {
              ceHandlers.onIssueClick(entry.issue, r, field);
              return;
            }
          }
        }
      }
      // §5 outside-click: close the card unless the click is in a field
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tfx:outside-click', { detail: { path } }));
      }
    },
    true,
  );

  let moveRaf = 0;
  document.addEventListener(
    'pointermove',
    (e) => {
      if (ceHandlers === null || moveRaf !== 0) return;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        const x = e.clientX;
        const y = e.clientY;
        let hit: { issue: Issue; rect: Rect } | null = null;
        for (const [, entries] of hitStore) {
          for (const entry of entries) {
            for (const r of entry.rects) {
              if (inRect(x, y, r)) {
                hit = { issue: entry.issue, rect: r };
                break;
              }
            }
            if (hit !== null) break;
          }
          if (hit !== null) break;
        }
        if (hit === null) {
          if (hoverIssue !== null) {
            cancelDwell();
            hoverIssue = null;
            const handlers = ceHandlers;
            if (handlers !== null) handlers.onIssueHover(null, null);
          }
          return;
        }
        if (hoverIssue !== hit.issue) {
          cancelDwell();
          hoverIssue = hit.issue;
          const hitIssue = hit.issue;
          const hitRect = hit.rect;
          hoverTimer = setTimeout(() => {
            hoverTimer = undefined;
            const handlers = ceHandlers;
            if (handlers !== null && hoverIssue !== null) {
              handlers.onIssueHover(hitIssue, hitRect);
            }
          }, 150);
        }
      });
    },
    { passive: true, capture: true },
  );
}

function paint(field: HTMLElement): void {
  try {
    const reg = registry();
    if (reg === null) return;
    const issues = lastIssues.get(field) ?? [];
    const byType: Record<Issue['type'], Range[]> = { layout: [], spell: [], advisory: [] };
    const hitEntries: HitEntry[] = [];
    for (const issue of issues) {
      const range = rangeFor(field, issue.range.start, issue.range.end);
      if (range !== null) {
        byType[issue.type].push(range);
        const rects = [...range.getClientRects()]
          .filter((r) => r.width > 0)
          .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));
        if (rects.length > 0) hitEntries.push({ issue, rects });
      }
    }
    hitStore.set(field, hitEntries);
    for (const type of Object.keys(byType) as Issue['type'][]) {
      const ranges = byType[type];
      const HighlightCtor = (
        globalThis as unknown as { Highlight?: new (...r: Range[]) => HighlightLike }
      ).Highlight;
      if (ranges.length === 0 || HighlightCtor === undefined) {
        reg.delete(REGISTRY_NAMES[type]);
        continue;
      }
      reg.set(REGISTRY_NAMES[type], new HighlightCtor(...ranges));
    }
  } catch (e) {
    // Diagnostics (task 4.3): name/class only — never user text (Rule 3).
    log.warn(
      'ce paint failed: ' +
        (e instanceof Error
          ? e.name + ': ' + e.message.slice(0, 80)
          : Object.prototype.toString.call(e)),
    );
    throw e;
  }
}

/** Render (or re-render) the issue highlights over a contenteditable field. */
export function renderCeIssues(field: HTMLElement, issues: Issue[]): void {
  ensurePageStyles();
  lastIssues.set(field, issues);
  paint(field);

  // Re-anchor: site mutations replace text nodes; ranges drift. Debounced
  // 150 ms re-render from the stored issues (ARCH §4.3, UX §4.2).
  let observer = observers.get(field);
  if (observer === undefined) {
    observer = new MutationObserver(() => {
      if (lastIssues.get(field) === undefined) return;
      paint(field);
    });
    observers.set(field, observer);
    observer.observe(field, { characterData: true, childList: true, subtree: true });
  }
}

/** Remove highlights + observer for a field (blur / store clear). */
export function clearCeIssues(field: HTMLElement): void {
  lastIssues.delete(field);
  hitStore.delete(field);
  observers.get(field)?.disconnect();
  observers.delete(field);
  const reg = registry();
  if (reg !== null) {
    reg.delete(REGISTRY_NAMES.spell);
    reg.delete(REGISTRY_NAMES.layout);
    reg.delete(REGISTRY_NAMES.advisory);
  }
}
