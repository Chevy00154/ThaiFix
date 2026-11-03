import { afterEach, describe, expect, it, vi } from 'vitest';
import { log, setLogDebugEnabled } from '../../src/shared/log.ts';

afterEach(() => {
  setLogDebugEnabled(false);
  vi.restoreAllMocks();
});

describe('tfx: log sink', () => {
  it('debug output is gated off by default', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    log.debug('quiet', 1);
    expect(spy).not.toHaveBeenCalled();
  });

  it('debug emits with tfx: prefix when diagnose mode is on', () => {
    setLogDebugEnabled(true);
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    log.debug('spell pass tokens', 42);
    expect(spy).toHaveBeenCalledWith('tfx:spell pass tokens 42');
  });

  it('warn/error always emit (static strings only)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    log.warn('careful');
    log.error('failed');
    expect(warn).toHaveBeenCalledWith('tfx:careful');
    expect(err).toHaveBeenCalledWith('tfx:failed');
  });
});
