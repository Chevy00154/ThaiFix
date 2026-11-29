// Task 6.9 — store listing assets: 6 screenshots (1280×800) + 2 promo tiles.
// Screenshots come from the REAL extension (unpacked dist) on the fixtures;
// a readability CSS bump is injected into the HOST PAGE only (presentation,
// the extension UI itself is untouched). Output → store/screenshots/, store/promo/.
import { chromium } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT_SHOTS = join(ROOT, 'store', 'screenshots');
const OUT_PROMO = join(ROOT, 'store', 'promo');
const W = 1280;
const H = 800;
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
const FIX = `http://127.0.0.1:${server.address().port}`;

mkdirSync(OUT_SHOTS, { recursive: true });
mkdirSync(OUT_PROMO, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), 'tfx-shots-'));
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  channel: 'chromium',
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  // Thai UI: chrome.i18n resolves per browser locale — the store shots must
  // show the Thai strings the listing promises (card labels, actions, toast).
  args: [
    '--headless=new',
    '--lang=th',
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
if (!sw) {
  console.log('FAIL: no service worker');
  process.exit(1);
}

const page = await context.newPage();

const waitFor = async (fn, label, timeout = 8000) => {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    if (await fn()) return true;
    await sleep(80);
  }
  throw new Error('timeout: ' + label);
};

// ── Shot 4 (first) — popup first-run wizard (fresh profile, firstRunDone=false) ──
const extId = new URL(sw.url()).host;
const popup = await context.newPage();
await popup.setViewportSize({ width: W, height: H });
await popup.goto(`chrome-extension://${extId}/src/popup/popup.html`, { waitUntil: 'load' });
await sleep(900);
await popup.screenshot({ path: join(OUT_SHOTS, '4-popup-wizard.png') });
// complete the wizard so later popup shots show controls
await popup.locator('#wizard-skip').click();
await sleep(400);

// ── Shot 1 — hero card on the clean demo page ──
await page.goto(`${FIX}/demo-store.html`, { waitUntil: 'load' });
await waitFor(
  () =>
    page
      .locator('[data-tfx-overlay]')
      .count()
      .then((n) => n > 0),
  'overlay',
);
await page.locator('#note').click();
await sleep(400);
if ((await page.locator('[data-tfx-overlay] .tfx-micro-card').count()) > 0) {
  await page.locator('[data-tfx-overlay] .tfx-micro-dismiss').click();
  await sleep(300);
}
await page.locator('#note').fill('cdh; คือเป้าหมายของโครงการนี้');
await waitFor(
  () =>
    page
      .locator('[data-tfx-overlay] .tfx-squiggle')
      .count()
      .then((n) => n > 0),
  'squiggle',
);
await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
await waitFor(
  () =>
    page
      .locator('[data-tfx-overlay] .tfx-card')
      .count()
      .then((n) => n > 0),
  'card',
);
await sleep(350);
await page.screenshot({ path: join(OUT_SHOTS, '1-card-hero.png') });

// ── Shot 2 — fixed text + toast ──
await page.locator('[data-tfx-overlay] .tfx-act-apply').click();
await sleep(120); // toast lives ~2s — catch it early
await page.screenshot({ path: join(OUT_SHOTS, '2-fixed-toast.png') });

// ── Shot 3 — dark mode card ──
await sw.evaluate(async () => {
  const bag = await chrome.storage.local.get('tfx:settings');
  await chrome.storage.local.set({ 'tfx:settings': { ...bag['tfx:settings'], theme: 'dark' } });
});
await sleep(500);
await page.locator('#note').fill('l;ylfu กับเพื่อนๆ ที่ทำงาน');
await waitFor(
  () =>
    page
      .locator('[data-tfx-overlay] .tfx-squiggle')
      .count()
      .then((n) => n > 0),
  'squiggle dark',
);
await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
await waitFor(
  () =>
    page
      .locator('[data-tfx-overlay] .tfx-card')
      .count()
      .then((n) => n > 0),
  'card dark',
);
await sleep(350);
await page.screenshot({ path: join(OUT_SHOTS, '3-dark-mode.png') });
await sw.evaluate(async () => {
  const bag = await chrome.storage.local.get('tfx:settings');
  await chrome.storage.local.set({ 'tfx:settings': { ...bag['tfx:settings'], theme: 'auto' } });
});

// ── Shot 5 — popup controls ──
await popup.setViewportSize({ width: 420, height: 720 });
await popup.reload({ waitUntil: 'load' });
await sleep(700);
await popup.screenshot({ path: join(OUT_SHOTS, '5-popup-controls.png') });

// ── Shot 6 — options with a user-dict word ──
const options = await context.newPage();
await options.setViewportSize({ width: W, height: H });
await options.goto(`chrome-extension://${extId}/src/options/options.html`, { waitUntil: 'load' });
await sleep(700);
await options.locator('#dict-add-input').fill('โอเคร์');
await options.locator('#dict-add-btn').click();
await sleep(400);
await options.screenshot({ path: join(OUT_SHOTS, '6-options-dict.png') });

// ── Promo tiles ──
const promoHtml = (wide) => `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: ${wide ? 1400 : 440}px; height: ${wide ? 560 : 280}px;
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #1d4ed8 130%);
    color: #f8fafc; font-family: 'Segoe UI', system-ui, sans-serif;
    display: flex; ${wide ? 'flex-direction: row; align-items: center; justify-content: space-between; padding: 0 90px;' : 'flex-direction: column; align-items: center; justify-content: center; padding: 20px;'} }
  .brand { font-size: ${wide ? 72 : 44}px; font-weight: 800; letter-spacing: -1px; }
  .brand span { color: #60a5fa; }
  .demo { ${wide ? 'text-align: center;' : 'margin-top: 14px;'} font-size: ${wide ? 44 : 26}px; color: #cbd5e1; }
  .demo code { font-family: Consolas, monospace; background: #0f172a; border: 1px solid #334155;
    padding: ${wide ? '8px 18px' : '4px 10px'}; border-radius: 10px; color: #e2e8f0; }
  .demo .arrow { color: #60a5fa; font-weight: 700; }
  .demo .thai { color: #4ade80; font-weight: 700; }
  .tag { margin-top: ${wide ? 18 : 12}px; font-size: ${wide ? 26 : 15}px; color: #94a3b8; }
  .privacy { ${wide ? '' : 'margin-top: 10px;'} font-size: ${wide ? 22 : 12}px; color: #64748b; }
</style></head><body>
  <div>
    <div class="brand">Thai<span>Fix</span></div>
    <div class="demo"><code>cdh;</code> <span class="arrow">➜</span> <span class="thai">แก้ว</span></div>
    <div class="tag">พิมพ์ไทยผิดเลย์เอาต์? กด Enter ก็แก้</div>
    <div class="privacy">🔒 100% ในเครื่อง — ไม่มีข้อมูลออกจากเบราว์เซอร์ · verifiable open source</div>
  </div>
  ${wide ? '<div class="demo" style="font-size:30px;max-width:420px;color:#94a3b8">แก้เลย์เอาต์คีย์บอร์ด + ตรวจสะกดไทย<br><span style="color:#e2e8f0">Kedmanee · Pattachote · 25,000 คำ</span></div>' : ''}
</body></html>`;

const promoPage = await context.newPage();
await promoPage.setViewportSize({ width: 440, height: 280 });
await promoPage.setContent(promoHtml(false));
await sleep(250);
await promoPage.screenshot({ path: join(OUT_PROMO, 'promo-small-440x280.png') });
await promoPage.setViewportSize({ width: 1400, height: 560 });
await promoPage.setContent(promoHtml(true));
await sleep(250);
await promoPage.screenshot({ path: join(OUT_PROMO, 'promo-marquee-1400x560.png') });

await context.close().catch(() => {});
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* lock */
}
server.close();
console.log('assets written: store/screenshots (6) + store/promo (2)');
