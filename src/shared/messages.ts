/**
 * Typed control-plane message envelope (2_ARCHITECTURE.md §4.2).
 *
 * Contract: the HOT PATH never crosses this module — no payload here may
 * contain field text, keystrokes, ranges, or suggestion strings (Rule 3).
 * TAB_BADGE_UPDATE carries counts only.
 */
import type { SiteState } from './types.ts';

export type MsgType =
  | 'GET_SETTINGS'
  | 'SETTINGS_UPDATED'
  | 'SITE_STATE_QUERY'
  | 'SET_SITE_ENABLED'
  | 'COMMAND_CONVERT_SELECTION'
  | 'TAB_BADGE_UPDATE'
  | 'CONTENT_HEARTBEAT';

export interface Msg<TPayload = unknown> {
  type: MsgType;
  payload?: TPayload;
  requestId?: string;
}

/** SET_SITE_ENABLED — host is a hostname, `enabled` is the per-site toggle value. */
export interface SiteTogglePayload {
  host: string;
  enabled: boolean;
}

/** TAB_BADGE_UPDATE — counts only (Rule 3). */
export interface BadgeUpdatePayload {
  tabId: number;
  count: number;
}

/** SITE_STATE_QUERY response. */
export type SiteStateResponse = SiteState;

export function msg<TPayload>(
  type: MsgType,
  payload?: TPayload,
  requestId?: string,
): Msg<TPayload> {
  return requestId === undefined
    ? payload === undefined
      ? { type }
      : { type, payload }
    : { type, payload, requestId };
}

/** Runtime type guard for untrusted inbound messages (pages/SW boundaries). */
export function isMsg(x: unknown): x is Msg {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  const types: readonly string[] = [
    'GET_SETTINGS',
    'SETTINGS_UPDATED',
    'SITE_STATE_QUERY',
    'SET_SITE_ENABLED',
    'COMMAND_CONVERT_SELECTION',
    'TAB_BADGE_UPDATE',
    'CONTENT_HEARTBEAT',
  ];
  return typeof m['type'] === 'string' && types.includes(m['type']);
}
