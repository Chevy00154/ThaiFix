/**
 * Mirror-layer geometry for <input>/<textarea> — task 4.4 (.docs/6_TASKS.md),
 * spec: 3_UX_FLOW.md §4.2–4.4.
 *
 * Text controls have no paintable DOM ranges, so a GHOST div replicates the
 * field's text metrics inside the overlay's mirror layer (shadow DOM — site
 * styles cannot touch it). Issue ranges are measured as client rects over the
 * ghost's text node and painted as absolutely-positioned squiggles at viewport
 * coordinates (the mirror layer is fixed inset-0, so ghost rects ARE viewport
 * rects).
 *
 * Sync: input re-renders content; field scroll + window scroll/resize are
 * rAF-coalesced; a ResizeObserver tracks field size/zoom changes. All field
 * listeners detach on blur (teardown contract, UX §11).
 */
import type { Issue } from '../../shared/types.ts';
import type { OverlayHost } from './overlay-host.ts';

type ControlField = HTMLInputElement | HTMLTextAreaElement;

interface GhostBinding {
  ghost: HTMLDivElement;
  field: ControlField;
  issues: Issue[];
  handlers: MirrorHandlers;
  cleanup: () => void;
}

const bindings = new WeakMap<ControlField, GhostBinding>();

/** Style properties that change text metrics — copied from field to ghost. */
const MIRROR_STYLES: readonly string[] = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontVariantCaps',
  'letterSpacing',
  'wordSpacing',
  'textIndent',
  'textTransform',
  'lineHeight',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopStyle',
  'borderRightStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'boxSizing',
  'whiteSpace',
  'overflowWrap',
  'wordBreak',
  'tabSize',
];

/** Inline SVG wave per issue type (§4.3 palette; static — data URIs can't use vars). */
const SQUIGGLE_URI: Record<Issue['type'], string> = {
  // red / blue / green wavy 6x3 — encoded for url()
  spell:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 2.4 Q1.5 0.6 3 2.4 T6 2.4' fill='none' stroke='%23DC2626' stroke-width='1.2'/%3E%3C/svg%3E\")",
  layout:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 2.4 Q1.5 0.6 3 2.4 T6 2.4' fill='none' stroke='%232563EB' stroke-width='1.2'/%3E%3C/svg%3E\")",
  advisory:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 1.5 H6' fill='none' stroke='%23059669' stroke-width='1.2' stroke-dasharray='2 1.5'/%3E%3C/svg%3E\")",
};

const DARK_SQUIGGLE_URI: Record<Issue['type'], string> = {
  spell:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 2.4 Q1.5 0.6 3 2.4 T6 2.4' fill='none' stroke='%23F87171' stroke-width='1.2'/%3E%3C/svg%3E\")",
  layout:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 2.4 Q1.5 0.6 3 2.4 T6 2.4' fill='none' stroke='%2360A5FA' stroke-width='1.2'/%3E%3C/svg%3E\")",
  advisory:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 1.5 H6' fill='none' stroke='%2334D399' stroke-width='1.2' stroke-dasharray='2 1.5'/%3E%3C/svg%3E\")",
};

function paintGhost(ghost: HTMLDivElement, field: ControlField, dark: boolean): void {
  const cs = getComputedStyle(field);
  for (const prop of MIRROR_STYLES) {
    ghost.style.setProperty(camelToKebab(prop), cs.getPropertyValue(camelToKebab(prop)));
  }
  const rect = field.getBoundingClientRect();
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.overflow = 'hidden';
  ghost.style.pointerEvents = 'none';
  ghost.style.color = 'transparent';
  ghost.style.zIndex = '1';
  ghost.dataset.dark = dark ? 'dark' : 'light';
  // textarea content scrolls; the ghost scrolls in lockstep
  ghost.scrollTop = field.scrollTop;
  ghost.scrollLeft = field.scrollLeft;
}

function camelToKebab(s: string): string {
  return s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function render(overlay: OverlayHost, binding: GhostBinding): void {
  const { ghost, field, issues } = binding;
  // fresh squiggle layer: ghost content = field value (+ ZWSP so a trailing
  // newline paints its line), ranges measured over the single text node
  const dark = ghost.dataset.dark === 'dark';
  ghost.textContent = '';
  const textNode = document.createTextNode(`${field.value}\u200B`);
  ghost.append(textNode);

  for (const squiggle of ghost.querySelectorAll('.tfx-squiggle')) squiggle.remove();
  // Range rects are VIEWPORT coordinates; the squiggle is absolutely
  // positioned inside the ghost, whose offsets resolve against the ghost's
  // PADDING box. Convert once per render — writing viewport coords directly
  // double-offsets every squiggle by the ghost origin (found by the 6.9
  // store screenshots: the wave drifted with the field position).
  const ghostBox = ghost.getBoundingClientRect();
  const boxLeft = ghostBox.left + ghost.clientLeft;
  const boxTop = ghostBox.top + ghost.clientTop;
  const range = document.createRange();
  for (const issue of issues) {
    range.setStart(textNode, issue.range.start);
    range.setEnd(textNode, issue.range.end);
    const rects = range.getClientRects();
    for (let r = 0; r < rects.length; r += 1) {
      const rect = rects[r]!;
      if (rect.width <= 0) continue;
      const el = document.createElement('div');
      el.className = 'tfx-squiggle';
      el.dataset.type = issue.type;
      el.dataset.idx = String(issues.indexOf(issue));
      const issueRef = issue;
      el.addEventListener('mouseenter', () => {
        const b = bindings.get(field);
        if (b?.handlers.onIssueHover !== undefined) {
          // Viewport coords (the card layer is viewport-positioned) —
          // offsetLeft is ghost-local and double-offsets the card.
          const hr = el.getBoundingClientRect();
          b.handlers.onIssueHover(issueRef, {
            left: hr.left,
            top: hr.top,
            right: hr.right,
            bottom: hr.bottom,
          });
        }
      });
      el.addEventListener('mouseleave', () => {
        const b = bindings.get(field);
        if (b?.handlers.onIssueHover !== undefined) b.handlers.onIssueHover(null, null);
      });
      el.style.left = `${rect.left - boxLeft}px`;
      el.style.top = `${rect.bottom - 3 - boxTop}px`;
      el.style.width = `${rect.width}px`;
      el.style.backgroundImage = (dark ? DARK_SQUIGGLE_URI : SQUIGGLE_URI)[issue.type];
      ghost.append(el);
    }
  }
  void overlay;
}

/** Render issues for a control field (creates/refreshes its ghost). */
export interface MirrorHandlers {
  /** Squiggle clicked (§4.6 mirror half) — issue + its squiggle rect. */
  onIssueClick?(
    issue: Issue,
    rect: { left: number; top: number; right: number; bottom: number },
  ): void;
  /** Squiggle hover enter/leave (§4.6 dwell auto-open). null = left. */
  onIssueHover?(
    issue: Issue | null,
    rect: { left: number; top: number; right: number; bottom: number } | null,
  ): void;
}

export function renderControlIssues(
  overlay: OverlayHost,
  field: ControlField,
  issues: Issue[],
  handlers: MirrorHandlers = {},
): void {
  let binding = bindings.get(field);
  if (binding === undefined) {
    const ghost = document.createElement('div');
    ghost.className = 'tfx-ghost';
    overlay.mirrorLayer.append(ghost);
    // Squiggles capture pointer events (hit area). Without this, the real
    // mousedown moves focus off the field → focusout teardown deletes the
    // ghost before the click lands → the card never opens (found by 6.2 E2E).
    ghost.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target !== null && target.classList.contains('tfx-squiggle')) e.preventDefault();
    });
    ghost.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target === null || !target.classList.contains('tfx-squiggle')) return;
      const b = bindings.get(field);
      if (b === undefined || b.handlers.onIssueClick === undefined) return;
      const idx = Number.parseInt(target.dataset.idx ?? '-1', 10);
      const issue = b.issues[idx];
      if (issue === undefined) return;
      const r = target.getBoundingClientRect();
      b.handlers.onIssueClick(issue, {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      });
    });

    // rAF-coalesced sync on field scroll + window scroll/resize (UX §4.2)
    let raf = 0;
    const schedule = (): void => {
      if (raf !== 0) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const b = bindings.get(field);
        if (b === undefined) return;
        paintGhost(ghost, field, window.matchMedia('(prefers-color-scheme: dark)').matches);
        render(overlay, b);
      });
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(field);
    field.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    binding = {
      ghost,
      field,
      issues,
      handlers,
      cleanup: (): void => {
        ro.disconnect();
        field.removeEventListener('scroll', schedule);
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', schedule);
        if (raf !== 0) cancelAnimationFrame(raf);
        ghost.remove();
      },
    };
    bindings.set(field, binding);
  }

  binding.issues = issues;
  binding.handlers = handlers;
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  paintGhost(binding.ghost, field, dark);
  render(overlay, binding);
}

/** Remove the ghost + listeners for a field (blur / store clear). */
export function clearControlIssues(overlay: OverlayHost, field: ControlField): void {
  const binding = bindings.get(field);
  if (binding === undefined) return;
  binding.cleanup();
  bindings.delete(field);
  void overlay;
}
