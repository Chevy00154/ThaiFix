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
  host.dataset.theme = 'auto';

  current = {
    host,
    mirrorLayer,
    cardLayer,
    setTheme(mode: OverlayTheme): void {
      host.dataset.theme = mode; // 4.2 adds the matchMedia auto listener
    },
    detach(): void {
      host.remove();
      current = null;
    },
  };
  return current;
}

/** Test/teardown hook: forget the singleton without touching the DOM. */
export function resetOverlayForTests(): void {
  current = null;
}
