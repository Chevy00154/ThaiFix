import { describe, expect, it } from 'vitest';
import { isMsg, msg } from '../../src/shared/messages.ts';

describe('message envelope', () => {
  it('builds minimal messages', () => {
    expect(msg('GET_SETTINGS')).toEqual({ type: 'GET_SETTINGS' });
  });

  it('round-trips typed payloads', () => {
    const m = msg('SET_SITE_ENABLED', { host: 'example.com', enabled: false });
    expect(isMsg(m)).toBe(true);
    expect(m.payload).toEqual({ host: 'example.com', enabled: false });
  });

  it('rejects non-envelope values', () => {
    expect(isMsg(null)).toBe(false);
    expect(isMsg('GET_SETTINGS')).toBe(false);
    expect(isMsg({ type: 'NOPE' })).toBe(false);
    expect(isMsg({})).toBe(false);
  });
});
