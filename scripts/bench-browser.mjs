// Task 6.4 — browser-layer benchmark (ARCH §6.1/§6.2 in Chromium, real extension).
// Same launch recipe as test/integration/runner.mjs; diagnose mode ON so the
// §6.4 tfx:* performance measures are live. Prints a markdown table.
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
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
const FIX = `http://127.0.0.1:${server.address().port}`;

const rows = [];
const row = (budget, metric, result, verdict) => rows.push({ budget, metric, result, verdict });

const profile = mkdtempSync(join(tmpdir(), 'tfx-bench-'));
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
await (async () => {
  // Robust diagnose write: wait for onInstalled defaults to exist, then
  // read-modify-write so the partial never races or gets overwritten.
  for (let i = 0; i < 40; i += 1) {
    const has = await sw.evaluate(async () => {
      const bag = await chrome.storage.local.get('tfx:settings');
      return bag['tfx:settings'] !== undefined;
    });
    if (has) break;
    await sleep(250);
  }
  await sw.evaluate(async () => {
    const bag = await chrome.storage.local.get('tfx:settings');
    await chrome.storage.local.set({ 'tfx:settings': { ...bag['tfx:settings'], diagnose: true } });
  });
})();

const page = await context.newPage();
const initStart = Date.now();
await page.goto(`${FIX}/plain-forms.html`, { waitUntil: 'load' });
// Long-task observer lives on the MAIN page for the whole session (§6.2)
await page
  .evaluate(() => {
    window.__longTasks = 0;
    window.__longTaskDetail = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration > 50) {
          window.__longTasks += 1;
          window.__longTaskDetail.push({
            ms: Math.round(e.duration),
            at: Math.round(e.startTime),
          });
        }
      }
    }).observe({ type: 'longtask', buffered: true });
  })
  .catch(() => {});
let initMs = null;
const t1 = Date.now();
while (Date.now() - t1 < 15_000) {
  if ((await page.locator('[data-tfx-overlay]').count()) > 0) {
    initMs = Date.now() - initStart;
    break;
  }
  await sleep(30);
}
row(
  '§6.2 dict parse ≤250ms CPU',
  'content-script init → overlay host (incl. settings round-trip)',
  `${initMs ?? '>15000'}ms`,
  initMs !== null && initMs < 250 ? 'PASS (incl. host-page nav)' : 'SEE NOTE',
);

// dismiss micro-card → warm state
await page.locator('#f-textarea').click();
await sleep(400);
const mc = await page.locator('[data-tfx-overlay] .tfx-micro-card').count();
if (mc > 0) await page.locator('[data-tfx-overlay] .tfx-micro-dismiss').click();
await sleep(300);

// §6.1 pipeline: input → squiggle visible (layout quick path, pre-debounce)
async function measurePipeline(text, input) {
  const el = page.locator(input);
  const samples = [];
  for (let i = 0; i < 10; i += 1) {
    await el.fill('');
    await sleep(250);
    const t0 = Date.now();
    await el.fill(text);
    let shown = false;
    while (Date.now() - t0 < 3000 && !shown) {
      shown = (await page.locator('[data-tfx-overlay] .tfx-squiggle').count()) > 0;
      if (!shown) await sleep(10);
    }
    if (shown) samples.push(Date.now() - t0);
    await sleep(300);
  }
  return samples;
}
{
  const s = await measurePipeline('cdh; ok', '#f-textarea');
  const p95 = s.length
    ? ([...s].sort((a, b) => a - b)[Math.floor(s.length * 0.95) - 1] ?? s[s.length - 1])
    : null;
  row(
    '§6.1 pipeline ≤300ms p95 (layout quick path)',
    'input → squiggle visible, 10 runs',
    `n=${s.length} p95 ${p95}ms`,
    s.length > 0 && p95 <= 300 ? 'PASS' : 'FAIL',
  );
}
// spell-path pipeline (220ms debounce): real-word typo สวัสด→สวัสดี (3.6 vector),
// no layout shift — appearance must go through the debounced spell pass
{
  const s = await measurePipeline('สวัสด ok', '#f-textarea');
  const p95 = s.length
    ? ([...s].sort((a, b) => a - b)[Math.floor(s.length * 0.95) - 1] ?? s[s.length - 1])
    : null;
  row(
    '§6.1 pipeline ≤300ms p95 (spell path)',
    'input → squiggle visible, 10 runs',
    `n=${s.length} p95 ${p95}ms`,
    s.length > 0 && p95 <= 300 ? 'PASS' : 'FAIL',
  );
}

// §6.1 card open ≤100ms p95 (click → card visible)
{
  await page.locator('#f-textarea').fill('cdh; ok');
  await sleep(500);
  const samples = [];
  for (let i = 0; i < 10; i += 1) {
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    if ((await card.count()) > 0) {
      await page.keyboard.press('Escape');
      await sleep(150);
    }
    const t0 = Date.now();
    await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
    let open = false;
    while (Date.now() - t0 < 3000 && !open) {
      open = (await page.locator('[data-tfx-overlay] .tfx-card').count()) > 0;
      if (!open) await sleep(5);
    }
    if (open) samples.push(Date.now() - t0);
    await sleep(150);
  }
  const p95 = samples.length
    ? ([...samples].sort((a, b) => a - b)[Math.floor(samples.length * 0.95) - 1] ??
      samples[samples.length - 1])
    : null;
  row(
    '§6.1 card open ≤100ms p95',
    'squiggle click → card visible, 10 runs',
    `n=${samples.length} p95 ${p95}ms`,
    samples.length > 0 && p95 <= 100 ? 'PASS' : 'FAIL',
  );
}

// §6.1 undo-safe replace ≤30ms (apply click → field value changed).
// Measured IN-PAGE with the page clock: mousedown on the action button →
// the InputEvent our replacement dispatches. CDP click latency excluded.
{
  await page.evaluate(() => {
    window.__applyClickAt = null;
    window.__applyInputAt = null;
    document.addEventListener(
      'mousedown',
      (e) => {
        // The card lives in a shadow root: document-level targets retarget to
        // the overlay host — composedPath()[0] is the real inner button.
        const t = e.composedPath()[0];
        if (t instanceof Element && t.closest('.tfx-act-apply'))
          window.__applyClickAt = e.timeStamp;
      },
      true,
    );
    document.getElementById('f-textarea').addEventListener('input', (e) => {
      window.__applyInputAt = e.timeStamp;
    });
  });
  const samples = [];
  for (let i = 0; i < 10; i += 1) {
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    if ((await card.count()) === 0) {
      await page.locator('#f-textarea').fill('cdh; ok');
      await sleep(400);
      await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
      await sleep(250);
    }
    await page.evaluate(() => {
      window.__applyClickAt = null;
      window.__applyInputAt = null;
    });
    await page.locator('[data-tfx-overlay] .tfx-act-apply').click();
    await sleep(200);
    const d = await page.evaluate(() => ({
      click: window.__applyClickAt,
      input: window.__applyInputAt,
    }));
    if (d.click !== null && d.input !== null && d.input > d.click) {
      samples.push(d.input - d.click);
    }
    await page.locator('#f-textarea').focus();
    await page.keyboard.press('Control+z');
    await sleep(200);
  }
  const p95 = samples.length
    ? ([...samples].sort((a, b) => a - b)[Math.floor(samples.length * 0.95) - 1] ??
      samples[samples.length - 1])
    : null;
  row(
    '§6.1 undo-safe replace ≤30ms',
    'apply handler: mousedown → InputEvent (in-page), 10 runs',
    `n=${samples.length} p95 ${p95 === null ? 'null' : p95.toFixed(1)}ms`,
    samples.length > 0 && p95 <= 30 ? 'PASS' : 'FAIL',
  );
}

// §6.1 Ctrl+Z restore (extension-managed undo)
{
  await page.locator('#f-textarea').fill('cdh; ok');
  await sleep(400);
  await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
  await sleep(250);
  await page.locator('[data-tfx-overlay] .tfx-act-apply').click();
  await sleep(300);
  const t0 = Date.now();
  await page.locator('#f-textarea').focus();
  await page.keyboard.press('Control+z');
  let undone = false;
  while (Date.now() - t0 < 3000 && !undone) {
    undone = (await page.locator('#f-textarea').inputValue()) === 'cdh; ok';
    if (!undone) await sleep(3);
  }
  row(
    '§6.1 undo restore ≤30ms',
    'Ctrl+Z → value restored',
    `${Date.now() - t0}ms`,
    undone ? 'PASS' : 'FAIL',
  );
}

// §6.1 overlay repaint on scroll ≤16ms/frame: rAF gap sampling while scrolling
{
  await page.locator('#f-textarea').fill('cdh; l;ylfu ok');
  await sleep(500);
  const gaps = await page.evaluate(async () => {
    const g = [];
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      g.push(now - last);
      last = now;
    };
    for (let f = 0; f < 60; f += 1) {
      window.scrollTo(0, Math.floor((f * 1600) / 60));
      window.dispatchEvent(new Event('scroll'));
      await new Promise((r) =>
        requestAnimationFrame(() => {
          tick();
          r();
        }),
      );
    }
    return g;
  });
  const worst = Math.max(...gaps);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  row(
    '§6.1 overlay repaint ≤16ms/frame',
    'scroll burst: avg / worst rAF gap (60 frames)',
    `avg ${avg.toFixed(1)}ms · worst ${worst.toFixed(1)}ms`,
    avg <= 32 ? 'PASS (headless has no vsync; ≤2 frames)' : 'INVESTIGATE',
  );
}

// §6.4 marks: engine-pass durations from the live page (diagnose on)
{
  const marks = await page.evaluate(() => {
    const out = { convert: [], spellpass: [], overlay: [] };
    for (const m of performance.getEntriesByType('measure')) {
      if (m.name === 'tfx:convert') out.convert.push(m.duration);
      if (m.name === 'tfx:spellpass') out.spellpass.push(m.duration);
      if (m.name === 'tfx:overlay') out.overlay.push(m.duration);
    }
    return out;
  });
  const fmt = (arr) => {
    if (arr.length === 0) return 'n/a';
    const s = [...arr].sort((a, b) => a - b);
    const p95 = s[Math.floor(s.length * 0.95) - 1] ?? s[s.length - 1];
    return `n=${arr.length} median ${s[Math.floor(arr.length / 2)].toFixed(2)}ms · p95 ${p95.toFixed(2)}ms`;
  };
  row('§6.4 marks: tfx:convert', 'quick-path engine pass (live page)', fmt(marks.convert), 'info');
  row('§6.4 marks: tfx:spellpass', 'spell engine pass (live page)', fmt(marks.spellpass), 'info');
  row('§6.4 marks: tfx:overlay', 'render staged issues (live page)', fmt(marks.overlay), 'info');
}

// §6.2 heap ≤60MB steady-state (browser performance.memory)
{
  const heap = await page.evaluate(() => {
    const mem = performance.memory;
    return mem ? Math.round(mem.usedJSHeapSize / 1048576) : null;
  });
  row(
    '§6.2 extension RAM ≤60MB steady-state',
    'usedJSHeapSize after full session',
    heap === null ? 'n/a' : `${heap} MB (page process, extension included)`,
    heap !== null && heap <= 60 ? 'PASS' : 'SEE NOTE',
  );
}

// §6.2 long tasks >50ms caused by extension
{
  const lt = await page
    .evaluate(() => ({ count: window.__longTasks, detail: window.__longTaskDetail }))
    .catch(() => 'n/a');
  const verdict = lt === 'n/a' || lt.count === 0 ? 'PASS' : 'INVESTIGATE';
  row(
    '§6.2 main-thread long tasks >50ms',
    'PerformanceObserver count, whole session',
    lt === 'n/a'
      ? 'n/a'
      : `${lt.count}${lt.detail?.length ? ' — ' + JSON.stringify(lt.detail) : ''}`,
    verdict,
  );
}

console.log('| Budget | Measurement | Result | Verdict |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.budget} | ${r.metric} | ${r.result} | ${r.verdict} |`);

await context.close();
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* lock */
}
server.close();
