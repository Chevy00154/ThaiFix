/**
 * Pattachote (ปัตตะโชติ) layout — alternative TIS-recognized layout (4_DATA_MAPPING.md §2.2).
 *
 * Source of truth: transcribed from Microsoft's Windows KBDTH1 implementation
 * and inventory-confirmed via kbdlayout.info. ⚠ Task 2.6 diffs this table
 * against the official TIS publication before v1.0 sign-off.
 *
 * Known design trait: the number row carries Thai digits UNshifted (๐–๙) with
 * ASCII punctuation on Shift — Pattachote is Thai-first and hostile to Latin
 * digits (numpad only).
 *
 * Non-mappable: the backslash key produces U+F8C7, a Microsoft Private Use
 * Area code point — excluded from the forward table by design, so runs
 * containing `\` fail conversion (4_DATA_MAPPING.md §2.3 rule 5).
 *
 * ⚠ Doc errata note: ั (U+0E31) occupies TWO positions in KBDTH1 — base G and
 * Shift+B (contradicting DATA §2.0's "no char-level ambiguity" claim). The
 * reverse map below gives BASE precedence (ั → G), documented here until the
 * §2.0 errata is applied.
 */

export interface KeyRef {
  /** US-QWERTY character position (the char the key produces in EN layout). */
  key: string;
  shift: boolean;
}

/** Base (unshifted) layer — 46 keys (backslash PUA excluded). */
export const PATTACHOTE_TO_THAI: Readonly<Record<string, string>> = Object.freeze({
  '`': '_',
  '1': '=',
  '2': '\u0E52', // ๒
  '3': '\u0E53', // ๓
  '4': '\u0E54', // ๔
  '5': '\u0E55', // ๕
  '6': '\u0E39', // ู
  '7': '\u0E57', // ๗
  '8': '\u0E58', // ๘
  '9': '\u0E59', // ๙
  '0': '\u0E50', // ๐
  '-': '\u0E51', // ๑
  '=': '\u0E56', // ๖

  q: '\u0E47', // ็
  w: '\u0E15', // ต
  e: '\u0E22', // ย
  r: '\u0E2D', // อ
  t: '\u0E23', // ร
  y: '\u0E48', // ่
  u: '\u0E14', // ด
  i: '\u0E21', // ม
  o: '\u0E27', // ว
  p: '\u0E41', // แ
  '[': '\u0E43', // ใ
  ']': '\u0E0C', // ฌ
  // '\\': U+F8C7 (Microsoft PUA) — non-mappable

  a: '\u0E49', // ้
  s: '\u0E17', // ท
  d: '\u0E07', // ง
  f: '\u0E01', // ก
  g: '\u0E31', // ั
  h: '\u0E35', // ี
  j: '\u0E32', // า
  k: '\u0E19', // น
  l: '\u0E40', // เ
  ';': '\u0E44', // ไ
  "'": '\u0E02', // ข

  z: '\u0E1A', // บ
  x: '\u0E1B', // ป
  c: '\u0E25', // ล
  v: '\u0E2B', // ห
  b: '\u0E34', // ิ
  n: '\u0E04', // ค
  m: '\u0E2A', // ส
  ',': '\u0E30', // ะ
  '.': '\u0E08', // จ
  '/': '\u0E1E', // พ
});

/** Shift layer — 47 keys. */
export const PATTACHOTE_SHIFT_TO_THAI: Readonly<Record<string, string>> = Object.freeze({
  '`': '\u0E3F', // ฿
  '1': '+',
  '2': '"',
  '3': '/',
  '4': ',',
  '5': '?',
  '6': '\u0E38', // ุ
  '7': '_',
  '8': '.',
  '9': '(',
  '0': ')',
  '-': '-',
  '=': '%',

  q: '\u0E4A', // ๊
  w: '\u0E24', // ฤ
  e: '\u0E46', // ๆ
  r: '\u0E0D', // ญ
  t: '\u0E29', // ษ
  y: '\u0E36', // ึ
  u: '\u0E1D', // ฝ
  i: '\u0E0B', // ซ
  o: '\u0E16', // ถ
  p: '\u0E12', // ฒ
  '[': '\u0E2F', // ฯ
  ']': '\u0E26', // ฦ
  '\\': '\u0E4D', // ํ

  a: '\u0E4B', // ๋
  s: '\u0E18', // ธ
  d: '\u0E33', // ำ
  f: '\u0E13', // ณ
  g: '\u0E4C', // ์
  h: '\u0E37', // ื
  j: '\u0E1C', // ผ
  k: '\u0E0A', // ช
  l: '\u0E42', // โ
  ';': '\u0E06', // ฆ
  "'": '\u0E11', // ฑ

  z: '\u0E0E', // ฎ
  x: '\u0E0F', // ฏ
  c: '\u0E10', // ฐ
  v: '\u0E20', // ภ
  b: '\u0E31', // ั  (dual-position char; base G wins in reverse)
  n: '\u0E28', // ศ
  m: '\u0E2E', // ฮ
  ',': '\u0E1F', // ฟ
  '.': '\u0E09', // ฉ
  '/': '\u0E2C', // ฬ
});

function deriveReverse(
  shift: boolean,
  forward: Readonly<Record<string, string>>,
): Map<string, KeyRef> {
  const m = new Map<string, KeyRef>();
  for (const [key, thai] of Object.entries(forward)) m.set(thai, { key, shift });
  return m;
}

/**
 * Thai char → key reference, merged across both layers.
 * Precedence: BASE layer wins — ั resolves to G (unshifted), not Shift+B.
 */
export const PATTACHOTE_FROM_THAI: ReadonlyMap<string, KeyRef> = (() => {
  const shiftOnly = deriveReverse(true, PATTACHOTE_SHIFT_TO_THAI);
  for (const [thai, ref] of deriveReverse(false, PATTACHOTE_TO_THAI)) shiftOnly.set(thai, ref);
  return shiftOnly;
})();
