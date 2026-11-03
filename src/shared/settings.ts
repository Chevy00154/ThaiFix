/**
 * Settings model for `chrome.storage.local["tfx:settings"]`
 * (2_ARCHITECTURE.md §7 — the schema there is authoritative; no key may ever
 * hold user free text, PRD G2).
 *
 * All reads/writes go through this module (`load/save/patch`) so every value
 * passes `migrateSettings()` normalization before use. Writes are full-object
 * (migrate → save) to keep concurrent partial updates coherent.
 */
import { log } from './log.ts';

export const STORAGE_KEYS = {
  settings: 'tfx:settings',
  userDict: 'tfx:user_dict',
  stats: 'tfx:stats',
} as const;

export const SETTINGS_SCHEMA_VERSION = 1;

export type LayoutId = 'kedmanee' | 'pattachote';
export type ThemeId = 'auto' | 'light' | 'dark';

export interface FeatureFlags {
  layoutConvert: boolean;
  spell: boolean;
  advisory: boolean;
}

export interface HotkeySettings {
  convertSelection: string;
}

export interface Settings {
  schemaVersion: number;
  enabled: boolean;
  /** host -> enabled flag; absence means "use global default (enabled)". */
  siteOverrides: Record<string, boolean>;
  features: FeatureFlags;
  layout: LayoutId;
  theme: ThemeId;
  hotkey: HotkeySettings;
  firstRunDone: boolean;
  diagnose: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  enabled: true,
  siteOverrides: Object.freeze({}) as Record<string, boolean>,
  features: Object.freeze({ layoutConvert: true, spell: true, advisory: false }),
  layout: 'kedmanee',
  theme: 'auto',
  hotkey: Object.freeze({ convertSelection: 'Alt+Shift+K' }),
  firstRunDone: false,
  diagnose: false,
});

/**
 * Normalize arbitrary stored data into a valid Settings object.
 * Unknown/garbage fields fall back to defaults; a *newer* schemaVersion is
 * warned about and normalized down (forward-compat = defaults, never crash).
 * Future migrations belong in the commented switch below.
 */
export function migrateSettings(raw: unknown): Settings {
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    siteOverrides: { ...DEFAULT_SETTINGS.siteOverrides },
    features: { ...DEFAULT_SETTINGS.features },
    hotkey: { ...DEFAULT_SETTINGS.hotkey },
  };
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;

  if (typeof r['enabled'] === 'boolean') s.enabled = r['enabled'];

  if (typeof r['siteOverrides'] === 'object' && r['siteOverrides'] !== null) {
    for (const [host, flag] of Object.entries(r['siteOverrides'])) {
      if (typeof flag === 'boolean' && host.length > 0) s.siteOverrides[host] = flag;
    }
  }

  if (typeof r['features'] === 'object' && r['features'] !== null) {
    const f = r['features'] as Record<string, unknown>;
    if (typeof f['layoutConvert'] === 'boolean') s.features.layoutConvert = f['layoutConvert'];
    if (typeof f['spell'] === 'boolean') s.features.spell = f['spell'];
    if (typeof f['advisory'] === 'boolean') s.features.advisory = f['advisory'];
  }

  if (r['layout'] === 'kedmanee' || r['layout'] === 'pattachote') s.layout = r['layout'];
  if (r['theme'] === 'auto' || r['theme'] === 'light' || r['theme'] === 'dark')
    s.theme = r['theme'];

  if (typeof r['hotkey'] === 'object' && r['hotkey'] !== null) {
    const h = r['hotkey'] as Record<string, unknown>;
    if (typeof h['convertSelection'] === 'string' && h['convertSelection'].length > 0) {
      s.hotkey.convertSelection = h['convertSelection'];
    }
  }

  if (typeof r['firstRunDone'] === 'boolean') s.firstRunDone = r['firstRunDone'];
  if (typeof r['diagnose'] === 'boolean') s.diagnose = r['diagnose'];

  const ver =
    typeof r['schemaVersion'] === 'number' && Number.isInteger(r['schemaVersion'])
      ? r['schemaVersion']
      : 0;
  if (ver > SETTINGS_SCHEMA_VERSION) {
    log.warn('settings stored by a newer schema version; normalizing down', ver);
  }

  // Future migrations go here, oldest first:
  // switch (ver) { case 0: ... } // v1 baseline has no predecessors.

  s.schemaVersion = SETTINGS_SCHEMA_VERSION;
  return s;
}

/**
 * Effective activation for a host: global master switch AND no explicit
 * per-site `false` override (3_UX_FLOW.md §2 "SKIPPED" path).
 */
export function isSiteEnabled(s: Settings, host: string): boolean {
  if (!s.enabled) return false;
  return s.siteOverrides[host] !== false;
}

/** Read + normalize. Missing key → DEFAULT_SETTINGS (first run). */
export async function loadSettings(): Promise<Settings> {
  const bag = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return migrateSettings(bag[STORAGE_KEYS.settings]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: settings });
}

/** Merge-patch, re-normalize, persist, and return the new Settings. */
export async function patchSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = migrateSettings({ ...current, ...patch });
  await saveSettings(next);
  return next;
}
