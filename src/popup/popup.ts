/**
 * Popup skeleton — task 1.8 (full UI in task 5.1).
 * Reads settings via GET_SETTINGS + SITE_STATE_QUERY (ARCH §4.2); master
 * toggle persists via shared/settings (ARCH §7) with a best-effort
 * SETTINGS_UPDATED broadcast; per-site toggle goes through SET_SITE_ENABLED
 * so the SW persists + broadcasts it. Counters/UI only — no text, Rule 3.
 */
import { isMsg, msg, type SiteStateResponse } from '../shared/messages.ts';
import { log } from '../shared/log.ts';
import { migrateSettings, patchSettings, type Settings } from '../shared/settings.ts';

function t(name: string): string {
  const s = chrome.i18n.getMessage(name);
  return s.length > 0 ? s : name;
}

function fillI18n(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset['i18n'];
    if (key !== undefined && key.length > 0) el.textContent = t(key);
  }
}

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`popup: missing element #${id}`);
  return el as T;
}

function renderStatus(host: string | null, settings: Settings, siteEnabled: boolean): void {
  const badge = $('#site-badge');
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
    (resp !== null && typeof resp === 'object' && 'settings' in resp)
      ? (resp as { settings: unknown }).settings
      : undefined
  );

  const master = $<HTMLInputElement>('master-toggle');
  master.checked = settings.enabled;

  let site: SiteStateResponse | null = null;
  const siteResp: unknown = await chrome.runtime.sendMessage(msg('SITE_STATE_QUERY'));
  if (siteResp !== null && typeof siteResp === 'object' && 'host' in siteResp) {
    site = siteResp as SiteStateResponse;
  }

  const hostLabel = $('#site-host');
  const siteToggle = $<HTMLInputElement>('site-toggle');
  const host = site?.host ?? null;
  hostLabel.textContent = host ?? t('popupSiteUnavailable');
  siteToggle.disabled = host === null;
  siteToggle.checked = host !== null && settings.siteOverrides[host] !== false;
  renderStatus(host, settings, host !== null && settings.siteOverrides[host] !== false);
}

async function onMasterChange(): Promise<void> {
  const master = $<HTMLInputElement>('master-toggle');
  try {
    const next = await patchSettings({ enabled: master.checked });
    // Best-effort broadcast so frames apply live (5.2 hardens this flow).
    await chrome.runtime.sendMessage(msg('SETTINGS_UPDATED', { settings: next })).catch(() => {});
    await refresh();
  } catch {
    log.error('master toggle failed');
    await refresh();
  }
}

async function onSiteChange(): Promise<void> {
  const host = $('#site-host').textContent ?? '';
  const checked = $<HTMLInputElement>('site-toggle').checked;
  if (host.length === 0) return;
  try {
    const resp: unknown = await chrome.runtime.sendMessage(
      msg('SET_SITE_ENABLED', { host, enabled: checked })
    );
    if (isMsg(resp) || (resp !== null && typeof resp === 'object' && 'ok' in resp)) {
      // SW persisted + broadcast; just re-render from source of truth.
    }
    await refresh();
  } catch {
    log.error('site toggle failed');
    await refresh();
  }
}

function init(): void {
  fillI18n();
  $('#version').textContent = `v${chrome.runtime.getManifest().version}`;
  $('#open-options').addEventListener('click', () => {
    void chrome.runtime.openOptionsPage();
  });
  $('#master-toggle').addEventListener('change', () => void onMasterChange());
  $('#site-toggle').addEventListener('change', () => void onSiteChange());
  void refresh();
}

try {
  init();
} catch {
  log.error('popup init failed');
}
