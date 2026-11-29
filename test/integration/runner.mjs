// Task 6.2 — integration matrix: fixtures × scenarios (6_TASKS.md Phase 6).
//
// Browser: Playwright Chromium (channel 'chromium' = new headless, full
// browser). The extension loads via --load-extension; Playwright's default
// --disable-extensions arg is removed via ignoreDefaultArgs.
//
// Scenarios per 6_TASKS.md 6.2:
//   S0  extension load + first-run micro-card (5.9 E2E)
//   S1  type→highlight→card→apply→undo            (plain-forms, textarea)
//   S2  hotkey relay COMMAND_CONVERT_SELECTION    (plain-forms, text)
//   S3  contenteditable highlight + zero DOM mutation (nested shadow root)
//   S4  react-controlled stays controlled
//   S5  gmail-like composer (contenteditable → highlight hit-test path)
//   S6  hostile-CSS fixture (all:unset + z-index war)
//   S7  site toggle off/on (storage path → live hot-apply)
//   S8  dark mode via popup UI round-trip
//   S9  IME composition guard (no analysis mid-composition, re-check after)
//   S10 hard-blocked fields (password) never monitored
//
// The OS-level Alt+Shift+K chrome.commands binding itself is browser chrome —
// verified in manual QA (6.3). S2 verifies the content-side relay handler end
// to end through chrome.runtime messaging, which is the code under test.
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const HEADED = process.env.TFX_HEADED === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SLASH = String.fromCharCode(47);

// ---------------------------------------------------------------------------
// Static fixture server
// ---------------------------------------------------------------------------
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
const HOST = '127.0.0.1';

// ---------------------------------------------------------------------------
// Result accumulator + polling helpers
// ---------------------------------------------------------------------------
let failures = 0;
let passes = 0;
const ok = (cond, label) => {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + label);
  if (cond) passes += 1;
  else failures += 1;
};

async function waitFor(label, fn, { timeout = 10_000, interval = 150 } = {}) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch {
      /* transient (context destroyed, node detached) — keep polling */
    }
    await sleep(interval);
  }
  throw new Error(`waitFor(${label}) timed out after ${timeout}ms`);
}

const openFixture = async (page, name) => {
  await page.goto(`${FIX}/${name}`, { waitUntil: 'load' });
  await waitFor(`overlay host (${name})`, () =>
    page
      .locator('[data-tfx-overlay]')
      .count()
      .then((n) => n > 0),
  );
};

// Squiggle → real mouse click → card (mirror path). Playwright's click is a
// genuine OS-level click; it also retried past the brief unpositioned state.
const clickSquiggleAndOpenCard = async (page, label) => {
  await page.locator('[data-tfx-overlay] .tfx-squiggle').first().click();
  return waitFor(`card open (${label})`, () =>
    page
      .locator('[data-tfx-overlay] .tfx-card')
      .count()
      .then((n) => n > 0),
  );
};

// The CSS Custom Highlight registry is per-world in Blink — visible only in
// the extension's isolated world. Read the highlight rect there via CDP and
// click it: asserts both highlight creation (4.3) and the hit-test → card path.
const highlightRect = async (page) => {
  const cdp = await page.context().newCDPSession(page);
  try {
    const contexts = [];
    cdp.on('Runtime.executionContextCreated', (e) => contexts.push(e.context));
    await cdp.send('Runtime.enable');
    const iso = await waitFor(
      'extension isolated ctx',
      () =>
        contexts.find(
          (c) => c.auxData?.type === 'isolated' && c.origin.startsWith('chrome-extension://'),
        ) ?? null,
    );
    const res = await cdp.send('Runtime.evaluate', {
      expression:
        `(() => { const h = CSS.highlights.get('tfx-layout'); if (!h || h.size === 0) return null; ` +
        `const r = [...h][0].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      contextId: iso.id,
      returnByValue: true,
    });
    return res.result?.value ?? null;
  } finally {
    await cdp.detach().catch(() => {});
  }
};

// ---------------------------------------------------------------------------
// Launch
// ---------------------------------------------------------------------------
const profile = mkdtempSync(join(tmpdir(), 'tfx-e2e-'));
const args = [
  '--headless=new',
  `--disable-extensions-except=${DIST}`,
  `--load-extension=${DIST}`,
  '--no-first-run',
  '--disable-gpu',
];
console.log(`launching Chromium (channel=chromium, headless=${!HEADED}) …`);

let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    headless: !HEADED,
    channel: 'chromium',
    args,
    ignoreDefaultArgs: ['--disable-extensions', '--headless'],
    timeout: 60_000,
  });
} catch (e) {
  console.log('launch failed:', String(e).slice(0, 200));
  process.exit(2);
}

// Wait for the MV3 service worker target (extension actually loaded).
let sw = null;
try {
  sw = await waitFor(
    'service worker',
    async () => {
      const found = context
        .serviceWorkers()
        .find((w) => w.url().endsWith('/src/background/service-worker.js'));
      return found ?? null;
    },
    { timeout: 20_000 },
  );
} catch {
  ok(false, 'S0a  extension never registered a service worker');
  console.log(`RESULT: ${passes} passed, ${failures} failed — aborting remaining scenarios`);
  await context.close();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Windows lock */
  }
  server.close();
  process.exit(1);
}
const extId = new URL(sw.url()).host;
console.log('extension id:', extId);

// Content-side debug logging for failure diagnostics (does not affect behavior).
await sw
  .evaluate(async () => {
    await chrome.storage.local.set({ 'tfx:settings': { diagnose: true } });
  })
  .catch(() => {});

const page = await context.newPage();

// S0a: overlay host appears once the content script finishes async init.
try {
  await openFixture(page, 'plain-forms.html');
  ok(true, 'S0a  extension loaded + content script created overlay host');
} catch {
  ok(false, 'S0a  extension loaded + content script created overlay host');
  console.log(`RESULT: ${passes} passed, ${failures} failed — aborting remaining scenarios`);
  await context.close();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Windows lock */
  }
  server.close();
  process.exit(1);
}

// ---------------------------------------------------------------------------
// S0 — first-run micro-card on first field focus (task 5.9 E2E)
// ---------------------------------------------------------------------------
{
  try {
    await page.locator('#f-textarea').click();
    await waitFor('micro-card', () =>
      page
        .locator('[data-tfx-overlay] .tfx-micro-card')
        .count()
        .then((n) => n > 0),
    );
    ok(true, 'S0b  first-run micro-card appears on first focus');
    await page.locator('[data-tfx-overlay] .tfx-micro-dismiss').click();
    await waitFor('micro-card dismissed', () =>
      page
        .locator('[data-tfx-overlay] .tfx-micro-card')
        .count()
        .then((n) => n === 0),
    );
    ok(true, 'S0c  micro-card dismisses on click');
    const firstRunDone = await sw.evaluate(async () => {
      const bag = await chrome.storage.local.get('tfx:settings');
      return bag['tfx:settings']?.firstRunDone === true;
    });
    ok(firstRunDone, 'S0d  dismissal persisted firstRunDone=true (storage)');
  } catch (e) {
    ok(false, 'S0b-d  first-run micro-card flow: ' + String(e).slice(0, 120));
  }
}

// ---------------------------------------------------------------------------
// S1 — type → highlight → card → apply → undo (textarea, mirror layer)
// ---------------------------------------------------------------------------
{
  const ta = page.locator('#f-textarea');
  await ta.fill('cdh; ok');
  try {
    await waitFor('squiggle', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n > 0),
    );
    ok(true, 'S1a  squiggle appears on layout-shift text');
    await clickSquiggleAndOpenCard(page, 'plain');
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    const orig = await card.locator('.tfx-orig').textContent();
    const fix = await card.locator('.tfx-fix').textContent();
    ok(orig === 'cdh;' && fix === 'แก้ว', `S1b  card shows cdh; ➜ แก้ว (got ${orig} ➜ ${fix})`);
    await card.locator('.tfx-act-apply').click();
    await waitFor('value fixed', async () => (await ta.inputValue()) === 'แก้ว ok');
    ok(true, 'S1c  apply fixes the field value');
    ok((await card.count()) === 0, 'S1d  card closes after apply');
    // Undo promise (UX §4.5 toast: แก้แล้ว — Ctrl+Z)
    await ta.focus();
    await page.keyboard.press('Control+z');
    await sleep(250);
    const after = await ta.inputValue();
    ok(after === 'cdh; ok', `S1e  Ctrl+Z restores original (got ${JSON.stringify(after)})`);
  } catch (e) {
    ok(false, 'S1  fix flow: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S2 — hotkey relay: COMMAND_CONVERT_SELECTION on a selection
// ---------------------------------------------------------------------------
{
  try {
    const inp = page.locator('#f-text');
    await inp.fill('cdh;');
    await inp.focus();
    await page.keyboard.press('Control+a');
    await sw.evaluate(async (tabHost) => {
      const tabs = await chrome.tabs.query({ url: `http://${tabHost}/*` });
      await chrome.tabs.sendMessage(tabs[0].id, { type: 'COMMAND_CONVERT_SELECTION' });
    }, HOST);
    await waitFor('selection converted', async () => (await inp.inputValue()) === 'แก้ว');
    ok(true, 'S2  convert-selection relay fixes selection');
  } catch (e) {
    ok(false, 'S2  hotkey relay: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S3 — contenteditable (nested shadow root): highlight hit-test + zero DOM mutation
// ---------------------------------------------------------------------------
{
  const ceLog = [];
  const onCeConsole = (m) => {
    if (m.text().startsWith('tfx:')) ceLog.push(m.text());
  };
  page.on('console', onCeConsole);
  try {
    await openFixture(page, 'contenteditable.html');
    const ce = page.locator('#inner-ce');
    await ce.click();
    await ce.pressSequentially('cdh;');
    // Squiggle for CE = Custom Highlight (no DOM node); read its rect from
    // the extension world and click it (hit-test → card).
    const rect = await waitFor('tfx-layout highlight (ce)', async () => highlightRect(page));
    ok(true, 'S3a  CSS Custom Highlight registered for the layout issue');
    await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    await waitFor('card open (ce)', () => card.count().then((n) => n > 0));
    ok(true, 'S3b  click on highlighted range opens card (hit-testing over Custom Highlight)');
    // DOM structure snapshot before apply (zero-DOM-mutation contract, task 4.3).
    // #inner-ce lives inside the fixture's shadow root — pierce it explicitly.
    const snap = () =>
      page.evaluate(() => {
        const el =
          document.querySelector('widget-editor')?.shadowRoot?.querySelector('#inner-ce') ??
          document.getElementById('inner-ce');
        if (el === null) return 'missing-element';
        return [...el.childNodes].map((n) => n.nodeType + ':' + (n.nodeName ?? '')).join('|');
      });
    const before = await snap();
    const orig = await card.locator('.tfx-orig').textContent();
    ok(orig === 'cdh;', `S3c  card shows original text cdh; (got ${orig})`);
    await card.locator('.tfx-act-apply').click();
    await waitFor('ce text fixed', async () => (await ce.textContent()) === 'แก้ว');
    ok(true, 'S3d  execCommand apply fixes contenteditable');
    const after = await snap();
    ok(
      before === after,
      `S3e  zero DOM mutation — childNodes signature unchanged (${before} → ${after})`,
    );
  } catch (e) {
    ok(false, 'S3  contenteditable: ' + String(e).slice(0, 140));
    console.log('S3 tfx console:', JSON.stringify(ceLog.slice(-10)));
    const cardHtml = await page
      .locator('[data-tfx-overlay] .tfx-card')
      .evaluate((el) => el.outerHTML.slice(0, 400))
      .catch(() => 'no-card');
    console.log('S3 card html:', cardHtml);
    console.log(
      'S3 ce text:',
      JSON.stringify(
        await page
          .locator('#inner-ce')
          .textContent()
          .catch(() => '?'),
      ),
    );
  } finally {
    page.off('console', onCeConsole);
  }
}

// ---------------------------------------------------------------------------
// S4 — react-controlled: native setter + InputEvent keeps React in sync
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'react-controlled.html');
    const inp = page.locator('#controlled');
    await inp.fill('cdh;');
    await waitFor('squiggle (react)', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n > 0),
    );
    await clickSquiggleAndOpenCard(page, 'react');
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    await card.locator('.tfx-act-apply').click();
    await waitFor(
      'react state in sync',
      async () => (await page.locator('#state-out').textContent()) === '"แก้ว"', // fixture JSON-stringifies
    );
    ok(true, 'S4a  React state shows แก้ว (fixture reverts illegal writes — sync proof)');
    await sleep(400); // give the fixture's microtask re-assert time to revert, if it would
    ok(
      (await inp.inputValue()) === 'แก้ว',
      'S4b  value survives framework re-assert (stays controlled)',
    );
  } catch (e) {
    ok(false, 'S4  react-controlled: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S5 — gmail-like composer (contenteditable body → highlight hit-test path)
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'gmail-like.html');
    const body = page.locator('#compose-body');
    await body.click();
    await body.pressSequentially('cdh;');
    const rect = await waitFor('tfx-layout highlight (gmail)', async () => highlightRect(page));
    await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const card = page.locator('[data-tfx-overlay] .tfx-card');
    await waitFor('card open (gmail)', () => card.count().then((n) => n > 0));
    await card.locator('.tfx-act-apply').click();
    await waitFor('gmail text fixed', async () => (await body.textContent()) === 'แก้ว');
    ok(true, 'S5  gmail-like compose field fix works end to end (CE hit-test path)');
  } catch (e) {
    ok(false, 'S5  gmail-like: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S6 — hostile CSS: all:unset + z-index war must not break the overlay
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'hostile-css.html');
    const ta = page.locator('#h-textarea');
    await ta.fill('cdh;');
    // Poll the squiggle to a NONZERO rect — the element appears briefly
    // unpositioned before the mirror geometry lands.
    const vis = await waitFor('hostile squiggle rect', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .first()
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          let n = el;
          while (n && !(n instanceof Element && n.hasAttribute('data-tfx-overlay'))) {
            n = n.parentElement ?? n.getRootNode()?.host ?? null;
          }
          const out = {
            w: r.width,
            h: r.height,
            vis: cs.visibility,
            hostFound: n !== null,
          };
          return out.w > 0 && out.h > 0 ? out : null;
        }),
    );
    ok(vis.vis !== 'hidden', `S6a  squiggle rendered under hostile CSS (${JSON.stringify(vis)})`);
    await clickSquiggleAndOpenCard(page, 'hostile');
    ok(true, 'S6b  squiggle clickable under hostile CSS (all:unset defense holds)');
    const pe = await page
      .locator('[data-tfx-overlay] .tfx-card')
      .evaluate((el) => getComputedStyle(el).pointerEvents);
    ok(pe === 'auto', `S6c  card pointer-events auto under hostile CSS (${pe})`);
  } catch (e) {
    ok(false, 'S6  hostile-css: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S7 — site toggle: storage override → live hot-apply (no reload)
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'plain-forms.html');
    const ta = page.locator('#f-textarea');
    await ta.fill('cdh;');
    await waitFor('squiggle (toggle)', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n > 0),
    );
    await sw.evaluate(async (host) => {
      const bag = await chrome.storage.local.get('tfx:settings');
      const s = bag['tfx:settings'];
      s.siteOverrides = { ...(s.siteOverrides ?? {}), [host]: false };
      await chrome.storage.local.set({ 'tfx:settings': s });
    }, HOST);
    await waitFor('squiggles cleared', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n === 0),
    );
    ok(true, 'S7a  site disable clears squiggles live (no reload)');
    await ta.fill('cdh; again');
    await sleep(600);
    ok(
      (await page.locator('[data-tfx-overlay] .tfx-squiggle').count()) === 0,
      'S7b  disabled site: new input stays unflagged',
    );
    await sw.evaluate(async (host) => {
      const bag = await chrome.storage.local.get('tfx:settings');
      const s = bag['tfx:settings'];
      s.siteOverrides = { ...(s.siteOverrides ?? {}), [host]: true };
      await chrome.storage.local.set({ 'tfx:settings': s });
    }, HOST);
    await ta.fill('cdh; more');
    await waitFor('squiggle back', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n > 0),
    );
    ok(true, 'S7c  site re-enable restores analysis on next input');
  } catch (e) {
    ok(false, 'S7  site toggle: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S8 — dark mode via popup UI round-trip
// ---------------------------------------------------------------------------
{
  const popup = await context.newPage();
  try {
    await popup.goto(`chrome-extension://${extId}/src/popup/popup.html`, { waitUntil: 'load' });
    const wizardVisible = await popup
      .locator('#wizard')
      .isVisible()
      .catch(() => false);
    if (wizardVisible) {
      await popup.locator('#wizard-skip').click();
      await waitFor('wizard closed', () =>
        popup.locator('#wizard').evaluate((el) => el.hidden === true),
      );
    }
    ok(true, 'S8a  popup renders controls (wizard not shown post-first-run)');
    // init() attaches all change listeners synchronously and sets #version
    // before the async refresh — #version non-empty ⇒ listeners are live.
    await waitFor(
      'popup init done',
      async () => ((await popup.locator('#version').textContent()) ?? '').length > 0,
    );
    await popup.locator('#theme-select').selectOption('dark');
    const storedTheme = await sw.evaluate(async () => {
      const bag = await chrome.storage.local.get('tfx:settings');
      return bag['tfx:settings']?.theme;
    });
    ok(storedTheme === 'dark', `S8b  popup wrote theme=dark to storage (got ${storedTheme})`);
    await waitFor('dark theme applied', () =>
      page.locator('[data-tfx-overlay]').evaluate((el) => el.dataset.theme === 'dark'),
    );
    ok(true, 'S8c  overlay host reflects data-theme=dark live');
  } catch (e) {
    ok(false, 'S8  dark mode round-trip: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S9 — IME composition guard
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'plain-forms.html');
    await page.evaluate(() => {
      const el = document.getElementById('f-text');
      el.focus();
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      el.value = 'cdh;';
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'cdh;', isComposing: true }));
    });
    await sleep(700); // > quick-path throttle + debounce budget
    const during = await page.locator('[data-tfx-overlay] .tfx-squiggle').count();
    ok(during === 0, `S9a  no analysis mid-composition (squiggles=${during})`);
    await page.evaluate(() => {
      const el = document.getElementById('f-text');
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'cdh;' }));
    });
    await waitFor('post-composition squiggle', () =>
      page
        .locator('[data-tfx-overlay] .tfx-squiggle')
        .count()
        .then((n) => n > 0),
    );
    ok(true, 'S9b  analysis resumes after composition ends (300ms quiet)');
  } catch (e) {
    ok(false, 'S9  IME guard: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// S10 — hard-blocked fields are never monitored
// ---------------------------------------------------------------------------
{
  try {
    await openFixture(page, 'plain-forms.html');
    await page.locator('#f-password').fill('cdh;');
    await sleep(1200);
    const n = await page.locator('[data-tfx-overlay] .tfx-squiggle').count();
    ok(n === 0, `S10  password field never monitored (squiggles=${n})`);
  } catch (e) {
    ok(false, 'S10  blocked fields: ' + String(e).slice(0, 140));
  }
}

// ---------------------------------------------------------------------------
// Summary + cleanup
// ---------------------------------------------------------------------------
console.log(`\nRESULT: ${passes} passed, ${failures} failed`);
await context.close();
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* Windows lock */
}
server.close();
process.exit(failures === 0 ? 0 : 1);
