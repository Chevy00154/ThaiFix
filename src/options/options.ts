/**
 * Options skeleton — task 1.8. Sections land in 5.4–5.7.
 * Static page: i18n fill + version only, no settings writes yet (Rule 4 scope).
 */
import { log } from '../shared/log.ts';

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

try {
  fillI18n();
  const v = document.getElementById('version');
  if (v !== null) v.textContent = `v${chrome.runtime.getManifest().version}`;
} catch {
  log.error('options init failed');
}
