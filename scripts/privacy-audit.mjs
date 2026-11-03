// Privacy audit gate — task 1.9 (.docs/6_TASKS.md), spec: 2_ARCHITECTURE.md §9.
//
// Scans the BUILT output (dist/**) for network/eval/HTML-injection constructs.
// This is the belt to ESLint's braces: it catches anything that slipped past
// lint (e.g. minified output, copied data files, config drift) before it can
// reach the Chrome Web Store. Fails the build on ANY hit.
//
// Usage: node scripts/privacy-audit.mjs [distDir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, process.argv[2] ?? 'dist');

// Banned constructs per ARCH §9 / 5_AI_RULES.md Rule 3. `import(` targets
// DYNAMIC imports (static bundles import via `import{`/`import"` forms).
const BANNED = [
  { re: /\bfetch\s*\(/, label: 'fetch()' },
  { re: /\bXMLHttpRequest\b/, label: 'XMLHttpRequest' },
  { re: /\bWebSocket\b/, label: 'WebSocket' },
  { re: /\bEventSource\b/, label: 'EventSource' },
  { re: /\bsendBeacon\s*\(/, label: 'sendBeacon()' },
  { re: /\beval\s*\(/, label: 'eval()' },
  { re: /\bnew\s+Function\s*\(/, label: 'new Function()' },
  { re: /\.innerHTML\s*=/, label: 'innerHTML assignment' },
  { re: /\.outerHTML\s*=/, label: 'outerHTML assignment' },
  { re: /\bdocument\.write\s*\(/, label: 'document.write()' },
  { re: /\bimport\s*\(/, label: 'dynamic import()' },
  { re: /\bnavigator\.sendNativeMessage\b/, label: 'native messaging' },
];

const CODE_EXTS = new Set(['.js', '.mjs', '.html', '.json', '.css']);

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

let files = 0;
const hits = [];

for (const file of walk(distDir)) {
  const rel = relative(root, file);
  if (!CODE_EXTS.has(extname(file))) continue;
  files += 1;
  const text = readFileSync(file, 'utf8');
  for (const { re, label } of BANNED) {
    const m = re.exec(text);
    if (m !== null) {
      const line = text.slice(0, m.index).split('\n').length;
      const ctx = text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ');
      hits.push(`${rel}:${line} — ${label} — …${ctx}…`);
    }
  }
}

// Manifest invariants that belong to the same promise (PRD G4/G1).
const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.json'), 'utf8'));
if (JSON.stringify(manifest.permissions) !== JSON.stringify(['storage'])) {
  hits.push('manifest.json — permissions changed from ["storage"]');
}
if ((manifest.web_accessible_resources ?? []).length !== 0) {
  hits.push('manifest.json — web_accessible_resources is not empty');
}
const csp = manifest.content_security_policy?.extension_pages ?? '';
if (!csp.includes("connect-src 'self'")) {
  hits.push('manifest.json — CSP lost connect-src self restriction');
}

if (hits.length > 0) {
  console.error(`tfx: PRIVACY AUDIT FAILED (${hits.length} hit(s)):`);
  for (const h of hits) console.error('  ' + h);
  process.exit(1);
}
console.log(`tfx: privacy audit PASSED — ${files} files scanned in dist/, 0 banned constructs`);
