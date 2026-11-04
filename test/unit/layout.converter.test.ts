import { describe, expect, it } from 'vitest';
import { convertLayout } from '../../src/engine/layout/converter.ts';
import { createFixtureValidation } from '../../src/engine/layout/validation.ts';

// Shared fixture corpus (task 2.4 stub; real dictionaries arrive in Phase 3).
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
    'ใหม่',
    'ฎกว',
  ],
  ['hello', 'world', 'ok', 'hi', 'the', 'report', 'deadline', 'test', 'chrome', 'google'],
);
const K = { layout: 'kedmanee' as const, ctx: { validation: v } };

describe('convertLayout — qwerty→thai (DATA §2.3, §6 L2)', () => {
  it('flagship vectors convert with high confidence', () => {
    const a = convertLayout('cdh;', 'qwerty', 'kedmanee', K.ctx);
    expect(a?.runs).toHaveLength(1);
    expect(a?.runs[0]?.converted).toBe('แก้ว');
    expect(a?.runs[0]?.score).toBe(1);
    expect(a?.runs[0]?.high).toBe(true);

    const b = convertLayout('l;ylfu', 'qwerty', 'kedmanee', K.ctx);
    expect(b?.runs[0]?.converted).toBe('สวัสดี');
    expect(b?.runs[0]?.high).toBe(true);

    const c = convertLayout('l;ylfu8iy[', 'qwerty', 'kedmanee', K.ctx);
    expect(c?.runs[0]?.converted).toBe('สวัสดีครับ');
  });

  it('medium band: 0.6 ≤ score < 0.9 accepts with high=false', () => {
    // สวัสดี(6 known) + ค(unknown) = 6/7 ≈ 0.857
    const m = convertLayout('l;ylfu8', 'qwerty', 'kedmanee', K.ctx);
    expect(m?.runs).toHaveLength(1);
    expect(m?.runs[0]?.score).toBeCloseTo(6 / 7, 10);
    expect(m?.runs[0]?.high).toBe(false);
  });

  it('exact 0.6 boundary accepts (score >= 0.6, not >)', () => {
    // สวัสดี(6) + คคคค(4) = 6/10 = 0.6
    const b = convertLayout('l;ylfu8888', 'qwerty', 'kedmanee', K.ctx);
    expect(b?.runs).toHaveLength(1);
    expect(b?.runs[0]?.score).toBeCloseTo(0.6, 10);
    expect(b?.runs[0]?.high).toBe(false);
  });

  it('rejects below 0.6 coverage', () => {
    // สวัสดี(6) + ค×6 = 6/12 = 0.5
    expect(convertLayout('l;ylfu888888', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('L2 vector 8iy[;o converts to ครับวน (spec errata #4: hand-derived conversion was wrong)', () => {
    // Correct shift-aware tables: 8→ค i→ร y→ั [→บ ;→ว o→น = ครับวน.
    // Fixture covers ครับ (4/6 ≈ 0.667 ≥ 0.6) → accepted per §2.3 scoring.
    const r = convertLayout('8iy[;o', 'qwerty', 'kedmanee', K.ctx);
    expect(r?.runs[0]?.converted).toBe('ครับวน');
    expect(r?.runs[0]?.high).toBe(false);
  });

  it('rejects L2 vector g;gdk → เวเกา (score 0)', () => {
    expect(convertLayout('g;gdk', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('L2 vector vfu → อดี scores 0 with stub → null (DATA §6 L2)', () => {
    // อ=อ? no: v→อ f→ด u→ี = อดี — not a fixture word; stub contract rejects.
    // Real-dict acceptance is deferred to task 3.10 (see errata'd L2 row).
    expect(convertLayout('vfu', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('L2 vector 4hk;Wmp → null: shift-state lives in the produced char (W → ํ)', () => {
    // 4→ภ h→้ k→า ;→ว W→ํ m→ท p→ย — W routes through the SHIFT map (uppercase),
    // so the run cannot become ภาษาไทย; score 0 → reject. Documented limitation.
    expect(convertLayout('4hk;Wmp', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('rejects digit-only and letter-less runs', () => {
    expect(convertLayout('123', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
    expect(convertLayout('!@#', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
    expect(convertLayout('0', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('mixed-language guard: English words need score = 1', () => {
    // 'hello' converts to ้ำหหน (score 0) — rejected by score AND by guard
    expect(convertLayout('hello', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
    // 'ok' → นา, score 0
    expect(convertLayout('ok', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });

  it('uppercase input maps via the shift table (L2 W-vector class)', () => {
    // 'W' → ฎ (shift layer); with 'd;' → กว the run forms fixture word ฎกว
    const r = convertLayout('Wd;', 'qwerty', 'kedmanee', K.ctx);
    expect(r?.runs[0]?.converted).toBe('ฎกว');
    expect(r?.runs[0]?.high).toBe(true);
  });

  it('anchors runs to source ranges and splits on Thai/whitespace', () => {
    const r = convertLayout('ok cdh; สวัสดี', 'qwerty', 'kedmanee', K.ctx);
    expect(r?.runs).toHaveLength(1);
    const run = r?.runs[0];
    expect(run?.start).toBe(3);
    expect(run?.end).toBe(7);
    expect(run?.original).toBe('cdh;');
    expect('ok cdh; สวัสดี'.slice(run?.start ?? 0, run?.end ?? 0)).toBe('cdh;');
  });

  it('layout is honored: same input, different layout, different result', () => {
    // Kedmanee: c d h ; → แก้ว (word) — Pattachote: c d h ; → ลงีไ (no word)
    expect(convertLayout('cdh;', 'qwerty', 'kedmanee', K.ctx)).not.toBeNull();
    expect(convertLayout('cdh;', 'qwerty', 'pattachote', K.ctx)).toBeNull();
  });
});

describe('convertLayout — thai→qwerty', () => {
  it("recovers English typed with Thai IME on ('hello' → ้ำสสน)", () => {
    // Kedmanee: h→้ e→ำ l→ส l→ส o→น — ห is on 's', NOT 'l' (test errata: ้ำหหน was wrong)
    const r = convertLayout('้ำสสน', 'thai', 'kedmanee', K.ctx);
    expect(r?.runs).toHaveLength(1);
    expect(r?.runs[0]?.converted).toBe('hello');
    expect(r?.runs[0]?.high).toBe(true);
  });

  it('valid Thai text is never converted (original-run gate)', () => {
    expect(convertLayout('สวัสดี', 'thai', 'kedmanee', K.ctx)).toBeNull();
    expect(convertLayout('แก้ว', 'thai', 'kedmanee', K.ctx)).toBeNull();
  });

  it('non-English converted output scores 0 → null', () => {
    expect(convertLayout('ๆไำพ', 'thai', 'kedmanee', K.ctx)).toBeNull();
  });
});

describe('convertLayout — general contracts', () => {
  it('returns null for text with no qualifying runs', () => {
    expect(convertLayout('', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
    expect(convertLayout('สวัสดีครับ รายงานส่ง', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
    expect(convertLayout('123 456 7890', 'qwerty', 'kedmanee', K.ctx)).toBeNull();
  });
});
