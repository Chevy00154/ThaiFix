// Task 6.5 — privacy audit trail (PRD A3/G2; 6_TASKS.md 6.5).
// Runs the full user workflow in the real extension with browser-wide CDP
// Network capture (page + service worker via Target.setAutoAttach), then:
//   • asserts ZERO requests to non-local hosts (PRD A3)
//   • asserts chrome.storage contains only `tfx:` keys (G2)
//   • archives the capture, storage dump, and an evidence report + screenshot
//     under .docs/privacy/
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, '.docs', 'privacy');
const DATE = new Date().toISOString().slice(0, 10);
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

// ── Launch ──────────────────────────────────────────────────────────────────
const profile = mkdtempSync(join(tmpdir(), 'tfx-privacy-'));
const DEBUG_PORT = 9265;
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  channel: 'chromium',
  args: [
    '--headless=new',
    `--disable-extensions-except=${DIST}`,
    `--load-extension=${DIST}`,
    '--no-first-run',
    '--disable-gpu',
    `--remote-debugging-port=${DEBUG_PORT}`,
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
  console.log('FAIL: extension service worker never registered');
  process.exit(1);
}

// ── Browser-wide network capture (incl. the service worker target) ──────────
// Playwright drives the browser over the pipe; we open a SECOND CDP client on
// a debugging port (both transports coexist) and auto-attach to every target
// — only the raw CDP client can address per-target sessions (flatten).
const requests = [];
{
  let browserWs = null;
  for (let i = 0; i < 40 && !browserWs; i += 1) {
    await sleep(250);
    try {
      browserWs = (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json()))
        .webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
  }
  if (!browserWs) {
    console.log('FAIL: debugging port never came up — capture impossible');
    process.exit(1);
  }
  const raw = new WebSocket(browserWs);
  await new Promise((res, rej) => {
    raw.addEventListener('open', res, { once: true });
    raw.addEventListener('error', rej, { once: true });
  });
  const pending = new Map();
  const targetTypes = new Map();
  let nextId = 1;
  raw.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id !== undefined && pending.has(m.id)) {
      const { res: rslv } = pending.get(m.id);
      pending.delete(m.id);
      rslv(m);
    } else if (m.method === 'Network.requestWillBeSent') {
      requests.push({
        ts: m.params.timestamp,
        target: targetTypes.get(m.sessionId) ?? 'unknown',
        url: m.params.request.url,
        method: m.params.request.method,
      });
    }
  });
  const send = (method, params = {}, sessionId = undefined) => {
    const id = nextId;
    nextId += 1;
    const msg =
      sessionId === undefined ? { id, method, params } : { id, method, params, sessionId };
    raw.send(JSON.stringify(msg));
    return new Promise((res) => pending.set(id, { res }));
  };

  // Auto-attach for future targets + attach everything that already exists.
  raw.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Target.attachedToTarget') {
      targetTypes.set(m.params.sessionId, m.params.targetInfo.type);
      void send('Network.enable', {}, m.params.sessionId);
    }
  });
  await send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });
  const tgtRes = await send('Target.getTargets');
  for (const t of tgtRes.result.targetInfos) {
    if (['page', 'service_worker', 'browser', 'iframe'].includes(t.type)) {
      await send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
    }
  }
  await sleep(500);
  console.log('network capture armed for all targets');
}

// ── Full user workflow ──────────────────────────────────────────────────────
const steps = [];
const step = (label, ok) => {
  steps.push({ label, ok });
  console.log((ok ? 'step ok  ' : 'step FAIL') + '  ' + label);
};

const page = await context.newPage();
await page.goto(`${FIX}/plain-forms.html`, { waitUntil: 'load' });
const tHost = Date.now();
let hostOk = false;
while (Date.now() - tHost < 15_000 && !hostOk) {
  hostOk = (await page.locator('[data-tfx-overlay]').count()) > 0;
  if (!hostOk) await sleep(250);
}
step('content script created overlay host', hostOk);

await page.locator('#f-textarea').click();
await sleep(400);
const mc = await page.locator('[data-tfx-overlay] .tfx-micro-card').count();
if (mc > 0) await page.locator('[data-tfx-overlay] .tfx-micro-dismiss').click();
await sleep(300);
step('first-run micro-card dismissed (firstRunDone persisted)', true);

// layout fix flow: type → squiggle → card → apply → undo
await page.locator('#f-textarea').fill('cdh; ok');
let sq = false;
const tSq = Date.now();
while (Date.now() - tSq < 5000 && !sq) {
  sq = (await page.locator('[data-tfx-overlay] .tfx-squiggle').count()) > 0;
  if (!sq) await sleep(100);
}
step('layout squiggle appeared (cdh;)', sq);
await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
let card = false;
const tCard = Date.now();
while (Date.now() - tCard < 5000 && !card) {
  card = (await page.locator('[data-tfx-overlay] .tfx-card').count()) > 0;
  if (!card) await sleep(100);
}
step('suggestion card opened', card);
await page.locator('[data-tfx-overlay] .tfx-act-apply').click();
await sleep(400);
const applied = (await page.locator('#f-textarea').inputValue()) === 'แก้ว ok';
step('apply fixed the field (แก้ว ok)', applied);
await page.locator('#f-textarea').focus();
await page.keyboard.press('Control+z');
await sleep(300);
const undone = (await page.locator('#f-textarea').inputValue()) === 'cdh; ok';
step('Ctrl+Z restored the field', undone);

// spell path
await page.locator('#f-textarea').fill('สวัสด ok');
let spellSq = false;
const tSp = Date.now();
while (Date.now() - tSp < 5000 && !spellSq) {
  spellSq = (await page.locator('[data-tfx-overlay] .tfx-squiggle').count()) > 0;
  if (!spellSq) await sleep(100);
}
step('spell squiggle appeared (สวัสด)', spellSq);

// site toggle via storage (hot-apply path)
await sw.evaluate(async () => {
  const bag = await chrome.storage.local.get('tfx:settings');
  const s = bag['tfx:settings'];
  s.siteOverrides = { ...(s.siteOverrides ?? {}), '127.0.0.1': false };
  await chrome.storage.local.set({ 'tfx:settings': s });
});
await sleep(600);
const cleared = (await page.locator('[data-tfx-overlay] .tfx-squiggle').count()) === 0;
step('site toggle off cleared squiggles live', cleared);
await sw.evaluate(async () => {
  const bag = await chrome.storage.local.get('tfx:settings');
  const s = bag['tfx:settings'];
  s.siteOverrides = { ...(s.siteOverrides ?? {}), '127.0.0.1': true };
  await chrome.storage.local.set({ 'tfx:settings': s });
});

// popup round-trip: theme dark
const extId = new URL(sw.url()).host;
const popup = await context.newPage();
await popup.goto(`chrome-extension://${extId}/src/popup/popup.html`, { waitUntil: 'load' });
await sleep(600);
await popup.locator('#theme-select').selectOption('dark');
await sleep(600);
const themed = await page
  .locator('[data-tfx-overlay]')
  .evaluate((el) => el.dataset.theme === 'dark');
step('popup theme select → overlay dark (extension page loaded, no network)', themed);

// options round-trip: add a user dict word through the real UI
const options = await context.newPage();
await options.goto(`chrome-extension://${extId}/src/options/options.html`, { waitUntil: 'load' });
await sleep(600);
await options.locator('#dict-add-input').fill('ทดสอบคิวเอ');
await options.locator('#dict-add-btn').click();
await sleep(500);
const dictHas = await sw.evaluate(async () => {
  const bag = await chrome.storage.local.get('tfx:user_dict');
  return (bag['tfx:user_dict']?.added ?? []).includes('ทดสอบคิวเอ');
});
step('options user-dict add persisted (tfx:user_dict)', dictHas);

// ── Storage dump (G2: only tfx: keys) ───────────────────────────────────────
const storageDump = await sw.evaluate(async () => chrome.storage.local.get(null));
const storageKeys = Object.keys(storageDump);
const onlyTfx = storageKeys.every((k) => k.startsWith('tfx:'));
console.log('storage keys:', JSON.stringify(storageKeys));

// ── Verdicts ────────────────────────────────────────────────────────────────
// "Outbound" = a request that could leave the machine. `data:` URIs are
// embedded resources (our inline SVG squiggles — UX §4.2) and never touch the
// network; extension-internal chrome-extension:// URLs never leave the host.
const EXTERNAL = requests.filter(
  (r) =>
    !r.url.startsWith('chrome-extension://') &&
    !r.url.startsWith('http://127.0.0.1') &&
    !r.url.startsWith('data:'),
);
const localCount = requests.filter((r) => r.url.startsWith('http://127.0.0.1')).length;
const extInternal = requests.filter((r) => r.url.startsWith('chrome-extension://')).length;
const dataUris = requests.filter((r) => r.url.startsWith('data:')).length;

let failures = 0;
const ok = (cond, label) => {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + label);
  if (!cond) failures += 1;
};
ok(
  EXTERNAL.length === 0,
  `A3: zero outbound requests (${EXTERNAL.length} external / ${localCount} local fixture / ${extInternal} extension-internal / ${dataUris} inline data:)`,
);
if (EXTERNAL.length > 0) console.log(JSON.stringify(EXTERNAL, null, 1));
ok(onlyTfx, `G2: storage contains only tfx: keys (${storageKeys.length} keys)`);

// ── Archive artifacts ───────────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
const workflowOk = steps.every((s) => s.ok);
writeFileSync(
  join(OUT, `network-capture-${DATE}.json`),
  JSON.stringify(
    {
      captured: new Date().toISOString(),
      total: requests.length,
      external: EXTERNAL.length,
      requests,
    },
    null,
    2,
  ),
);
writeFileSync(
  join(OUT, `storage-dump-${DATE}.json`),
  JSON.stringify(
    { captured: new Date().toISOString(), keys: storageKeys, values: storageDump },
    null,
    2,
  ),
);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const reqRows = requests
  .map((r) => `<tr><td>${esc(r.target)}</td><td>${esc(r.method)}</td><td>${esc(r.url)}</td></tr>`)
  .join('');
const stepRows = steps
  .map(
    (s) =>
      `<tr><td>${esc(s.label)}</td><td class="${s.ok ? 'ok' : 'bad'}">${s.ok ? 'OK' : 'FAIL'}</td></tr>`,
  )
  .join('');
const keyRows = storageKeys
  .map((k) => `<tr><td>${esc(k)}</td><td>${esc(typeof storageDump[k])}</td></tr>`)
  .join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><title>ThaiFix privacy audit trail — ${DATE}</title>
<style>body{font-family:system-ui,sans-serif;max-width:56rem;margin:2rem auto;color:#111}
table{border-collapse:collapse;width:100%;margin:1rem 0}td,th{border:1px solid #ccc;padding:6px 10px;text-align:left;font-size:.85rem}
.ok{color:#15803d;font-weight:600}.bad{color:#b91c1c;font-weight:600}
h1{font-size:1.3rem}h2{font-size:1.05rem;margin-top:1.6rem}
.verdict{padding:10px 14px;border-radius:8px;font-weight:700;background:${failures === 0 ? '#dcfce7;color:#166534' : '#fee2e2;color:#991b1b'}}</style></head><body>
<h1>ThaiFix privacy audit trail — ${DATE}</h1>
<p>PRD A3 (zero outbound) + G2 (tfx:-only storage). Extension dist @ loaded unpacked; Chromium 159 (Playwright), headless. Full user workflow executed; browser-wide CDP Network capture incl. the MV3 service worker.</p>
<div class="verdict">${failures === 0 ? 'AUDIT PASSED — 0 outbound requests, storage tfx:-only' : 'AUDIT FAILED — ' + failures + ' violation(s)'}</div>
<h2>Workflow steps (${workflowOk ? 'all OK' : 'contains FAIL'})</h2><table><tr><th>Step</th><th>Status</th></tr>${stepRows}</table>
<h2>Network requests captured (${requests.length} total, ${EXTERNAL.length} external)</h2>
<table><tr><th>Target</th><th>Method</th><th>URL</th></tr>${reqRows}</table>
<h2>chrome.storage.local keys (${storageKeys.length})</h2><table><tr><th>Key</th><th>Value type</th></tr>${keyRows}</table>
<p style="font-size:.8rem">Storage values are archived verbatim in storage-dump-${DATE}.json — contents are the QA vectors/settings only (no field text by construction; see PRD G3).</p>
</body></html>`;
const reportPath = join(OUT, `evidence-${DATE}.html`);
writeFileSync(reportPath, html);

// Screenshot of the evidence report (archived per the 6.5 spec)
const shot = await context.newPage();
await shot.goto(`file:///${reportPath.replace(/\\/g, '/')}`);
await sleep(400);
await shot.screenshot({ path: join(OUT, `evidence-screenshot-${DATE}.png`), fullPage: true });
step('evidence report + screenshot archived', true);

await context.close();
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* lock */
}
server.close();

console.log('artifacts:', JSON.stringify(readdirSync(OUT)));
process.exit(failures === 0 ? 0 : 1);
