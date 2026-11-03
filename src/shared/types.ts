/**
 * Shared engine/UI contracts (pure data — no DOM, no chrome.*).
 * Ownership: .docs/6_TASKS.md task 1.5; specs referenced per type below.
 */

/** Editable field classes we monitor (3_UX_FLOW.md §3.1). */
export type FieldKind = 'input' | 'textarea' | 'contenteditable';

/** Issue classes drive highlight color + card label (3_UX_FLOW.md §4.3). */
export type IssueType = 'layout' | 'spell' | 'advisory';

/** Advisory sub-detectors (4_DATA_MAPPING.md §5.5) — P1, architecture lands first. */
export type AdvisoryKind = 'digit-mix' | 'mai-yamok-spacing' | 'double-tone';

/** A candidate replacement. `note` is a static UI label, never derived from user text. */
export interface Suggestion {
  text: string;
  note?: string;
}

/**
 * One fixable problem in a field. `original` is transient in-memory state
 * only (PRD G3) — it must never reach storage, logs, or messages.
 */
export interface Issue {
  id: string;
  type: IssueType;
  /** Half-open [start, end) code-unit range into the field's extracted text. */
  range: { start: number; end: number };
  original: string;
  primary: Suggestion;
  alternates: Suggestion[];
  /** 0..1; UI bands: >=0.85 แน่ใจ, >=0.6 น่าจะ, else เดา (4_DATA_MAPPING.md §5.4). */
  confidence: number;
  /** Set iff type === 'advisory'. */
  advisory?: AdvisoryKind;
}

/** Per-site activation state (3_UX_FLOW.md §3.2, ARCH §4.2 SITE_STATE_QUERY). */
export interface SiteState {
  host: string;
  /** settings.enabled (global master switch). */
  globallyEnabled: boolean;
  /** settings.siteOverrides[host] !== false. */
  siteEnabled: boolean;
  /** globallyEnabled && siteEnabled — what the content script actually does. */
  effectiveEnabled: boolean;
}
