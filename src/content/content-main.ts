/**
 * ThaiFix content script — entry point (2_ARCHITECTURE.md §3, §8 fail-soft).
 *
 * Task 2.9: field lifecycle delegated to field-monitor (focus, IME guard,
 * throttled input); layout quick-path stages Issues into the SuggestionStore
 * (no UI yet — counts via debug log only). Task 2.8's `COMMAND_CONVERT_
 * SELECTION` hotkey path is unchanged. Phase 4 adds the overlay consumer.
 *
 * Logging rule: static enum strings + counts only — never field values or
 * anything derived from user content (Rule 3; the log sink can't accept it).
 */
import { log, setLogDebugEnabled } from '../shared/log.ts';
import { isMsg } from '../shared/messages.ts';
import type { Issue } from '../shared/types.ts';
import { convertLayout, quickPathIssues } from '../engine/layout/converter.ts';
import { createEngineValidation } from '../engine/layout/validation.ts';
import { createEngineFacade } from '../engine/engine-facade.ts';
import { loadDict, loadEnDict, loadTypos } from '../engine/dict/dict-loader.ts';
import { createSegmenter } from '../engine/dict/segmenter.ts';
import { UserDictStore } from '../engine/dict/user-dict.ts';
import {
  STORAGE_KEYS,
  loadSettings,
  migrateSettings,
  patchSettings,
  type FeatureFlags,
  type LayoutId,
  type Settings,
} from '../shared/settings.ts';
import { startFieldMonitoring, type MonitoredField } from './field-monitor.ts';
import { suggestionStore } from './suggestion-store.ts';
import { replaceInContentEditable, replaceInControl, tryUndoControl } from './replacement.ts';
import { ensureOverlay, type OverlayHost } from './overlay/overlay-host.ts';
import { registerCeHitHandlers } from './overlay/highlight.ts';
import type { Rect } from './overlay/tooltip.ts';
import { clearCeIssues, renderCeIssues } from './overlay/highlight.ts';
import { clearControlIssues, renderControlIssues } from './overlay/mirror.ts';
import { SuggestionCard } from './overlay/tooltip.ts';

/** True while the page is considered hostile/failed — all work is skipped. */
let disabled = false;

type ActiveField = {
  el: MonitoredField;
  kind: 'input' | 'textarea' | 'contenteditable';
};

let activeField: ActiveField | null = null;
let overlayHost: OverlayHost | null = null;
let card: SuggestionCard | null = null;
let mirrorHoverHandler: ((issue: Issue | null, rect: Rect | null) => void) | null = null;

// Real dictionaries + user-dict mirror (task 3.10): the converter scores
// against the shipped 25k dictionary via the segmenter; user words join the
// known set live (content-main owns the chrome.storage wiring — engine stays
// chrome-free per the boundary rule).
// The dict-heavy objects are built LAZILY on first field use (§6.2: "Dictionary
// parse (first field focus) ≤ 250 ms CPU") — the 6.4 browser bench measured a
// 117 ms main-thread long task when this ran at script eval, and the host page
// must load long-task-free. userDictStore is cheap and stays eager so the
// storage wiring can populate it before any field is focused.
const userDictStore = new UserDictStore();

interface Engine {
  validation: ReturnType<typeof createEngineValidation>;
  facade: ReturnType<typeof createEngineFacade>;
}
let engine: Engine | null = null;

/** Build (once) and return the dict-backed engine pieces. Fail-soft caller. */
function ensureEngine(): Engine {
  if (engine !== null) return engine;
  const segmenter = createSegmenter({ dict: loadDict().map, userDict: userDictStore.added });
  const validation = createEngineValidation({ segmenter, enDict: loadEnDict().set });
  const facade = createEngineFacade({
    dict: loadDict().map,
    userDict: userDictStore,
    typos: loadTypos(),
  });
  engine = { validation, facade };
  return engine;
}

let activeLayout: LayoutId = 'kedmanee'; // live from settings (task 5.2)
let features: FeatureFlags = { layoutConvert: true, spell: true, advisory: false };
let activeEnabled = true; // global master + this site's override (hot from 5.2)
let diagnoseMode = false; // §6.4: enables performance.mark/measure pairs

/**
 * §6.4 measurement instrumentation: `tfx:convert` / `tfx:spellpass` /
 * `tfx:overlay` performance.measure pairs, no-op (one branch) unless Diagnose
 * mode is on — production emits zero telemetry. Marks carry counts only
 * (Rule 3); field text never enters a name or mark.
 */
function timedRun(name: string, fn: () => void): void {
  if (!diagnoseMode) {
    fn();
    return;
  }
  const startMark = `tfx:${name}-start`;
  const endMark = `tfx:${name}-end`;
  performance.mark(startMark);
  try {
    fn();
  } finally {
    performance.mark(endMark);
    performance.measure(`tfx:${name}`, startMark, endMark);
  }
}

/** Apply a settings snapshot to the live overlay + module state (hot, no reload). */
function applySettings(settings: Settings): void {
  diagnoseMode = settings.diagnose;
  setLogDebugEnabled(settings.diagnose);
  activeLayout = settings.layout;
  features = { ...settings.features };
  const wasEnabled = activeEnabled;
  activeEnabled = settings.enabled && settings.siteOverrides[location.hostname] !== false;
  if (overlayHost !== null) overlayHost.setTheme(settings.theme);
  // Transition to disabled: clear card + highlights + staged issues (UX §11)
  if (wasEnabled && !activeEnabled) {
    card?.close();
    if (activeField !== null) {
      clearFieldIssues(activeField);
      suggestionStore.clear(activeField.el);
    }
  }
  log.debug('settings applied', settings.enabled ? 1 : 0);
}

function extractText(field: ActiveField): string {
  return field.kind === 'contenteditable'
    ? (field.el.textContent ?? '')
    : (field.el as HTMLInputElement | HTMLTextAreaElement).value;
}

/** Non-empty selection within a control; null = no selection (CE: whole field in 2.8). */
function selectionRange(field: ActiveField): { start: number; end: number } | null {
  if (field.kind === 'contenteditable') return null;
  const el = field.el as HTMLInputElement | HTMLTextAreaElement;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/** Hotkey body (UX §6): selection → (caret-word, Phase 3) → whole-field fallback. */
export function handleConvertSelection(): void {
  const field = activeField;
  if (field === null) {
    log.debug('convert: no active field');
    return;
  }
  const whole = extractText(field);
  const sel = selectionRange(field);
  const source = sel === null ? whole : whole.slice(sel.start, sel.end);
  const offset = sel === null ? 0 : sel.start;
  if (source.length < 2) {
    log.debug('convert: target too short');
    return;
  }

  const { validation } = ensureEngine();
  const outcome = convertLayout(source, 'qwerty', activeLayout, { validation });
  if (outcome === null) {
    log.debug('convert: nothing to fix');
    return;
  }

  // Apply last→first so earlier [start,end) anchors stay valid after edits.
  let applied = 0;
  for (const run of [...outcome.runs].reverse()) {
    const req = {
      start: offset + run.start,
      end: offset + run.end,
      original: run.original,
      suggestion: run.converted,
    };
    const result =
      field.kind === 'contenteditable'
        ? replaceInContentEditable(field.el, req)
        : replaceInControl(field.el as HTMLInputElement | HTMLTextAreaElement, req);
    if (result.ok) applied += 1;
    else log.debug('convert run skipped'); // static reason only
  }
  log.debug('convert applied runs', applied);
}

/** Quick-path body (DATA §4.3): stage layout issues for the focused field. */
function onFieldInput(field: ActiveField): void {
  if (!activeEnabled) {
    card?.close();
    suggestionStore.clear(field.el);
    return;
  }
  card?.close(); // any edit invalidates the open card (UX §6: typing closes)
  highlightsCleared = false;
  const text = extractText(field);
  const { validation, facade } = ensureEngine();
  let layoutIssues: Issue[] = [];
  if (features.layoutConvert) {
    timedRun('convert', () => {
      layoutIssues = quickPathIssues(text, activeLayout, { validation });
    });
  }
  let spellIssues: Issue[] = [];
  if (features.spell) {
    timedRun('spellpass', () => {
      spellIssues = facade.check(text, { advisory: features.advisory });
    });
  }
  const issues = [...layoutIssues, ...spellIssues].filter(
    (i) => !sessionIgnored.has(i.original), // เพิกเฉย = session-ignore (UX §5)
  );
  suggestionStore.setIssues(field.el, issues);
  timedRun('overlay', () => renderFieldIssues(field, issues));
  log.debug('quick-path staged issues', issues.length);
}

/** Render staged issues through the overlay path matching the field kind. */
function renderFieldIssues(field: ActiveField, issues: Issue[]): void {
  if (overlayHost === null) return;
  if (field.kind === 'contenteditable') {
    renderCeIssues(field.el, issues);
    return;
  }
  if (field.el instanceof HTMLInputElement || field.el instanceof HTMLTextAreaElement) {
    renderControlIssues(overlayHost, field.el, issues, {
      onIssueClick: (issue, rect) => openCardFor(field, issue, rect),
      onIssueHover: mirrorHoverHandler ?? undefined,
    });
  }
}

// ── Suggestion card (task 4.5 + mirror-click half of 4.6) ──────────────────

/** Words the user dismissed with เพิกเฉย this session (memory only, PRD G3). */
const sessionIgnored = new Set<string>();

function openCardFor(
  _field: ActiveField,
  issue: Issue,
  rect: { left: number; top: number; right: number; bottom: number },
): void {
  // _field reserved for 4.7 (Enter applies to the active field's caret state)
  if (overlayHost === null || card === null) return;
  card.open(rect, issue);
}

function closeCardAndRefocus(field: ActiveField | null): void {
  card?.close();
  if (field !== null && field.el instanceof HTMLElement) field.el.focus();
}

// ── Card keyboard map (task 4.7, UX §6) + toast + stats ────────────────────
let highlightsCleared = false; // two-stage Esc: stage 2 clears until next edit
let sessionFixes = 0; // toast habituation counter (§4.5)

function applySelectedFromCard(): void {
  if (activeField === null || card === null) return;
  const suggestionText = card.getSelected();
  if (suggestionText === '') return;
  const issues = suggestionStore.getIssues(activeField.el);
  const issue =
    issues.find((i) => suggestionText === i.primary.text) ??
    issues.find((i) => i.alternates.some((a) => a.text === suggestionText));
  if (issue === undefined) {
    card.close();
    return;
  }
  const result =
    activeField.kind === 'contenteditable'
      ? replaceInContentEditable(activeField.el, {
          start: issue.range.start,
          end: issue.range.end,
          original: issue.original,
          suggestion: suggestionText,
        })
      : replaceInControl(activeField.el as HTMLInputElement | HTMLTextAreaElement, {
          start: issue.range.start,
          end: issue.range.end,
          original: issue.original,
          suggestion: suggestionText,
        });
  if (result.ok) {
    sessionFixes += 1;
    incrementStats(issue.type);
    showToast(activeField, issue.range.start);
    highlightsCleared = false;
    card.close();
    if (
      activeField.el instanceof HTMLInputElement ||
      activeField.el instanceof HTMLTextAreaElement
    ) {
      const caret = result.caret;
      activeField.el.setSelectionRange(caret, caret);
    }
    onFieldInput(activeField); // live re-check
  } else {
    log.warn('kbd apply FAILED (round-trip)');
    card.close();
  }
}

/** Counts only — settings-shaped data, never text (PRD G2). */
function incrementStats(type: 'layout' | 'spell' | 'advisory'): void {
  void chrome.storage.local
    .get(STORAGE_KEYS.stats)
    .then((bag) => {
      const stats =
        (bag[STORAGE_KEYS.stats] as
          { fixesAccepted?: number; byType?: Record<string, number> } | undefined) ?? {};
      const next = {
        fixesAccepted: (stats.fixesAccepted ?? 0) + 1,
        byType: { ...stats.byType, [type]: (stats.byType?.[type] ?? 0) + 1 },
      };
      return chrome.storage.local.set({ [STORAGE_KEYS.stats]: next });
    })
    .catch(() => log.debug('stats write skipped'));
}

function showToast(field: ActiveField, fixStart: number): void {
  if (sessionFixes > 10) return; // habituation (§4.5)
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  if (overlayHost === null) return;
  const host = overlayHost.host;
  const shadow = host.shadowRoot;
  if (shadow === null) return;
  const old = shadow.querySelector('.tfx-toast');
  if (old !== null) old.remove();
  const toast = document.createElement('div');
  toast.className = 'tfx-toast';
  toast.setAttribute('role', 'status');
  toast.textContent = chrome.i18n.getMessage('toastApplied');
  overlayHost.cardLayer.append(toast);
  const fieldRect = field.el.getBoundingClientRect();
  toast.style.left = `${Math.round(fieldRect.left)}px`;
  toast.style.top = `${Math.round(fieldRect.bottom + 8)}px`;
  void fixStart;
  setTimeout(() => toast.remove(), 3000);
}

// ── Hover dwell (task 4.6, UX §5: 150 ms over a squiggle auto-opens) ───────
let hoverDwell: ReturnType<typeof setTimeout> | undefined;
let hoverSource: 'ce' | 'mirror' | null = null;

function openCardFromHover(issue: Issue, rect: Rect): void {
  if (activeField === null) return;
  card?.open(rect, issue);
}

function cancelHoverDwell(source: 'ce' | 'mirror'): void {
  if (hoverSource !== source) return; // the other path owns the current dwell
  if (hoverDwell !== undefined) {
    clearTimeout(hoverDwell);
    hoverDwell = undefined;
  }
  hoverSource = null;
}

function scheduleHoverDwell(issue: Issue, rect: Rect | null, source: 'ce' | 'mirror'): void {
  if (rect === null) return; // invariant: rect accompanies a non-null issue
  cancelHoverDwell(source);
  hoverSource = source;
  hoverDwell = setTimeout(() => {
    hoverDwell = undefined;
    hoverSource = null;
    openCardFromHover(issue, rect);
  }, 150);
}

function applyFix(field: ActiveField, issue: Issue, suggestionText: string): void {
  const req = {
    start: issue.range.start,
    end: issue.range.end,
    original: issue.original,
    suggestion: suggestionText,
  };
  const result =
    field.kind === 'contenteditable'
      ? replaceInContentEditable(field.el, req)
      : replaceInControl(field.el as HTMLInputElement | HTMLTextAreaElement, req);
  if (result.ok) {
    closeCardAndRefocus(field);
    onFieldInput(field); // live re-check: issues refresh after the edit
  } else {
    log.debug('card apply skipped'); // static reason only
    card?.close();
  }
}

function clearFieldIssues(field: ActiveField): void {
  if (overlayHost === null) return;
  if (field.kind === 'contenteditable') {
    clearCeIssues(field.el);
    return;
  }
  if (field.el instanceof HTMLInputElement || field.el instanceof HTMLTextAreaElement) {
    clearControlIssues(overlayHost, field.el);
  }
}

function init(): void {
  // Shadow overlay host (task 4.1) — one per frame; highlights and cards
  // render into its layers from tasks 4.3/4.5 onward.
  const overlay = ensureOverlay();
  if (overlay === null) {
    log.debug('overlay unavailable');
    overlayHost = null;
  } else {
    overlayHost = overlay;
    // Suggestion card (task 4.5): callbacks close over the ACTIVE field.
    card = new SuggestionCard(overlay.cardLayer, {
      onApply: (suggestionText) => {
        if (activeField === null) return;
        // the fix targets the last-staged issue for the selected suggestion
        const issues = suggestionStore.getIssues(activeField.el);
        const issue =
          issues.find((i) => suggestionText === i.primary.text) ??
          issues.find((i) => i.alternates.some((a) => a.text === suggestionText));
        if (issue === undefined) {
          card?.close();
          return;
        }
        applyFix(activeField, issue, suggestionText);
      },
      onIgnore: () => {
        if (activeField === null) return;
        const issues = suggestionStore.getIssues(activeField.el);
        for (const i of issues) sessionIgnored.add(i.original);
        card?.close();
        onFieldInput(activeField); // re-check: ignored runs drop out
      },
      onAddToDict: () => {
        if (activeField === null) return;
        const issues = suggestionStore.getIssues(activeField.el);
        const words = issues.map((i) => i.primary.text);
        void chrome.storage.local
          .get(STORAGE_KEYS.userDict)
          .then((bag) => {
            const ud = bag[STORAGE_KEYS.userDict] as
              { added?: unknown; ignored?: unknown } | undefined;
            const added = new Set<string>(Array.isArray(ud?.added) ? (ud.added as string[]) : []);
            for (const w of words) added.add(w);
            const next = {
              added: [...added],
              ignored: Array.isArray(ud?.ignored) ? (ud.ignored as string[]) : [],
            };
            return chrome.storage.local.set({ [STORAGE_KEYS.userDict]: next }).then(() => {
              userDictStore.setAll(next); // live update (mirror invalidation)
            });
          })
          .then(() => {
            card?.close();
            if (activeField !== null) onFieldInput(activeField);
          })
          .catch(() => log.debug('add-to-dict failed'));
      },
      onClose: () => closeCardAndRefocus(activeField),
    });
    // CE hit-testing + hover dwell (task 4.6): clicks and pointer moves over
    // Highlight ranges (§5). Mirror squiggle hover arrives via MirrorHandlers.
    registerCeHitHandlers({
      onIssueClick: (issue, rect, _field) => {
        cancelHoverDwell('ce');
        if (activeField !== null) openCardFor(activeField, issue, rect);
      },
      onIssueHover: (issue, rect) => {
        if (issue === null) {
          cancelHoverDwell('ce');
          return;
        }
        scheduleHoverDwell(issue, rect, 'ce');
      },
    });
    // Mirror squiggle hover (§4.6): same dwell path, OWNED separately — the
    // CE pointermove miss-callback must not cancel a mirror-initiated dwell.
    mirrorHoverHandler = (issue, rect) => {
      if (issue === null) {
        cancelHoverDwell('mirror');
        return;
      }
      scheduleHoverDwell(issue, rect, 'mirror');
    };
    // §5 outside-click: close the card unless the click is in the card or the
    // focused field (the hit-test dispatches 'tfx:outside-click' on misses).
    document.addEventListener('tfx:outside-click', () => {
      if (card?.isOpen !== true) return;
      if (activeField !== null && document.activeElement === activeField.el) return;
      card.close();
    });
    // Keyboard map (task 4.7, UX §6): while the card is open the field keeps
    // focus and this document-capture listener maps keys. Field typing is
    // never intercepted — printable keys just close the card. Esc works in
    // BOTH states (stage 1 card open, stage 2 card closed).
    document.addEventListener(
      'keydown',
      (e) => {
        if (activeField === null) return;
        // Ctrl/Cmd+Z: extension-managed single-step undo for the control path.
        // Native undo has no entry for script-set values (found by 6.2 E2E) —
        // restore from the replacement snapshot when our write is still the
        // field's last change; otherwise native undo proceeds (UX §4.5).
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
          const el = activeField.el;
          if (
            (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
            tryUndoControl(el)
          ) {
            e.preventDefault();
            return;
          }
        }
        if (e.altKey || e.ctrlKey || e.metaKey) return; // global combos pass through
        const c = card;
        const cardOpen = c !== null && c.isOpen;
        if (cardOpen) {
          if (e.key === 'Enter') {
            e.preventDefault();
            applySelectedFromCard();
          } else if (e.key === 'Tab') {
            e.preventDefault(); // trap: Tab cycles, never moves focus (§6)
            c.cycleSelection(e.shiftKey ? -1 : 1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            c.cycleSelection(1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            c.cycleSelection(-1);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            c.close(); // stage 1: card closes, highlights remain
            highlightsCleared = true;
          } else if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') {
            c.close(); // any typing closes immediately; field receives the key
          }
          return;
        }
        // card closed: stage-2 Esc clears highlights until the next edit
        if (e.key === 'Escape' && highlightsCleared) {
          e.preventDefault();
          clearFieldIssues(activeField);
          highlightsCleared = false;
        }
      },
      true,
    );
  }
  // Delegated lifecycle via field-monitor (3_UX_FLOW.md §2): focus tracking,
  // IME guard, throttled quick-path trigger — one listener set per frame.
  startFieldMonitoring({
    onFieldFocused: (f) => {
      activeField = { el: f.el, kind: f.kind };
    },
    onFieldBlurred: (el) => {
      if (activeField !== null && activeField.el === el) {
        card?.close(); // card dies with the field (UX §11)
        clearFieldIssues(activeField); // highlights die with the field (UX §11)
        activeField = null;
      }
      suggestionStore.clear(el); // PRD G3: per-field state dies on blur
    },
    onInput: (f) => {
      if (disabled) return;
      if (activeField !== null && activeField.el === f.el) onFieldInput(activeField);
      else onFieldInput({ el: f.el, kind: f.kind });
    },
  });
  // Hotkey relay target (2_ARCHITECTURE.md §4.2): SW → this frame.
  chrome.runtime.onMessage.addListener((raw) => {
    if (isMsg(raw) && raw.type === 'COMMAND_CONVERT_SELECTION') handleConvertSelection();
    return false;
  });
  // User-dict mirror wiring (DATA §3.4, deferred from task 3.8): initial load
  // + live invalidation. Values are the user's own words — settings-shaped
  // data only, never field text (PRD G2).
  void chrome.storage.local
    .get(STORAGE_KEYS.userDict)
    .then((bag) => {
      const ud = bag[STORAGE_KEYS.userDict] as { added?: unknown; ignored?: unknown } | undefined;
      userDictStore.setAll({
        added: Array.isArray(ud?.added) ? (ud.added as string[]) : [],
        ignored: Array.isArray(ud?.ignored) ? (ud.ignored as string[]) : [],
      });
      log.debug('user dict loaded', userDictStore.added.size);
    })
    .catch(() => log.debug('user dict load skipped'));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const change = changes[STORAGE_KEYS.userDict];
    if (change === undefined) return;
    const ud = change.newValue as { added?: unknown; ignored?: unknown } | undefined;
    userDictStore.setAll({
      added: Array.isArray(ud?.added) ? (ud.added as string[]) : [],
      ignored: Array.isArray(ud?.ignored) ? (ud.ignored as string[]) : [],
    });
    log.debug('user dict updated');
  });
  // Settings: load at startup + live push (task 5.2). Two sources because the
  // SW broadcast can race the storage write — storage is the tiebreaker.
  void loadSettings()
    .then((s) => {
      applySettings(s);
      log.debug('settings loaded at init');
    })
    .catch(() => log.debug('settings load skipped'));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const change = changes[STORAGE_KEYS.settings];
    if (change === undefined) return;
    applySettings(loadSettingsSafe(change.newValue));
  });
  chrome.runtime.onMessage.addListener((raw) => {
    if (isMsg(raw) && raw.type === 'SETTINGS_UPDATED') {
      const s = (raw as { payload?: { settings?: unknown } }).payload?.settings;
      applySettings(loadSettingsSafe(s));
    }
    return false;
  });
  log.debug('content script ready');
  // First-run micro-card (task 5.9, UX §10): shows on the first field focus
  // within 10 minutes of install. Dismissed → firstRunDone = true.
  void loadSettings()
    .then((s) => {
      if (s.firstRunDone === false && overlayHost !== null && overlayHost.host.isConnected) {
        // firstRunDone: false means the install was recent; the popup wizard
        // and the 10-min window are enforced by the SW badge + popup wizard.
        showMicroCard(overlayHost);
      }
    })
    .catch(() => {});
}

/** One-time micro-card (UX §10): hotkey hint + dismiss. Not shown again. */
function showMicroCard(overlayHostInstance: NonNullable<typeof overlayHost>): void {
  const card = document.createElement('div');
  card.className = 'tfx-micro-card';
  const hint = document.createElement('span');
  hint.textContent = chrome.i18n.getMessage('microCardHint');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tfx-micro-dismiss';
  btn.textContent = chrome.i18n.getMessage('microCardDismiss');
  btn.addEventListener('click', () => {
    card.remove();
    void patchSettings({ firstRunDone: true });
  });
  card.append(hint, btn);
  overlayHostInstance.cardLayer.append(card);
  // Auto-remove after 15 s if not dismissed
  setTimeout(() => card.remove(), 15_000);
}

/** Normalize an arbitrary settings-shaped value through migrateSettings. */
function loadSettingsSafe(raw: unknown): Settings {
  return migrateSettings(raw);
}

try {
  init();
} catch (err) {
  disabled = true;
  // error NAME only (Rule 3-safe); never the message/stack which may embed page state
  log.error('disabled on this page: ' + (err instanceof Error ? err.name : 'unknown'));
}
