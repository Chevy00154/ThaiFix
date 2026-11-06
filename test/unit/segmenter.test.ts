import { describe, expect, it } from 'vitest';
import { createSegmenter } from '../../src/engine/dict/segmenter.ts';
import { loadDict } from '../../src/engine/dict/dict-loader.ts';

/**
 * Task 3.5 — segmenter tests against the REAL dictionary (DATA §6 L4 vectors,
 * adapted where the 25k freq-ranked dict differs from the §6 assumptions —
 * e.g. วันศุกร์ is absent but segments into known วัน + ศุกร์).
 */
const dict = loadDict().map;
const seg = createSegmenter({ dict });
const texts = (tokens: ReturnType<typeof seg.segment>): string[] => tokens.map((t) => t.text);
const unknowns = (tokens: ReturnType<typeof seg.segment>): string[] =>
  tokens.filter((t) => !t.known).map((t) => t.text);

describe('L4 golden vectors (real dict)', () => {
  it('segments the travel sentence into known words', () => {
    const tokens = seg.segment('การเดินทางไปเชียงใหม่ของเรา');
    expect(unknowns(tokens)).toEqual([]); // every token dictionary-valid
    expect(tokens.every((t) => t.end - t.start === t.text.length)).toBe(true);
    expect(tokens[0]?.text).toBe('การ');
  });

  it('segments กำหนดส่งรายงาน (§3.5 ำ-normalization lookup)', () => {
    const tokens = seg.segment('กำหนดส่งรายงาน');
    expect(unknowns(tokens)).toEqual([]);
    expect(texts(tokens)).toEqual(['กำหนด', 'ส่ง', 'รายงาน']);
  });

  it('handles embedded ASCII and Thai digits (mixed-language sentence)', () => {
    const tokens = seg.segment('เขียนreportส่ง123');
    expect(texts(tokens)).toEqual(['เขียน', 'report', 'ส่ง', '123']);
    expect(unknowns(tokens)).toEqual([]);
    expect(tokens[1]?.known).toBe(true); // ASCII runs never flag (§4.2)
  });

  it('splits at ๆ boundary (§2.3) and keeps it unflagged', () => {
    const tokens = seg.segment('รายงานๆ');
    expect(texts(tokens)).toEqual(['รายงาน', 'ๆ']);
    expect(unknowns(tokens)).toEqual([]);
  });
});

describe('unknown-span chaining', () => {
  // 'ฏฤฦฮฏ' — rare chars with no dictionary substrings (length-1 entries are
  // excluded from the dict by build, so nothing inside can be known)
  it('chains a garbage Thai run into ONE unknown token (never shatters)', () => {
    const tokens = seg.segment('ฏฤฦฮฏ');
    expect(unknowns(tokens)).toEqual(['ฏฤฦฮฏ']);
    expect(tokens).toHaveLength(1);
  });

  it('mixed known + unknown: only the unknown stretch chains', () => {
    const tokens = seg.segment('สวัสดีฏฤฦฮฏครับ');
    expect(tokens[0]?.text).toBe('สวัสดี');
    expect(tokens[0]?.known).toBe(true);
    expect(unknowns(tokens)).toEqual(['ฏฤฦฮฏ']);
    expect(tokens[tokens.length - 1]?.text).toBe('ครับ');
  });

  it('unknown token offsets anchor into the original text', () => {
    const text = 'xxฏฤฦฮฏyy';
    const tokens = seg.segment(text);
    const unk = tokens.find((t) => !t.known);
    expect(unk?.start).toBe(2);
    expect(unk?.end).toBe(7);
    expect(text.slice(unk?.start ?? 0, unk?.end ?? 0)).toBe('ฏฤฦฮฏ');
  });
});

describe('user dictionary (DATA §3.4)', () => {
  // 'ฏฤฦฮฏ' — verified fully-unknown stand-in for a missing proper noun
  const rare = 'ฏฤฦฮฏ';
  const segWithUser = createSegmenter({ dict, userDict: new Set([rare]) });

  it('flags a missing word without userDict', () => {
    expect(unknowns(seg.segment(rare))).toEqual([rare]);
  });

  it('accepts it once added to userDict', () => {
    const tokens = segWithUser.segment(rare);
    expect(unknowns(tokens)).toEqual([]);
    expect(texts(tokens)).toEqual([rare]);
  });
});

describe('cache (LRU 512)', () => {
  it('caps at 512 and stays correct after eviction', () => {
    const s = createSegmenter({ dict: new Map([['\u0E01\u0E32', 100]]) }); // กา only
    // 600 DISTINCT all-consonant chunks (3 chars, guaranteed unique triples);
    // consonant-only + no vowels ⇒ no 'กา' substring ⇒ every chunk unknown
    const consonant = (n: number): string => String.fromCharCode(0x0e01 + (n % 44));
    for (let i = 0; i < 600; i += 1) {
      const chunk = consonant(i) + consonant(Math.floor(i / 44)) + consonant(Math.floor(i / 1936));
      const tokens = s.segment(chunk);
      expect(tokens.every((t) => !t.known)).toBe(true);
    }
    expect(s.cacheSize).toBeLessThanOrEqual(512);
    // correctness is cache-independent: known words still segment after churn
    expect(texts(s.segment('\u0E01\u0E32'))).toEqual(['\u0E01\u0E32']);
  });

  it('empty text yields no tokens', () => {
    expect(seg.segment('')).toEqual([]);
  });
});
