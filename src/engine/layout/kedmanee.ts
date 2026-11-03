/**
 * Kedmanee (เกษมณี) layout — TIS 820-2531, rev. TIS 820-2538 (4_DATA_MAPPING.md §2.1).
 *
 * Source of truth: transcribed from Microsoft's Windows KBDTH0 implementation
 * and cross-checked against the canonical TIS layout (Q row = ๆไำพะัีรนยบลฃ,
 * Thai digits on the Shift layer). Task 2.6 diffs Pattachote against the TIS
 * publication; Kedmanee matched canonical on sight.
 *
 * Forward maps: ASCII char produced on a US-QWERTY key → Thai char intended.
 * Reverse maps: Thai char → its key + shift layer, derived once at module load.
 *
 * Non-mappable: Shift+\ has no assigned character in KBDTH0 — it is absent
 * from the shifted table by design, so runs containing it fail conversion
 * (4_DATA_MAPPING.md §2.3 rule 5).
 */

export interface KeyRef {
  /** US-QWERTY character position (the char the key produces in EN layout). */
  key: string;
  shift: boolean;
}

/** Base (unshifted) layer — 47 keys. */
export const KEDMANEE_TO_THAI: Readonly<Record<string, string>> = Object.freeze({
  '`': '_',
  '1': '\u0E45', // ๅ
  '2': '/',
  '3': '-',
  '4': '\u0E20', // ภ
  '5': '\u0E16', // ถ
  '6': '\u0E38', // ุ
  '7': '\u0E36', // ึ
  '8': '\u0E04', // ค
  '9': '\u0E15', // ต
  '0': '\u0E08', // จ
  '-': '\u0E02', // ข
  '=': '\u0E0A', // ช

  q: '\u0E46', // ๆ
  w: '\u0E44', // ไ
  e: '\u0E33', // ำ
  r: '\u0E1E', // พ
  t: '\u0E30', // ะ
  y: '\u0E31', // ั
  u: '\u0E35', // ี
  i: '\u0E23', // ร
  o: '\u0E19', // น
  p: '\u0E22', // ย
  '[': '\u0E1A', // บ
  ']': '\u0E25', // ล
  '\\': '\u0E03', // ฃ

  a: '\u0E1F', // ฟ
  s: '\u0E2B', // ห
  d: '\u0E01', // ก
  f: '\u0E14', // ด
  g: '\u0E40', // เ
  h: '\u0E49', // ้
  j: '\u0E48', // ่
  k: '\u0E32', // า
  l: '\u0E2A', // ส
  ';': '\u0E27', // ว
  "'": '\u0E07', // ง

  z: '\u0E1C', // ผ
  x: '\u0E1B', // ป
  c: '\u0E41', // แ
  v: '\u0E2D', // อ
  b: '\u0E34', // ิ
  n: '\u0E37', // ื
  m: '\u0E17', // ท
  ',': '\u0E21', // ม
  '.': '\u0E43', // ใ
  '/': '\u0E1D', // ฝ
});

/** Shift layer — 46 keys (Shift+\ unassigned). */
export const KEDMANEE_SHIFT_TO_THAI: Readonly<Record<string, string>> = Object.freeze({
  '`': '%',
  '1': '+',
  '2': '\u0E51', // ๑
  '3': '\u0E52', // ๒
  '4': '\u0E53', // ๓
  '5': '\u0E54', // ๔
  '6': '\u0E39', // ู
  '7': '\u0E3F', // ฿
  '8': '\u0E55', // ๕
  '9': '\u0E56', // ๖
  '0': '\u0E57', // ๗
  '-': '\u0E58', // ๘
  '=': '\u0E59', // ๙

  q: '"',
  w: '\u0E0E', // ฎ
  e: '\u0E11', // ฑ
  r: '\u0E18', // ธ
  t: '\u0E4D', // ํ
  y: '\u0E4A', // ๊
  u: '\u0E13', // ณ
  i: '\u0E2F', // ฯ
  o: '\u0E0D', // ญ
  p: '\u0E10', // ฐ
  '[': ',',
  ']': '\u0E05', // ฅ
  // '\\': no shifted character in KBDTH0

  a: '\u0E24', // ฤ
  s: '\u0E06', // ฆ
  d: '\u0E0F', // ฏ
  f: '\u0E42', // โ
  g: '\u0E0C', // ฌ
  h: '\u0E47', // ็
  j: '\u0E4B', // ๋
  k: '\u0E29', // ษ
  l: '\u0E28', // ศ
  ';': '\u0E0B', // ซ
  "'": '.',

  z: '(',
  x: ')',
  c: '\u0E09', // ฉ
  v: '\u0E2E', // ฮ
  b: '\u0E3A', // ฺ
  n: '\u0E4C', // ์
  m: '?',
  ',': '\u0E12', // ฒ
  '.': '\u0E2C', // ฬ
  '/': '\u0E26', // ฦ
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
 * Precedence: BASE layer wins over SHIFT on the (single) duplicated char —
 * Kedmanee has no duplicates; the merge rule exists for Pattachote parity
 * (see pattachote.ts).
 */
export const KEDMANEE_FROM_THAI: ReadonlyMap<string, KeyRef> = (() => {
  const shiftOnly = deriveReverse(true, KEDMANEE_SHIFT_TO_THAI);
  for (const [thai, ref] of deriveReverse(false, KEDMANEE_TO_THAI)) shiftOnly.set(thai, ref);
  return shiftOnly;
})();
