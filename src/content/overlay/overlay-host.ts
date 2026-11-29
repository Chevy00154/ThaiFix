/**
 * Overlay shadow host — task 4.1 (.docs/6_TASKS.md), spec: 3_UX_FLOW.md §4.1.
 *
 * ONE host element per frame, appended to `document.documentElement` (not
 * `body` — dodges `body { position: relative }` site resets). Open shadow root
 * carries overlay.css (imported as text, esbuild '.css': 'text' loader) whose
 * `:host { all: initial }` is the CSS clean-room baseline: site styles can
 * neither reach in nor leak out. Host is fixed/top-left with `pointer-events:
 * none` — only `.tfx-card` re-enables pointer events while open (task 4.5).
 *
 * ADR-7 (architecture note): the spec sketched a `<tfx-overlay>` CUSTOM
 * element, but Edge's content-script isolated worlds expose `customElements`
 * as null (registry-backed `createElement` throws) — verified via CDP probe.
 * A plain `div[data-tfx-overlay]` host with `attachShadow` produces the
 * identical DOM shape (element + open shadow root on documentElement) with one
 * less API dependency. Same styling/behavior; `querySelector` target changes.
 *
 * Fail-soft: every accessor returns null outside a real DOM (node tests);
 * callers wrap in try/catch per ARCH §8. Task 4.2 owns the matchMedia theme
 * plumbing — this module only reflects the requested mode onto data-theme.
 */
import overlayCss from './overlay.css';

export type OverlayTheme = 'auto' | 'light' | 'dark';

export interface OverlayHost {
  host: HTMLElement;
  mirrorLayer: HTMLDivElement;
  cardLayer: HTMLDivElement;
  setTheme(mode: OverlayTheme): void;
  detach(): void;
}

const HOST_ATTR = 'data-tfx-overlay';

let current: OverlayHost | null = null;

// ── Theme plumbing (task 4.2, UX §8) ────────────────────────────────────────
// 'auto' follows prefers-color-scheme via a live matchMedia listener; manual
// 'light'/'dark' overrides win and drop the listener. detach() always cleans
// up (SPA teardown / tests).

let themeMode: OverlayTheme = 'auto';
let mql: MediaQueryList | null = null;
let mqlListener: ((e: MediaQueryListEvent) => void) | null = null;

function prefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

function applyThemeNow(host: HTMLElement, mode: OverlayTheme): void {
  const resolved = mode === 'auto' ? (prefersDark() ? 'dark' : 'light') : mode;
  host.dataset.theme = resolved;
}

function attachAutoListener(host: HTMLElement): void {
  if (
    mqlListener !== null ||
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return;
  }
  mql = window.matchMedia('(prefers-color-scheme: dark)');
  mqlListener = (e: MediaQueryListEvent): void => {
    if (themeMode === 'auto') host.dataset.theme = e.matches ? 'dark' : 'light';
  };
  // Older Chromium accepts addListener; addEventListener exists since 89 (our floor is 110).
  mql.addEventListener('change', mqlListener);
}

function teardownTheme(): void {
  if (mql !== null && mqlListener !== null) mql.removeEventListener('change', mqlListener);
  mql = null;
  mqlListener = null;
}

function applyTheme(host: HTMLElement, mode: OverlayTheme): void {
  themeMode = mode;
  if (mode === 'auto') {
    attachAutoListener(host);
    applyThemeNow(host, 'auto');
  } else {
    teardownTheme();
    applyThemeNow(host, mode);
  }
}

/** Create-or-return the frame's single overlay host; null without a DOM. */
export function ensureOverlay(): OverlayHost | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  if (current !== null && current.host.isConnected) return current;

  const existing = document.documentElement.querySelector<HTMLElement>(`[${HOST_ATTR}]`);
  const host = existing ?? document.createElement('div');
  host.setAttribute(HOST_ATTR, '');

  let shadowRoot = host.shadowRoot;
  if (shadowRoot === null) shadowRoot = host.attachShadow({ mode: 'open' });
  // Idempotent build (SPA re-init / pre-existing host): reuse populated roots.
  let mirrorLayer = shadowRoot.querySelector<HTMLDivElement>('.tfx-mirror-layer');
  let cardLayer = shadowRoot.querySelector<HTMLDivElement>('.tfx-card-layer');
  if (mirrorLayer === null || cardLayer === null) {
    shadowRoot.textContent = '';
    const style = document.createElement('style');
    style.textContent = overlayCss;
    mirrorLayer = document.createElement('div');
    mirrorLayer.className = 'tfx-mirror-layer';
    cardLayer = document.createElement('div');
    cardLayer.className = 'tfx-card-layer';
    shadowRoot.append(style, mirrorLayer, cardLayer);
  }

  if (host.parentElement !== document.documentElement) {
    document.documentElement.appendChild(host);
  }
  // Defense in depth (hostile-CSS fixture, task 4.9): page CSS like
  // `* { all: unset !important }` beats :host rules (page-important wins over
  // shadow-important) — critical host geometry re-asserted inline. Layers are
  // shadow-internal (page `*` can't cross the boundary) and carry their own
  // fixed positioning + z-index for stacking without the host context.
  host.style.position = 'fixed';
  host.style.inset = '0 auto auto 0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '2147483646';
  mirrorLayer.style.position = 'fixed';
  mirrorLayer.style.inset = '0';
  mirrorLayer.style.pointerEvents = 'none';
  mirrorLayer.style.zIndex = '2147483646';
  cardLayer.style.position = 'fixed';
  cardLayer.style.inset = '0';
  cardLayer.style.pointerEvents = 'none';
  cardLayer.style.zIndex = '2147483646';
  // Card actions are clicks on the page surface: a real mousedown would move
  // focus off the field (focusout teardown races the action). Keep the field
  // focused while interacting with the card (UX §6 — keyboard flow continues
  // on the field). Found by 6.2 E2E.
  cardLayer.addEventListener('mousedown', (e) => e.preventDefault());

  current = {
    host,
    mirrorLayer,
    cardLayer,
    setTheme: (mode) => applyTheme(host, mode),
    detach(): void {
      teardownTheme();
      host.remove();
      current = null;
    },
  };
  applyTheme(host, 'auto'); // default (UX §8): follow the OS until overridden
  return current;
}

/** Test/teardown hook: forget the singleton without touching the DOM. */
export function resetOverlayForTests(): void {
  current = null;
}
