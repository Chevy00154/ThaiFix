// Task 6.14 — fresh-profile onboarding verification (release gate).
// Badge "1" on install → micro-card on first focus → dismiss persists
// firstRunDone → badge clears → popup wizard → skip → controls.
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SLASH = String.fromCharCode(47);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? SLASH, 'http://x');
    const rel = normalize(decodeURIComponent(url.pathname)).replace(
      new RegExp('[' + '\\\\' + SLASH + ']+', 'g'),
      SLASH,
    );
    const body = await readFile(join(ROOT, 'test', 'fixtures', rel));
    res.writeHead(200, {
      'content-type': extname(rel) === '.html' ? 'text/html; charset=utf-8' : 'text/plain',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

let failures = 0;
const ok = (cond, label) => {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + label);
  if (!cond) failures += 1;
};

const profile = mkdtempSync(join(tmpdir(), 'tfx-onboard-'));
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  channel: 'chromium',
  args: [
    '--headless=new',
    `--disable-extensions-except=${DIST}`,
    `--load-extension=${DIST}`,
    '--no-first-run',
    '--disable-gpu',
  ],
  ignoreDefaultArgs: ['--disable-extensions', '--headless'],
  timeout: 60_000,
});
let sw = null;
const t0 = Date.now();
while (Date.now() - t0 < 20_000 && !sw) {
  sw = context.serviceWorkers().find((w) => w.url().endsWith('/src/background/service-worker.js'));
  if (!sw) await sleep(300);
}
ok(sw !== null, 'extension service worker registered');

// O1: install badge "1" (firstRunDone=false on a fresh profile)
let badge = null;
try {
  await sw.evaluate(async () => {
    for (let i = 0; i < 20; i += 1) {
      const bag = await chrome.storage.local.get('tfx:settings');
      if (bag['tfx:settings'] !== undefined) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  });
  badge = await sw.evaluate(async () => (await chrome.action.getBadgeText({})).trim());
} catch (e) {
  badge = 'eval-fail: ' + String(e).slice(0, 60);
}
ok(badge === '1', `O1  install badge shows "1" on a fresh profile (got ${JSON.stringify(badge)})`);

// O2: micro-card appears on first field focus
const page = await context.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/demo-store.html`, { waitUntil: 'load' });
const t1 = Date.now();
let host = false;
while (Date.now() - t1 < 15_000 && !host) {
  host = (await page.locator('[data-tfx-overlay]').count()) > 0;
  if (!host) await sleep(250);
}
ok(host, 'overlay host created');
await page.locator('#note').click();
let mc = false;
const t2 = Date.now();
while (Date.now() - t2 < 8000 && !mc) {
  mc = (await page.locator('[data-tfx-overlay] .tfx-micro-card').count()) > 0;
  if (!mc) await sleep(200);
}
ok(mc, 'O2  first-run micro-card appears on first focus');

// O3: dismiss → firstRunDone persisted → badge clears
await page.locator('[data-tfx-overlay] .tfx-micro-dismiss').click();
let persisted = false;
const t3 = Date.now();
while (Date.now() - t3 < 6000 && !persisted) {
  persisted = await sw.evaluate(async () => {
    const bag = await chrome.storage.local.get('tfx:settings');
    return bag['tfx:settings']?.firstRunDone === true;
  });
  if (!persisted) await sleep(200);
}
ok(persisted, 'O3  dismissal persisted firstRunDone=true');
let badgeAfter = null;
try {
  badgeAfter = await sw.evaluate(async () => (await chrome.action.getBadgeText({})).trim());
} catch {
  badgeAfter = 'eval-fail';
}
ok(
  badgeAfter === '' || badgeAfter === null,
  `O4  badge cleared after onboarding (got ${JSON.stringify(badgeAfter)})`,
);

// O5: popup wizard shows on first open → skip → controls
const extId = new URL(sw.url()).host;
const popup = await context.newPage();
await popup.goto(`chrome-extension://${extId}/src/popup/popup.html`, { waitUntil: 'load' });
await sleep(700);
const wizardVisible = await popup
  .locator('#wizard')
  .isVisible()
  .catch(() => false);
ok(wizardVisible, 'O5  popup shows the 3-step wizard on first open');
await popup.locator('#wizard-skip').click();
await sleep(400);
const wizardHidden = await popup
  .locator('#wizard')
  .evaluate((el) => el.hidden === true)
  .catch(() => false);
const controls = await popup
  .locator('#master-toggle')
  .isVisible()
  .catch(() => false);
ok(wizardHidden && controls, 'O6  wizard skip → regular controls shown');

console.log(
  failures === 0
    ? '\nONBOARDING RESULT: ALL PASSED'
    : `\nONBOARDING RESULT: ${failures} failure(s)`,
);
await context.close().catch(() => {});
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* Windows file lock during teardown — the profile is a temp dir */
}
server.close();
process.exit(failures === 0 ? 0 : 1);
