<div align="center">

# ThaiFix — แก้พิมพ์ผิดภาษาไทย

**แก้เลย์เอาต์คีย์บอร์ดเพี้ยนและคำสะกดผิด ในช่องกรอกข้อความทุกเว็บ แบบเรียลไทม์**
**Real-time Thai typo correction (shifted keyboard layout + spelling) for every text field on the web.**

<img src="assets/demo.svg" alt="cdh; ➜ แก้ว — ThaiFix fixes the layout-shifted word with a suggestion card" width="720"/>

🔒 **ประมวลผลในเครื่อง 100% — ไม่มีข้อความ การกดปุ่ม หรือข้อมูลใดๆ ออกจากเบราว์เซอร์**
🔒 **100% on-device — no text, keystrokes, or analytics ever leave your browser.**

[MIT License](LICENSE) · Chrome MV3 · tests 351 passing · [Privacy policy](PRIVACY.md)

</div>

---

## ทำไมต้อง ThaiFix / Why ThaiFix

พิมพ์ภาษาไทยแล้วคีย์บอร์ดยังล็อกเป็นอังกฤษ — `cdh;` ก็กลายเป็นคำอังกฤษไร้ความหมาย
แทนที่จะเป็น "แก้ว" และภาษาไทยก็ไม่มี spell check เหมือนภาษาอังกฤษ

Typing Thai while your keyboard is still on English turns every word into gibberish
(`cdh;` instead of "แก้ว") — and Thai has never had a real spell checker in the browser.

ThaiFix จับทั้งสองปัญหาพร้อมกัน: ตรวจคำที่ "แปลงกลับ" ได้เป็นคำไทยจริง (เลย์เอาต์เพี้ยน) และ
ตรวจสะกดกับพจนานุกรม 25,000 คำ แล้วเสนอคำที่ถูกต้องในการ์ดเดียว กด Enter ก็จบ

ThaiFix catches both: words that convert back into real Thai (layout shift) and words that
fail the 25,000-word dictionary (spelling) — with one suggestion card, one Enter to fix.

## ฟีเจอร์ / Features

- 🔤 **แก้เลย์เอาต์ / Layout fix** — Kedmanee + Pattachote, ตรวจทั้งคำ ไม่แตะตัวเลข URL หรือโค้ด
- ✅ **ตรวจสะกด / Spell check** — พจนานุกรม 25,000 คำ (PyThaiNLP, CC BY-SA) + คำบ่อย + กฎ 839 ข้อ
- 🎯 **การ์ดคำแนะนำ / Suggestion card** — ใช้คำนี้ · เพิกเฉย · เพิ่มในพจนานุกรมของคุณ + 3 ทางเลือก
- ⌨️ **คีย์บอร์ดครบ / Full keyboard map** — Enter ใช้คำ · Tab เลื่อน · Esc ปิด · `Alt+Shift+K` แก้ทันที
- 🌗 **โหมดมืด/สว่าง/อัตโนมัติ / Dark · Light · Auto** — ตามธีมระบบ
- 🔌 **ทุกชนิดของช่องกรอก / All field kinds** — input, textarea, contenteditable, iframe, React/Vue controlled
- 🚫 **ปิดตาย / Hard-blocked** — ช่องรหัสผ่านและการชำระเงินไม่ถูกอ่านหรือแตะตลอดไป

## ความเป็นส่วนตัว / Privacy (คำมั่นเดิม — verbatim)

> **TH:** ThaiFix ประมวลผลข้อความทั้งหมดภายในเครื่องของคุณ ไม่มีการส่งข้อความ การกดปุ่ม
> หรือข้อมูลใดๆ ไปยังเซิร์ฟเวอร์ภายนอก — ตรวจสอบได้จากซอร์สโค้ด
>
> **EN:** ThaiFix processes everything on your device. No text, keystrokes, or analytics
> leave your browser — verifiable in our open-source code.

- ไม่มีเซิร์ฟเวอร์ ไม่มี analytics ไม่มี telemetry — พจนานุกรมฝังในตัว ไม่ดาวน์โหลดเพิ่ม
- ตรวจสอบย้อนหลังได้: [PRIVACY.md](PRIVACY.md) + หลักฐาน audit แบบทำซ้ำได้ใน [.docs/privacy/](.docs/privacy/)
  (`npm run audit:privacy` + `npm run audit:trail` — บันทึก network capture พิสูจน์ว่า "ไม่มีการเชื่อมต่อออก")

## รองรับ / Support

| Surface                                                 | ThaiFix v1.0                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| Chrome / Edge (Chromium ≥ 110)                          | ✅ เต็มรูปแบบ / full                                          |
| `<input>` `<textarea>` contenteditable iframe React/Vue | ✅ เต็มรูปแบบ / full                                          |
| Kedmanee (TIS 820-2531)                                 | ✅                                                            |
| Pattachote (TIS 820-2538)                               | ✅ (ยกเว้นคีย์ W-shift สองบทบาท / except the dual-role W key) |
| ช่องรหัสผ่าน / password fields                          | ❌ ปิดตาย — ไม่อ่าน ไม่แตะ / never read, never touched        |
| Google Docs (canvas editor)                             | ❌ v1.0 — ข้อความอยู่บน canvas ไม่ใช่ DOM                     |
| Firefox · มือถือ / Firefox · mobile                     | ❌ v1.0                                                       |

## ติดตั้ง / Install

**จาก Chrome Web Store** (กำลังเผยแพร่ / pending review — ลิงก์จะเพิ่มที่นี่เมื่อผ่านรีวิว)

**จากซอร์สโค้ด / from source:**

1. ต้องการ Node.js ≥ 24 (รัน TypeScript ด้วย type-stripping) และ Git
2. `git clone https://github.com/Chevy00154/grammarly-thai-ver && cd grammarly-thai-ver`
3. `npm ci && npm run build`
4. เปิด `chrome://extensions` → เปิด **Developer mode** → **Load unpacked** → เลือกโฟลเดอร์ `dist/`

## การพัฒนา / Development

```bash
npm ci                 # ติดตั้ง dev dependencies (zero runtime deps — หลักการของโปรเจกต์)
npm run build          # สร้าง dist/ (esbuild)
npm test               # unit tests (351 tests)
npm run test:integration  # E2E matrix บน Chromium จริง (30 assertions)
npm run lint           # eslint + prettier
npm run audit:privacy  # สแกน dist หาโครงสร้างต้องห้าม (fetch/eval/innerHTML …)
npm run audit:trail    # audit ความเป็นส่วนตัวแบบทำซ้ำได้ + เก็บหลักฐาน
npm run bench:perf     # เกณฑ์มาตรฐานชั้น engine (ARCH §6 budgets)
npm run bench:browser  # เกณฑ์มาตรฐานบนเบราว์เซอร์จริง
```

- **Node 24+** (โปรเจกต์ใช้ TypeScript strict + import แบบมี `.ts` ให้ตัด type ได้โดยตรง)
- **Zero runtime npm dependencies** — โค้ดที่ส่งเป็น bundle เดียวไม่พึ่งแพ็กเกจภายนอก
- เอกสารหลัก (SSOT) ทั้งหมดอยู่ใน [`.docs/`](.docs/) — PRD, สถาปัตยกรรม, UX, แผนข้อมูล, กฎ AI, checklist, post-launch ops

## แผนที่ทาง / Roadmap

สถานะปัจจุบันและแผนถัดไปอยู่ใน [`.docs/6_TASKS.md`](.docs/6_TASKS.md) (checklist หลัก — อัปเดตทุก task)
และขอบเขตที่ **จงใจไม่ทำใน v1.0** พร้อมเงื่อนไขการกลับมาทำ อยู่ใน
[PRD §6 "Out of Scope"](https://github.com/Chevy00154/grammarly-thai-ver/blob/main/.docs/1_PRD.md):
การเขียนใหม่ด้วย LLM แบบ bring-your-own-key (v2, opt-in) · dictionary sync ผ่าน
`chrome.storage.sync` (v2) · การจัดเรียงประโยคระดับ NLP ลึก (v2+) · Google Docs (v2+ ถ้ามี hook ที่เวิร์ก) ·
โมเดล ML ท้องถิ่นขนาดใหญ่ (v3+) · แอปคีย์บอร์ดมือถือ (v3+) · Manoonchai และเลย์เอาต์อื่น (v1.1, เพิ่มเป็น data-only)

Current status lives in `.docs/6_TASKS.md`; deliberately-out-of-scope items and their revisit
conditions live in PRD §6 — LLM rewriting (v2 opt-in), dictionary sync (v2), deep-NLP sentence
rewriting (v2+), Google Docs (v2+), local ML (v3+), mobile (v3+), more layouts (v1.1 data-only).

## ร่วมพัฒนา / Contributing

ยินดีทุก PR และ issue! เริ่มจาก [`.docs/6_TASKS.md`](.docs/6_TASKS.md) (roadmap ที่อัปเดตตลอด)
และ [`.docs/5_AI_RULES.md`](.docs/5_AI_RULES.md) (กฎเหล็ก: isolation, zero-dep, privacy, workflow)
ข้อบกพร่องที่พบจากการใช้จริง แจ้งได้ที่ GitHub Issues — คำอธิบาย + ขั้นตอน reproduce พอ

PRs and issues welcome. Start from the roadmap (`.docs/6_TASKS.md`) and the hard rules
(`.docs/5_AI_RULES.md`). Real-usage bugs: GitHub Issues with repro steps is plenty.

## สัญญาอนุญาต / License

[MIT](LICENSE) — โค้ด · พจนานุกรม (PyThaiNLP CC BY-SA 4.0, Phupha CC0, Norvig big.txt PD) · รายละเอียดสิทธิ์ใน [PRIVACY.md](PRIVACY.md)
