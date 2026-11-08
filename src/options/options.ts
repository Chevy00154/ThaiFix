/**
 * Options page — tasks 5.4–5.7 (.docs/6_TASKS.md), PRD F5.
 *
 * Sections:
 *   5.4  User dictionary manager: list/add/remove `tfx:user_dict`, JSON
 *        import/export via file picker (explicit user action only, DATA §3.4).
 *   5.5  General: layout choice, theme, feature toggles — live via patchSettings.
 *   5.6  Privacy tab: PRD §7.3 copy verbatim (TH+EN), permission justification.
 *   5.7  Diagnostics export: local `tfx:stats` + perf marks → user-initiated
 *        JSON download (no auto telemetry, PRD §9); clear-data button.
 *
 * Every write goes through shared/settings or direct storage for user_dict
 * (which has its own namespace, DATA §3.4). No text values are stored (G2).
 */
import { log } from '../shared/log.ts';
import { STORAGE_KEYS, loadSettings, patchSettings, type Settings } from '../shared/settings.ts';

function t(name: string): string {
  const s = chrome.i18n.getMessage(name);
  return s.length > 0 ? s : name;
}

function fillI18n(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset['i18n'];
    if (key !== undefined && key.length > 0) el.textContent = t(key);
  }
  for (const opt of document.querySelectorAll<HTMLOptionElement>('option[data-i18n]')) {
    const key = opt.dataset['i18n'];
    if (key !== undefined && key.length > 0) opt.textContent = t(key);
  }
}

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`options: missing element #${id}`);
  return el as T;
}

// ── User dictionary (5.4, DATA §3.4) ──────────────────────────────────────

interface UserDict {
  added: string[];
  ignored: string[];
}

async function loadUserDict(): Promise<UserDict> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.userDict);
  const ud = bag[STORAGE_KEYS.userDict] as { added?: unknown; ignored?: unknown } | undefined;
  return {
    added: Array.isArray(ud?.added) ? (ud.added as string[]) : [],
    ignored: Array.isArray(ud?.ignored) ? (ud.ignored as string[]) : [],
  };
}

async function saveUserDict(ud: UserDict): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.userDict]: ud });
}

function renderDictList(ud: UserDict): void {
  const addedUl = $<HTMLUListElement>('dict-added');
  addedUl.textContent = '';
  for (const w of ud.added) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = w;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dict-rm';
    rm.textContent = '✕';
    rm.setAttribute('aria-label', t('dictRemove') + ' ' + w);
    rm.addEventListener('click', () => void removeWord(w));
    li.append(span, rm);
    addedUl.append(li);
  }
  if (ud.added.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = t('dictEmpty');
    addedUl.append(empty);
  }

  const ignoredUl = $<HTMLUListElement>('dict-ignored');
  ignoredUl.textContent = '';
  for (const w of ud.ignored) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = w;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dict-rm';
    rm.textContent = '✕';
    rm.setAttribute('aria-label', t('dictRemove') + ' ' + w);
    rm.addEventListener('click', () => void removeIgnored(w));
    li.append(span, rm);
    ignoredUl.append(li);
  }
  if (ud.ignored.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = t('dictEmpty');
    ignoredUl.append(empty);
  }
}

async function removeWord(word: string): Promise<void> {
  const ud = await loadUserDict();
  ud.added = ud.added.filter((w) => w !== word);
  await saveUserDict(ud);
  renderDictList(ud);
}

async function removeIgnored(word: string): Promise<void> {
  const ud = await loadUserDict();
  ud.ignored = ud.ignored.filter((w) => w !== word);
  await saveUserDict(ud);
  renderDictList(ud);
}

async function addWord(): Promise<void> {
  const input = $<HTMLInputElement>('dict-add-input');
  const word = input.value.trim();
  if (word.length === 0) return;
  const ud = await loadUserDict();
  if (!ud.added.includes(word)) ud.added.push(word);
  await saveUserDict(ud);
  input.value = '';
  renderDictList(ud);
}

async function exportDict(): Promise<void> {
  const ud = await loadUserDict();
  const blob = new Blob([JSON.stringify(ud, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'thaifix-user-dict.json';
  a.click();
  URL.revokeObjectURL(url);
}

async function importDict(file: File): Promise<void> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as { added?: unknown; ignored?: unknown };
    const ud: UserDict = {
      added: Array.isArray(parsed.added)
        ? parsed.added.filter((w): w is string => typeof w === 'string')
        : [],
      ignored: Array.isArray(parsed.ignored)
        ? parsed.ignored.filter((w): w is string => typeof w === 'string')
        : [],
    };
    await saveUserDict(ud);
    renderDictList(ud);
  } catch {
    log.error('dict import failed');
  }
}

// ── General settings (5.5) ────────────────────────────────────────────────

async function loadAndRenderSettings(): Promise<void> {
  const s = await loadSettings();
  renderSettings(s);
}

function renderSettings(s: Settings): void {
  $<HTMLSelectElement>('opt-layout').value = s.layout;
  $<HTMLSelectElement>('opt-theme').value = s.theme;
  $<HTMLInputElement>('opt-f-layout').checked = s.features.layoutConvert;
  $<HTMLInputElement>('opt-f-spell').checked = s.features.spell;
  $<HTMLInputElement>('opt-f-advisory').checked = s.features.advisory;
}

async function onSettingChange(): Promise<void> {
  await patchSettings({
    layout: $<HTMLSelectElement>('opt-layout').value as Settings['layout'],
    theme: $<HTMLSelectElement>('opt-theme').value as Settings['theme'],
    features: {
      layoutConvert: $<HTMLInputElement>('opt-f-layout').checked,
      spell: $<HTMLInputElement>('opt-f-spell').checked,
      advisory: $<HTMLInputElement>('opt-f-advisory').checked,
    },
  });
}

// ── Diagnostics (5.7, PRD §9 — no auto telemetry) ─────────────────────────

async function renderStats(): Promise<void> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.stats);
  const stats =
    (bag[STORAGE_KEYS.stats] as
      { fixesAccepted?: number; byType?: Record<string, number> } | undefined) ?? {};
  $<HTMLElement>('diag-fixes').textContent = String(stats.fixesAccepted ?? 0);
  const byType = stats.byType ?? {};
  $<HTMLElement>('diag-by-type').textContent =
    Object.entries(byType)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ') || '—';
}

async function exportDiagnostics(): Promise<void> {
  const bag = await chrome.storage.local.get([STORAGE_KEYS.stats, STORAGE_KEYS.userDict]);
  const settings = await loadSettings();
  const diag = {
    exported: new Date().toISOString(),
    version: chrome.runtime.getManifest().version,
    settings,
    stats: bag[STORAGE_KEYS.stats] ?? {},
  };
  const blob = new Blob([JSON.stringify(diag, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `thaifix-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function clearData(): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.stats]: { fixesAccepted: 0, byType: { layout: 0, spell: 0 } },
  });
  await renderStats();
}

// ── init ──────────────────────────────────────────────────────────────────

function init(): void {
  fillI18n();
  $('#version').textContent = `v${chrome.runtime.getManifest().version}`;

  // 5.4
  void loadUserDict().then(renderDictList);
  $<HTMLButtonElement>('dict-add-btn').addEventListener('click', () => void addWord());
  $<HTMLInputElement>('dict-add-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void addWord();
  });
  $<HTMLButtonElement>('dict-export').addEventListener('click', () => void exportDict());
  $<HTMLInputElement>('dict-import-file').addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file !== undefined) void importDict(file);
  });

  // 5.5
  void loadAndRenderSettings();
  $<HTMLSelectElement>('opt-layout').addEventListener('change', () => void onSettingChange());
  $<HTMLSelectElement>('opt-theme').addEventListener('change', () => void onSettingChange());
  for (const id of ['opt-f-layout', 'opt-f-spell', 'opt-f-advisory']) {
    $(`#${id}`).addEventListener('change', () => void onSettingChange());
  }

  // 5.7
  void renderStats();
  $<HTMLButtonElement>('diag-export').addEventListener('click', () => void exportDiagnostics());
  $<HTMLButtonElement>('diag-clear').addEventListener('click', () => void clearData());

  // live sync (5.2 settings push)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.settings] !== undefined) {
      void loadAndRenderSettings();
    }
    if (changes[STORAGE_KEYS.userDict] !== undefined) {
      void loadUserDict().then(renderDictList);
    }
  });
}

try {
  init();
} catch {
  log.error('options init failed');
}
