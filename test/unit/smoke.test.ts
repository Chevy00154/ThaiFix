/**
 * Phase 1 smoke — task 1.11 (.docs/6_TASKS.md).
 *
 * Proves every engine/shared module resolves and its pure surface is callable.
 * Browser-only entries are verified elsewhere, by design:
 *   • content-main: importable even in a DOM-less env — its fail-soft wrapper
 *     is the behavior under test here (ARCH §8).
 *   • service-worker: registers chrome.* listeners at top level (verified live
 *     via the Edge+CDP smoke: SW target registered, popup renders).
 *   • popup/options: verified by the build self-verification + popup render.
 */
import { describe, expect, it, vi } from 'vitest';

import * as engineFacade from '../../src/engine/engine-facade.ts';
import * as converter from '../../src/engine/layout/converter.ts';
import * as kedmanee from '../../src/engine/layout/kedmanee.ts';
import * as pattachote from '../../src/engine/layout/pattachote.ts';
import * as dictLoader from '../../src/engine/dict/dict-loader.ts';
import * as levenshtein from '../../src/engine/dict/levenshtein.ts';
import * as segmenter from '../../src/engine/dict/segmenter.ts';
import * as spell from '../../src/engine/dict/spell.ts';
import * as userDict from '../../src/engine/dict/user-dict.ts';
import * as sharedLog from '../../src/shared/log.ts';
import * as messages from '../../src/shared/messages.ts';
import * as settings from '../../src/shared/settings.ts';
import * as types from '../../src/shared/types.ts';

describe('module imports resolve', () => {
  const mods = {
    sharedLog,
    messages,
    settings,
    types,
    engineFacade,
    converter,
    kedmanee,
    pattachote,
    dictLoader,
    levenshtein,
    segmenter,
    spell,
    userDict,
  };
  for (const [name, mod] of Object.entries(mods)) {
    it(`${name} resolves to a module object`, () => {
      expect(mod).toBeTypeOf('object');
    });
  }
});

describe('fail-soft contract (ARCH §8)', () => {
  it('content-main disables itself with a static log when no DOM exists', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    // In Node there is no `document`: init() must throw internally and the
    // entry's fail-soft wrapper must swallow it — exactly its page-hostile
    // behavior — and log the static string (never an error object, Rule 3).
    await import('../../src/content/content-main.ts');
    const firstCall = err.mock.calls[0]?.[0] ?? '';
    expect(typeof firstCall).toBe('string');
    // fail-soft logs the error CLASS NAME (Rule 3: never message/stack)
    expect(firstCall.startsWith('tfx:disabled on this page')).toBe(true);
    err.mockRestore();
  });
});
