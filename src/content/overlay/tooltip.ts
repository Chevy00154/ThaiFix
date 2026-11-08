/**
 * Suggestion card — task 4.5 (.docs/6_TASKS.md), spec: 3_UX_FLOW.md §4.4.
 *
 * One card per overlay, built into the card layer on open and removed on
 * close. Every node is created via createElement/textContent — innerHTML is
 * banned (Rule 3/XSS; issue text is user content and must never become HTML).
 *
 * Positioning: below the anchor rect by default (8px gap), flips above when
 * it would overflow the viewport, clamped to an 8px margin on both axes
 * (pure math in computeCardPosition — node-tested). Scroll-close per §4.4:
 * accumulated scroll delta > 24px closes the card.
 *
 * Keyboard (Enter/Tab/Esc + focus trap) lands with task 4.7; the card exposes
 * callbacks so that wiring is pure plumbing.
 */
import type { Issue, IssueType } from '../../shared/types.ts';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** Pure anchor math: below by default, flip above on overflow, clamp 8px margins. */
export function computeCardPosition(
  anchor: Rect,
  card: Size,
  viewport: Viewport,
  gap = 8,
): { left: number; top: number; flipped: boolean } {
  const width = Math.min(card.width, Math.max(0, viewport.width - gap * 2));
  const height = card.height;
  const left = Math.max(gap, Math.min(anchor.left, viewport.width - width - gap));
  let top = anchor.bottom + gap;
  let flipped = false;
  if (top + height > viewport.height - gap) {
    const above = anchor.top - gap - height;
    if (above >= gap || above > top) {
      top = above;
      flipped = true;
    }
  }
  const maxTop = Math.max(gap, viewport.height - height - gap);
  top = Math.max(gap, Math.min(top, maxTop));
  return { left, top, flipped };
}

/** UI strings via chrome.i18n (task 5.8 sweep — was hardcoded Thai in 4.5).
 *  t() guards chrome absence so the module is importable in Node tests. */
function t(name: string): string {
  if (typeof chrome === 'undefined' || chrome.i18n === undefined) return name;
  const s = chrome.i18n.getMessage(name);
  return s.length > 0 ? s : name;
}

function classLabel(type: IssueType): string {
  return t(
    type === 'layout'
      ? 'cardLabelLayout'
      : type === 'spell'
        ? 'cardLabelSpell'
        : 'cardLabelAdvisory',
  );
}

function chipFor(confidence: number): { label: string; band: string } {
  if (confidence >= 0.85) return { label: t('chipSure'), band: 'sure' };
  if (confidence >= 0.6) return { label: t('chipLikely'), band: 'likely' };
  return { label: t('chipGuess'), band: 'guess' };
}

export interface CardCallbacks {
  onApply(suggestionText: string): void;
  onIgnore(): void;
  onAddToDict(): void;
  onClose(): void;
}

export class SuggestionCard {
  readonly #layer: HTMLElement;
  #el: HTMLDivElement | null = null;
  #anchor: Rect | null = null;
  #scrollStart: { x: number; y: number } | null = null;
  #onScroll: ((e: Event) => void) | null = null;
  #callbacks: CardCallbacks;
  #selected = 0;

  constructor(cardLayer: HTMLElement, callbacks: CardCallbacks) {
    this.#layer = cardLayer;
    this.#callbacks = callbacks;
  }

  get isOpen(): boolean {
    return this.#el !== null;
  }

  /** Options offered by the card (primary first) — for keyboard cycling (4.7). */
  get options(): string[] {
    if (this.#el === null) return [];
    return [...this.#el.querySelectorAll<HTMLElement>('.tfx-fix, .tfx-alt')].map((n) =>
      n.textContent === null ? '' : n.textContent,
    );
  }

  /** Currently selected option text (primary until Tab/↑/↓ cycles). */
  getSelected(): string {
    return this.#selectedText();
  }

  open(anchor: Rect, issue: Issue): void {
    this.close();
    const el = document.createElement('div');
    el.className = 'tfx-card';
    el.dataset.type = issue.type;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    // Screen-reader announcement (UX §4.4): the exact §4.4 copy. This text is
    // rendered to the user's OWN screen reader — same visibility as the
    // visible card, nothing stored or transmitted (Rule 3).
    const sr = document.createElement('span');
    sr.className = 'tfx-sr-only';
    sr.textContent = chrome.i18n.getMessage('srAnnounce', [classLabel(issue.type), issue.original]);

    // head: class label + confidence chip + close
    const head = document.createElement('div');
    head.className = 'tfx-card-head';
    const dot = document.createElement('span');
    dot.className = 'tfx-dot';
    const label = document.createElement('span');
    label.className = 'tfx-card-class';
    label.textContent = classLabel(issue.type);
    const chip = document.createElement('span');
    const { label: chipLabel, band } = chipFor(issue.confidence);
    chip.className = `tfx-chip tfx-chip-${band}`;
    chip.textContent = chipLabel;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'tfx-close';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', t('ariaClose'));
    closeBtn.addEventListener('click', () => this.#callbacks.onClose());
    head.append(dot, label, chip, closeBtn);

    // main: original ➜ primary fix
    const main = document.createElement('div');
    main.className = 'tfx-card-main';
    const orig = document.createElement('span');
    orig.className = 'tfx-orig';
    orig.textContent = issue.original;
    const arrow = document.createElement('span');
    arrow.className = 'tfx-arrow';
    arrow.textContent = ' ➜ ';
    const fix = document.createElement('span');
    fix.className = 'tfx-fix';
    fix.textContent = issue.primary.text;
    main.append(orig, arrow, fix);

    // alternates (max 3)
    const alts = document.createElement('ul');
    alts.className = 'tfx-alts';
    for (const alt of issue.alternates.slice(0, 3)) {
      const li = document.createElement('li');
      li.className = 'tfx-alt';
      li.textContent = alt.text;
      alts.append(li);
    }

    // actions
    const actions = document.createElement('div');
    actions.className = 'tfx-card-actions';
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'tfx-act tfx-act-apply';
    applyBtn.textContent = t('cardApply');
    applyBtn.addEventListener('click', () => this.#callbacks.onApply(this.#selectedText()));
    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'tfx-act';
    ignoreBtn.textContent = t('cardIgnore');
    ignoreBtn.addEventListener('click', () => this.#callbacks.onIgnore());
    const dictBtn = document.createElement('button');
    dictBtn.type = 'button';
    dictBtn.className = 'tfx-act';
    dictBtn.textContent = t('cardDict');
    dictBtn.addEventListener('click', () => this.#callbacks.onAddToDict());
    actions.append(applyBtn, ignoreBtn, dictBtn);

    // footer hints
    const foot = document.createElement('div');
    foot.className = 'tfx-card-foot';
    foot.textContent = t('cardFoot');

    el.append(sr, head, main);
    if (issue.alternates.length > 0) el.append(alts);
    el.append(actions, foot);

    this.#el = el;
    this.#anchor = anchor;
    this.#selected = 0;
    this.#layer.append(el);
    this.#position();

    // scroll-close (§4.4): accumulated delta > 24px
    this.#scrollStart = { x: window.scrollX, y: window.scrollY };
    this.#onScroll = (): void => {
      if (this.#scrollStart === null) return;
      const dx = Math.abs(window.scrollX - this.#scrollStart.x);
      const dy = Math.abs(window.scrollY - this.#scrollStart.y);
      if (dx > 24 || dy > 24) this.close();
    };
    window.addEventListener('scroll', this.#onScroll, { passive: true });
  }

  #selectedText(): string {
    const options = this.options;
    return options[this.#selected] ?? options[0] ?? '';
  }

  /** Cycle the alternate selection (Tab, task 4.7). */
  cycleSelection(delta: number): void {
    const options = this.options;
    if (options.length === 0) return;
    this.#selected = (this.#selected + delta + options.length) % options.length;
    const nodes = this.#el?.querySelectorAll<HTMLElement>('.tfx-fix, .tfx-alt') ?? [];
    nodes.forEach((n, i) => n.classList.toggle('tfx-selected', i === this.#selected));
  }

  #position(): void {
    if (this.#el === null || this.#anchor === null) return;
    const size = { width: this.#el.offsetWidth, height: this.#el.offsetHeight };
    const viewport: Viewport = { width: window.innerWidth, height: window.innerHeight };
    const pos = computeCardPosition(this.#anchor, size, viewport);
    this.#el.style.left = `${Math.round(pos.left)}px`;
    this.#el.style.top = `${Math.round(pos.top)}px`;
    this.#el.dataset.flipped = pos.flipped ? 'true' : 'false';
  }

  /** Reposition after viewport changes (rAF-coalesced; caller owns the throttle). */
  reposition(): void {
    if (this.#el === null) return;
    this.#position();
  }

  close(): void {
    if (this.#onScroll !== null) window.removeEventListener('scroll', this.#onScroll);
    this.#onScroll = null;
    this.#el?.remove();
    this.#el = null;
    this.#anchor = null;
    this.#scrollStart = null;
  }
}
