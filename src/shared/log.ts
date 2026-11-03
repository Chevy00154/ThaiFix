/**
 * `tfx:` console sink — debug-gated, privacy-shaped (5_AI_RULES.md Rule 3,
 * 2_ARCHITECTURE.md §5).
 *
 * The API accepts only `string` messages plus `number | boolean` data:
 * field text, keystrokes, ranges, and suggestion strings are not assignable
 * here, so logging user content is a compile error rather than a review
 * catch. Counts and code paths are exactly what we want (`tfx: spell pass
 * tokens=42`).
 */

const PREFIX = 'tfx:';
let debugEnabled = false;

/** Enabled by the popup "Diagnose mode" (settings.diagnose). Off by default. */
export function setLogDebugEnabled(v: boolean): void {
  debugEnabled = v;
}

type LogLevel = 'debug' | 'warn' | 'error';

function out(level: LogLevel, msg: string, data?: number | boolean): void {
  if (level === 'debug' && !debugEnabled) return;
  const line = data === undefined ? `${PREFIX}${msg}` : `${PREFIX}${msg} ${String(data)}`;
  if (level === 'debug') console.log(line);
  else if (level === 'warn') console.warn(line);
  else console.error(line);
}

export const log = {
  debug: (msg: string, data?: number | boolean): void => out('debug', msg, data),
  warn: (msg: string, data?: number | boolean): void => out('warn', msg, data),
  error: (msg: string, data?: number | boolean): void => out('error', msg, data),
};
