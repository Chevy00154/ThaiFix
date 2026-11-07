// Build pipeline for ThaiFix — task 1.4 (.docs/6_TASKS.md).
//
//   node esbuild.config.mjs          production build → dist/ (+ self-verification)
//   node esbuild.config.mjs --watch  dev watch mode (dist/ stays load-unpacked ready)
//
// dist/ mirrors the manifest's relative paths exactly (manifest.json, assets/**,
// _locales/**, src/**) so the unpacked-extension root is dist/ itself
// (2_ARCHITECTURE.md §3, §9 — ADR-5: esbuild, zero runtime deps).
//
// - Two esbuild invocations: IIFE for the content script + extension pages
//   (content scripts cannot be ES modules), ESM for the service worker
//   (manifest background.type === 'module').
// - Static assets are copied by an onStart plugin so watch rebuilds refresh them.
// - Production builds verify themselves: every manifest-referenced path must
//   exist in dist/, and no output may retain imports (self-contained bundles —
//   Privacy G1 / no remote code).
import { build, context } from 'esbuild';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = process.cwd();
const DIST = join(ROOT, 'dist');
const isWatch = process.argv.includes('--watch');
const isDev = isWatch;

const COPY_DIRS = [
  ['_locales', 'dist/_locales'],
  ['assets', 'dist/assets'],
  ['src/data', 'dist/src/data'],
];
const COPY_FILES = [
  ['manifest.json', 'dist/manifest.json'],
  ['src/popup/popup.html', 'dist/src/popup/popup.html'],
  ['src/popup/popup.css', 'dist/src/popup/popup.css'],
  ['src/options/options.html', 'dist/src/options/options.html'],
  ['src/options/options.css', 'dist/src/options/options.css'],
];

const copyStatic = {
  name: 'tfx-copy-static',
  setup(b) {
    b.onStart(() => {
      for (const [src, dest] of COPY_DIRS)
        cpSync(join(ROOT, src), join(ROOT, dest), { recursive: true });
      for (const [src, dest] of COPY_FILES) {
        mkdirSync(dirname(join(ROOT, dest)), { recursive: true });
        copyFileSync(join(ROOT, src), join(ROOT, dest));
      }
    });
  },
};

const common = {
  bundle: true,
  metafile: true,
  absWorkingDir: ROOT,
  outdir: 'dist',
  outbase: '.', // outputs mirror input paths from repo root: src/x.ts → dist/src/x.js
  target: 'chrome110',
  sourcemap: isDev ? 'inline' : false,
  minify: !isDev,
  define: { 'process.env.NODE_ENV': JSON.stringify(isDev ? 'development' : 'production') },
  // Shadow-root styles import as strings (overlay-host inlines them) — the
  // CSS must never become a page-loadable <link> (PRD G1, UX §4.1).
  loader: { '.css': 'text' },
  logLevel: 'info',
  plugins: [copyStatic],
};

const builds = [
  {
    ...common,
    format: 'iife',
    entryPoints: ['src/content/content-main.ts', 'src/popup/popup.ts', 'src/options/options.ts'],
  },
  {
    ...common,
    format: 'esm',
    entryPoints: ['src/background/service-worker.ts'],
  },
];

function verifyDist(results) {
  let failed = 0;
  const fail = (msg) => {
    console.error('tfx: FAIL — ' + msg);
    failed += 1;
  };

  const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
  const refs = new Set([`_locales/${manifest.default_locale}/messages.json`]);
  for (const size of Object.keys(manifest.icons ?? {})) refs.add(manifest.icons[size]);
  for (const size of Object.keys(manifest.action?.default_icon ?? {}))
    refs.add(manifest.action.default_icon[size]);
  if (manifest.action?.default_popup) refs.add(manifest.action.default_popup);
  if (manifest.options_ui?.page) refs.add(manifest.options_ui.page);
  if (manifest.background?.service_worker) refs.add(manifest.background.service_worker);
  for (const cs of manifest.content_scripts ?? []) for (const js of cs.js ?? []) refs.add(js);

  for (const ref of refs)
    if (!existsSync(join(DIST, ref))) fail(`manifest ref missing in dist/: ${ref}`);

  let outputs = 0;
  for (const r of results) {
    for (const [out, meta] of Object.entries(r.metafile.outputs)) {
      outputs += 1;
      if ((meta.imports ?? []).length > 0) {
        fail(
          `output not self-contained: ${out} imports ${meta.imports.map((i) => i.path).join(', ')}`,
        );
      }
    }
  }
  if (failed > 0) {
    console.error(`tfx: dist verification FAILED (${failed} issue(s))`);
    process.exit(1);
  }
  console.log(
    `tfx: dist verified — ${refs.size} manifest refs present, ${outputs} outputs, all self-contained`,
  );
}

if (isWatch) {
  const ctxs = [];
  for (const opts of builds) ctxs.push(await context(opts));
  await Promise.all(ctxs.map((c) => c.watch()));
  console.log('tfx: watch mode — dist/ is load-unpacked ready; Ctrl+C to stop');
} else {
  rmSync(DIST, { recursive: true, force: true });
  const results = [];
  for (const opts of builds) results.push(await build(opts));
  verifyDist(results);
}
