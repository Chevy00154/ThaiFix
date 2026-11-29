// Task 6.8 — store-ready release zip from dist/ (6_TASKS.md 6B).
//
// Manifest + file sanity, then a deterministic zip: entries sorted by path,
// fixed DOS timestamps (2026-01-01 00:00:00 build epoch), deflate via
// node:zlib (STORED for PNGs), no data descriptors. Same dist bytes → same
// zip bytes → same sha256 (reproducible-build note; verify by re-running).
//
// Output: releases/thaifix-v<version>.zip
// Excluded: dist/src/data/** — the dict/layout/typo JSON+generated.ts files
// are DEV REFERENCE TWINS; every runtime consumer imports the bundled
// .generated.ts (esbuild inlines them), so the store zip ships without them.
import { deflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT_DIR = join(ROOT, 'releases');

// ── Minimal deterministic ZIP writer ────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Fixed build epoch 2026-01-01T00:00:00 (local-time DOS fields)
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

function zipEntries(entries) {
  // entries: [{ name (posix, no leading /), data (Buffer), store (bool) }]
  const local = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.data);
    let method = 8;
    let payload = e.data;
    if (!e.store) {
      const deflated = deflateRawSync(e.data, { level: 9 });
      // STORE when deflate doesn't help (tiny or already-compressed)
      if (deflated.length < e.data.length) payload = deflated;
      else method = 0;
    } else {
      method = 0;
    }
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0, 6); // flags
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(payload.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(0, 28); // extra len
    local.push(lh, name, payload);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); // version made by
    ch.writeUInt16LE(20, 6); // version needed
    ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(payload.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt16LE(0, 30); // extra
    ch.writeUInt16LE(0, 32); // comment
    ch.writeUInt16LE(0, 34); // disk
    ch.writeUInt16LE(0, 36); // internal attrs
    ch.writeUInt32LE(0, 38); // external attrs
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += lh.length + name.length + payload.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...local, ...central, eocd]);
}

// ── Collect + sanity ────────────────────────────────────────────────────────
let failures = 0;
const ok = (cond, label) => {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + label);
  if (!cond) failures += 1;
};

const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
ok(manifest.manifest_version === 3, 'manifest: MV3');
ok(/^\d+\.\d+\.\d+$/.test(manifest.version), `manifest: semver version (${manifest.version})`);
ok(manifest.version === pkg.version, 'manifest version === package.json version');
ok(manifest.version !== '0.0.0' && manifest.version !== '0.0.1', 'manifest: not a dev version');
ok(!('key' in manifest), 'manifest: no packed key field');
ok(
  typeof manifest.content_security_policy?.extension_pages === 'string',
  'manifest: extension_pages CSP present',
);

// icons exist + are real PNGs
for (const size of ['16', '32', '48', '128']) {
  const p = manifest.icons?.[size];
  let good = false;
  if (typeof p === 'string') {
    try {
      const b = readFileSync(join(DIST, p));
      good = b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    } catch {
      good = false;
    }
  }
  ok(good, `manifest: icon ${size} exists and is a valid PNG (${p ?? 'missing'})`);
}

// collect release files: everything in dist EXCEPT dist/src/data/** (dev twins)
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else files.push(p);
  }
}
walk(DIST);
const releaseFiles = files.filter(
  (p) => !relative(DIST, p).replace(/\\/g, '/').startsWith('src/data/'),
);
const excluded = files.length - releaseFiles.length;
ok(excluded === 8, `dev twins excluded from zip (src/data/**: ${excluded} files)`);

// no dev artifacts in the release set
const devPatterns = [/\.map$/, /\.ts$/, /\.md$/, /(^|\/)\./, /test/];
const devLeaks = releaseFiles.filter((p) => devPatterns.some((re) => re.test(relative(DIST, p))));
ok(devLeaks.length === 0, `no dev artifacts in release set (${devLeaks.length} found)`);

// manifest-referenced files all exist in the release set
const manifestRefs = [
  manifest.background?.service_worker,
  ...(manifest.content_scripts?.flatMap((cs) => cs.js ?? []) ?? []),
  manifest.action?.default_popup,
  manifest.options_ui?.page,
  ...Object.values(manifest.icons ?? {}),
  ...(manifest.action?.default_icon ? Object.values(manifest.action.default_icon) : []),
].filter(Boolean);
const relSet = new Set(releaseFiles.map((p) => relative(DIST, p).replace(/\\/g, '/')));
const missing = manifestRefs.filter((r) => !relSet.has(r.replace(/\\/g, '/')));
ok(
  missing.length === 0,
  `all ${manifestRefs.length} manifest refs present in zip set${missing.length ? ' — missing: ' + missing.join(',') : ''}`,
);

if (failures > 0) {
  console.log(`ZIP RESULT: ${failures} sanity failure(s) — no zip written`);
  process.exit(1);
}

// ── Build the zip ───────────────────────────────────────────────────────────
const entries = releaseFiles
  .map((p) => {
    const rel = relative(DIST, p).replace(/\\/g, '/');
    return { name: rel, data: readFileSync(p), store: rel.endsWith('.png') };
  })
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const zip = zipEntries(entries);

mkdirSync(OUT_DIR, { recursive: true });
const outPath = join(OUT_DIR, `thaifix-v${manifest.version}.zip`);
writeFileSync(outPath, zip);
const sha = createHash('sha256').update(zip).digest('hex');
console.log(
  `\nzip written: ${outPath} (${(zip.length / 1024).toFixed(0)} KB, ${entries.length} files)`,
);
console.log(`sha256: ${sha}`);
console.log(
  'reproducible: re-run `node scripts/zip-release.mjs` — bytes must match (fixed epoch 2026-01-01, sorted entries, level-9 deflate)',
);
process.exit(0);
