import { describe, expect, it } from 'vitest';
import { createFixtureValidation } from '../../src/engine/layout/validation.ts';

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
