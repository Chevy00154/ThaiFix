/**
 * ThaiFix service worker — CONTROL PLANE ONLY (2_ARCHITECTURE.md §3, §4.2).
 *
 * ── CONTRACT ──────────────────────────────────────────────────────────────
 * No user text ever reaches this file (PRD G1–G3). It handles:
 *   • install/update → persist default settings (first run)
 *   • GET_SETTINGS / SITE_STATE_QUERY responses from the settings cache
 *   • SET_SITE_ENABLED → persist per-site override → broadcast SETTINGS_UPDATED
 *   • commands.onCommand('convert-selection') → relay to the active tab
 *   • TAB_BADGE_UPDATE → badge counts (numbers only, Rule 3)
 * The hot path (typing → analysis → suggestion) lives entirely in the
 * content script; this worker is structurally incapable of seeing it.
 * ──────────────────────────────────────────────────────────────────────────
 */
import { isMsg, msg, type Msg, type SiteTogglePayload } from '../shared/messages.ts';
import { log, setLogDebugEnabled } from '../shared/log.ts';
import { loadSettings, patchSettings, saveSettings, type Settings } from '../shared/settings.ts';

/** Ephemeral settings cache; rebuilt from storage on every SW wake. */
let cached: Settings | null = null;

async function getSettings(): Promise<Settings> {
  cached ??= await loadSettings();
  return cached;
}

/** Broadcast updated settings to all extension contexts (content scripts apply live). */
async function broadcastSettingsUpdated(settings: Settings): Promise<void> {
  try {
    await chrome.runtime.sendMessage(msg('SETTINGS_UPDATED', { settings }));
  } catch {
    // No receivers right now (no frames listening) — expected on startup/idle.
    log.debug('settings broadcast had no receivers');
  }
}

function extractHost(url: string | undefined): string | null {
  if (url === undefined) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

async function activeTabHost(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return extractHost(tab?.url);
}

async function respondToSiteStateQuery(): Promise<{
  host: string | null;
  globallyEnabled: boolean;
  siteEnabled: boolean;
  effectiveEnabled: boolean;
}> {
  const settings = await getSettings();
  const host = await activeTabHost();
  const siteEnabled = host !== null ? settings.siteOverrides[host] !== false : true;
  const effectiveEnabled = settings.enabled && siteEnabled;
  return { host, globallyEnabled: settings.enabled, siteEnabled, effectiveEnabled };
}

/** Route a validated message to its handler; returns the sendResponse payload. */
async function route(m: Msg): Promise<unknown> {
  switch (m.type) {
    case 'GET_SETTINGS': {
      return { settings: await getSettings() };
    }
    case 'SITE_STATE_QUERY': {
      return respondToSiteStateQuery();
    }
    case 'SET_SITE_ENABLED': {
      const p = m.payload as Partial<SiteTogglePayload> | undefined;
      if (typeof p?.host !== 'string' || p.host.length === 0 || typeof p.enabled !== 'boolean') {
        log.warn('SET_SITE_ENABLED rejected: malformed payload');
        return { ok: false };
      }
      const next = await patchSettings({
        siteOverrides: { ...(await getSettings()).siteOverrides, [p.host]: p.enabled },
      });
      cached = next;
      await broadcastSettingsUpdated(next);
      return { ok: true };
    }
    case 'TAB_BADGE_UPDATE': {
      // Counts only (Rule 3). Payload shape enforced here, too.
      const p = m.payload as { tabId?: unknown; count?: unknown } | undefined;
      if (typeof p?.tabId !== 'number' || typeof p?.count !== 'number') return undefined;
      const text = p.count > 0 ? String(p.count) : '';
      await chrome.action.setBadgeText({ text, tabId: p.tabId });
      return undefined;
    }
    case 'CONTENT_HEARTBEAT':
      return undefined;
    default:
      // SETTINGS_UPDATED / COMMAND_CONVERT_SELECTION are outbound-only from the SW.
      return undefined;
  }
}

chrome.runtime.onMessage.addListener((raw, _sender, sendResponse) => {
  if (!isMsg(raw)) return false; // ignore anything that isn't our envelope
  void route(raw)
    .then((resp) => sendResponse(resp))
    .catch(() => {
      log.error('message handler failed');
      sendResponse(undefined);
    });
  return true; // keep the channel open for the async response
});

chrome.runtime.onInstalled.addListener((details) => {
  void (async () => {
    try {
      const settings = await loadSettings(); // missing key → DEFAULT_SETTINGS
      await saveSettings(settings); // persist defaults on first run / repair after update
      cached = settings;
      setLogDebugEnabled(settings.diagnose);
      await chrome.action.setBadgeBackgroundColor({ color: '#2563EB' }); // --tfx-c-layout
      // First-run onboarding badge (UX §10): "1" until firstRunDone flips true
      if (settings.firstRunDone === false) {
        await chrome.action.setBadgeText({ text: '1' });
      }
      log.debug('onInstalled done', details.reason === 'install');
    } catch {
      log.error('onInstalled failed');
    }
  })();
});

// The install badge above is GLOBAL (no tabId) — per-tab TAB_BADGE_UPDATE
// texts cannot clear it. When onboarding completes (firstRunDone → true),
// clear it here. Found by the 6.14 fresh-profile onboarding check (O4):
// the badge stayed "1" forever after dismissal.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const next = changes['tfx:settings']?.newValue as { firstRunDone?: unknown } | undefined;
  if (next !== undefined && next.firstRunDone === true) {
    void chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'convert-selection') return;
  void (async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tab?.id === undefined) return;
      await chrome.tabs.sendMessage(tab.id, msg('COMMAND_CONVERT_SELECTION'));
    } catch {
      // No content script on this tab (e.g. chrome:// page) — expected, silent.
      log.debug('convert relay: no receiver');
    }
  })();
});
