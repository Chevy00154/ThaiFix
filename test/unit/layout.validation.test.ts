import { describe, expect, it } from 'vitest';
import { convertLayout } from '../../src/engine/layout/converter.ts';
import {
  createEngineValidation,
  createFixtureValidation,
} from '../../src/engine/layout/validation.ts';
import { createSegmenter } from '../../src/engine/dict/segmenter.ts';
import { loadDict, loadEnDict } from '../../src/engine/dict/dict-loader.ts';

// Fixture mirroring the converter's test corpus (task 2.4 stub; real dict: task 3.x)
const v = createFixtureValidation(
  [
    'สวัสดี',
    'ครับ',
    'แก้ว',
    'น้ำ',
    'ปลา',
    'เปลี่ยน',
    'เขียน',
    'รายงาน',
    'ส่ง',
    'ภาษา',
    'ไทย',
    'มี',
    'ดี',
    'ใหม่',
  ],
  ['hello', 'world', 'ok', 'hi', 'the', 'report', 'deadline', 'test', 'chrome', 'google'],
);

describe('createFixtureValidation (stub)', () => {
  it('full coverage = 1.0', () => {
    expect(v.scoreAsThaiWords('สวัสดี')).toBe(1);
    expect(v.scoreAsThaiWords('สวัสดีครับ')).toBe(1);
    expect(v.scoreAsThaiWords('แก้ว')).toBe(1);
  });

  it('partial coverage is a fraction of Thai chars (non-Thai excluded)', () => {
    // สวัสดี(6 known) + ค(unknown, skipped) => 6/7
    expect(v.scoreAsThaiWords('สวัสดีค')).toBeCloseTo(6 / 7, 10);
    // ASCII punctuation is neither covered nor counted
    expect(v.scoreAsThaiWords('สวัสดี!')).toBe(1);
  });

  it('no known words = 0', () => {
    expect(v.scoreAsThaiWords('คัีราว')).toBe(0);
    expect(v.scoreAsThaiWords('เวเกา')).toBe(0);
    expect(v.scoreAsThaiWords('hello')).toBe(0); // non-Thai text scores 0 by definition
  });

  it('isThaiWordSequence', () => {
    expect(v.isThaiWordSequence('สวัสดีครับ')).toBe(true);
    expect(v.isThaiWordSequence('สวัสดีค')).toBe(false);
    expect(v.isThaiWordSequence('')).toBe(false);
    expect(v.isThaiWordSequence('report')).toBe(false);
  });

  it('isEnglishWord is case-insensitive', () => {
    expect(v.isEnglishWord('hello')).toBe(true);
    expect(v.isEnglishWord('HELLO')).toBe(true);
    expect(v.isEnglishWord('cdh')).toBe(false);
  });
});

describe('createEngineValidation — real dictionary (task 3.10)', () => {
  const seg = createSegmenter({ dict: loadDict().map });
  const real = createEngineValidation({ segmenter: seg, enDict: loadEnDict().set });

  it('scores real words at 1.0', () => {
    expect(real.scoreAsThaiWords('แก้ว')).toBe(1);
    expect(real.scoreAsThaiWords('สวัสดีครับ')).toBe(1);
  });

  it('boundary case เวเกา scores exactly 0.6 (เว unknown + เกา known)', () => {
    expect(real.scoreAsThaiWords('เวเกา')).toBeCloseTo(0.6, 10);
  });

  it('isThaiWordSequence / isEnglishWord', () => {
    expect(real.isThaiWordSequence('สวัสดีครับ')).toBe(true);
    expect(real.isThaiWordSequence('เวเกา')).toBe(false);
    expect(real.isEnglishWord('deadline')).toBe(true);
    expect(real.isEnglishWord('cdh')).toBe(false);
  });

  it('L2 converter vectors under REAL validation (DATA §6 L2, errata #4)', () => {
    const ctx = { validation: real };
    // flagship accepts hold with the shipped dictionary
    expect(convertLayout('cdh;', 'qwerty', 'kedmanee', ctx)?.runs[0]?.converted).toBe('แก้ว');
    expect(convertLayout('l;ylfu', 'qwerty', 'kedmanee', ctx)?.runs[0]?.converted).toBe('สวัสดี');
    // ครับวน: ครับ + วน both real → score 1.0 accept (errata #4)
    expect(convertLayout('8iy[;o', 'qwerty', 'kedmanee', ctx)?.runs[0]?.converted).toBe('ครับวน');
    // เวเกา lands exactly at the 0.6 boundary → accept per §2.3 (fixture corpus rejected it)
    expect(convertLayout('g;gdk', 'qwerty', 'kedmanee', ctx)?.runs[0]?.converted).toBe('เวเกา');
    // mixed-language guard: English words need score 1 → rejected
    expect(convertLayout('hello', 'qwerty', 'kedmanee', ctx)).toBeNull();
    expect(convertLayout('ok', 'qwerty', 'kedmanee', ctx)).toBeNull();
  });
});
