/**
 * Popup — task 5.1 (.docs/6_TASKS.md), PRD F5.
 * Reads settings via GET_SETTINGS + SITE_STATE_QUERY (ARCH §4.2); every
 * control persists via shared/settings (ARCH §7) with a best-effort
 * SETTINGS_UPDATED broadcast (content hot-apply lands in task 5.2).
 * Counters/UI only — no text, Rule 3.
 */
import { msg, type SiteStateResponse } from '../shared/messages.ts';
import { log } from '../shared/log.ts';
import { convertLayout } from '../engine/layout/converter.ts';
import { createEngineValidation } from '../engine/layout/validation.ts';
import { createSegmenter } from '../engine/dict/segmenter.ts';

import {
  migrateSettings,
  patchSettings,
  type LayoutId,
  type Settings,
  type ThemeId,
} from '../shared/settings.ts';

function t(name: string): string {
  const s = chrome.i18n.getMessage(name);
  return s.length > 0 ? s : name;
}

function fillI18n(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset['i18n'];
    if (key !== undefined && key.length > 0) el.textContent = t(key);
  }
  // select options carry their own data-i18n
  for (const opt of document.querySelectorAll<HTMLOptionElement>('option[data-i18n]')) {
    const key = opt.dataset['i18n'];
    if (key !== undefined && key.length > 0) opt.textContent = t(key);
  }
}

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`popup: missing element #${id}`);
  return el as T;
}

function renderStatus(host: string | null, settings: Settings, siteEnabled: boolean): void {
  const badge = $('site-badge');
  const status = !settings.enabled
    ? t('popupStatusOffGlobal')
    : host === null
      ? t('popupSiteUnavailable')
      : siteEnabled
        ? t('popupStatusActive')
        : t('popupStatusOffSite');
  badge.textContent = status;
  badge.classList.toggle('ok', settings.enabled && host !== null && siteEnabled);
  badge.classList.toggle('bad', !settings.enabled || (host !== null && !siteEnabled));
}

async function refresh(): Promise<void> {
  const resp: unknown = await chrome.runtime.sendMessage(msg('GET_SETTINGS'));
  const settings = migrateSettings(
    resp !== null && typeof resp === 'object' && 'settings' in resp
      ? (resp as { settings: unknown }).settings
      : undefined,
  );

  $<HTMLInputElement>('master-toggle').checked = settings.enabled;
  $<HTMLInputElement>('feature-layout').checked = settings.features.layoutConvert;
  $<HTMLInputElement>('feature-spell').checked = settings.features.spell;
  $<HTMLInputElement>('feature-advisory').checked = settings.features.advisory;
  $<HTMLSelectElement>('layout-select').value = settings.layout;
  $<HTMLSelectElement>('theme-select').value = settings.theme;

  let site: SiteStateResponse | null = null;
  const siteResp: unknown = await chrome.runtime.sendMessage(msg('SITE_STATE_QUERY'));
  if (siteResp !== null && typeof siteResp === 'object' && 'host' in siteResp) {
    site = siteResp as SiteStateResponse;
  }

  const hostLabel = $('site-host');
  const siteToggle = $<HTMLInputElement>('site-toggle');
  const host = site?.host ?? null;
  hostLabel.textContent = host ?? t('popupSiteUnavailable');
  siteToggle.disabled = host === null;
  siteToggle.checked = host !== null && settings.siteOverrides[host] !== false;
  renderStatus(host, settings, host !== null && settings.siteOverrides[host] !== false);
}

/** Persist + best-effort broadcast (content hot-apply hardens in 5.2). */
async function persist(patch: Partial<Settings>): Promise<void> {
  try {
    const next = await patchSettings(patch);
    await chrome.runtime.sendMessage(msg('SETTINGS_UPDATED', { settings: next })).catch(() => {});
    await refresh();
  } catch {
    log.error('settings write failed');
    await refresh();
  }
}

async function onMasterChange(): Promise<void> {
  try {
    await persist({ enabled: $<HTMLInputElement>('master-toggle').checked });
  } catch {
    log.error('master toggle failed');
  }
}

async function onSiteChange(): Promise<void> {
  const host = $('site-host').textContent ?? '';
  const checked = $<HTMLInputElement>('site-toggle').checked;
  if (host.length === 0) return;
  try {
    const resp: unknown = await chrome.runtime.sendMessage(
      msg('SET_SITE_ENABLED', { host, enabled: checked }),
    );
    void resp;
    await refresh();
  } catch {
    log.error('site toggle failed');
    await refresh();
  }
}

async function onFeatureChange(): Promise<void> {
  try {
    await persist({
      features: {
        layoutConvert: $<HTMLInputElement>('feature-layout').checked,
        spell: $<HTMLInputElement>('feature-spell').checked,
        advisory: $<HTMLInputElement>('feature-advisory').checked,
      },
    });
  } catch {
    log.error('feature toggle failed');
  }
}

function init(): void {
  fillI18n();
  $('version').textContent = `v${chrome.runtime.getManifest().version}`;
  $('open-options').addEventListener('click', () => {
    void chrome.runtime.openOptionsPage();
  });
  $('master-toggle').addEventListener('change', () => void onMasterChange());
  $('site-toggle').addEventListener('change', () => void onSiteChange());
  for (const id of ['feature-layout', 'feature-spell', 'feature-advisory']) {
    $(id).addEventListener('change', () => void onFeatureChange());
  }
  $<HTMLSelectElement>('layout-select').addEventListener('change', (e) => {
    void persist({ layout: (e.target as HTMLSelectElement).value as LayoutId }).catch(() =>
      log.error('layout select failed'),
    );
  });
  $<HTMLSelectElement>('theme-select').addEventListener('change', (e) => {
    void persist({ theme: (e.target as HTMLSelectElement).value as ThemeId }).catch(() =>
      log.error('theme select failed'),
    );
  });
  void refresh().then(() => void maybeShowWizard());
}

// ── First-run wizard (task 5.9, UX §10) ────────────────────────────────────

let wizardStep = 0;
const WIZARD_STEPS = 3;

async function maybeShowWizard(): Promise<void> {
  const resp: unknown = await chrome.runtime.sendMessage(msg('GET_SETTINGS'));
  const settings = migrateSettings(
    resp !== null && typeof resp === 'object' && 'settings' in resp
      ? (resp as { settings: unknown }).settings
      : undefined,
  );
  if (settings.firstRunDone) return;
  wizardStep = 1;
  $<HTMLElement>('wizard').hidden = false;
  $<HTMLElement>('wizard')
    .querySelectorAll<HTMLElement>('.wizard-step')
    .forEach((el) => {
      el.hidden = el.dataset['step'] !== '1';
    });
  // regular controls hidden while the wizard is open
  for (const section of document.querySelectorAll<HTMLElement>(
    'main > .row, main > .site, main > .features, main > .selects',
  )) {
    section.hidden = true;
  }
  const nextBtn = $<HTMLButtonElement>('wizard-next');
  nextBtn.textContent = t('wizardNext');
  nextBtn.hidden = false;
  $<HTMLButtonElement>('wizard-back').hidden = true;
  $<HTMLButtonElement>('wizard-skip').hidden = false;
  // demo textarea: real quick-path runs inside the popup
  const demo = $<HTMLTextAreaElement>('wizard-demo');
  demo.value = 'cdh;';
  demo.addEventListener('input', () => {
    // feed through the converter for the demo
    try {
      const result = convertLayout(demo.value, 'qwerty', 'kedmanee', {
        validation: createEngineValidation({
          segmenter: createSegmenter({ dict: new Map([['\u0E41\u0E01\u0E49\u0E27', 999]]) }),
          enDict: new Set(['ok']),
        }),
      });
      if (result !== null && result.runs.length > 0) {
        demo.value = result.runs[0]!.converted;
      }
    } catch {
      // demo only — silent
    }
  });
  nextBtn.addEventListener('click', () => {
    if (wizardStep < WIZARD_STEPS) {
      wizardStep += 1;
      showWizardStep(wizardStep);
    } else {
      void finishWizard();
    }
  });
  $<HTMLButtonElement>('wizard-back').addEventListener('click', () => {
    if (wizardStep > 1) {
      wizardStep -= 1;
      showWizardStep(wizardStep);
    }
  });
  $<HTMLButtonElement>('wizard-skip').addEventListener('click', () => void finishWizard());
}

function showWizardStep(step: number): void {
  $<HTMLElement>('wizard')
    .querySelectorAll<HTMLElement>('.wizard-step')
    .forEach((el) => {
      el.hidden = el.dataset['step'] !== String(step);
    });
  $<HTMLButtonElement>('wizard-back').hidden = step <= 1;
  const nextBtn = $<HTMLButtonElement>('wizard-next');
  nextBtn.textContent = step < WIZARD_STEPS ? t('wizardNext') : t('wizardDone');
}

async function finishWizard(): Promise<void> {
  await patchSettings({ firstRunDone: true });
  $<HTMLElement>('wizard').hidden = true;
  for (const section of document.querySelectorAll<HTMLElement>(
    'main > .row, main > .site, main > .features, main > .selects',
  )) {
    section.hidden = false;
  }
  await refresh();
  // clear the SW badge
  await chrome.runtime.sendMessage(msg('CONTENT_HEARTBEAT')).catch(() => {});
  void chrome.action.setBadgeText({ text: '' }).catch(() => {});
}

try {
  init();
} catch (e) {
  log.error(
    'popup init failed: ' +
      (e instanceof Error ? e.name + ': ' + e.message.slice(0, 60) : String(e).slice(0, 60)),
  );
}
