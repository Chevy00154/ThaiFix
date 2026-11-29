# Chrome Web Store listing — ThaiFix v1.0 (task 6.9)

> Draft for the 6.10 submission. Copy is TH-first, EN-second. The privacy
> promise is **verbatim** from `PRIVACY.md` / PRD §7 (store-listing rule).
> Assets: `store/screenshots/` (1280×800 ×6), `store/promo/` (440×280 + 1400×560),
> icon 128 from `dist/assets/icons/128.png`.

## Store fields

| Field                        | Value                                                                                                                                                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Name**                     | `ThaiFix — แก้พิมพ์ผิดภาษาไทย`                                                                                                                                                                                                                                                |
| **Category**                 | Productivity (alternative considered: Accessibility — typing-correction is the core job, Productivity matches the store's convention for input/typing tools)                                                                                                                  |
| **Language**                 | Thai (default) + English                                                                                                                                                                                                                                                      |
| **Privacy policy URL**       | `https://github.com/Chevy00154/ThaiFix/blob/main/PRIVACY.md` — live when the repo publishes in task 6.13; the file content is already in-tree                                                                                                                                 |
| **Single-purpose statement** | **TH:** แก้ความผิดพลาดของข้อความไทยที่พิมพ์ในช่องกรอกข้อความ (คีย์บอร์ดเลย์เอาต์เพี้ยนและสะกดผิด) แบบเรียลไทม์ — ประมวลผลในเครื่อง 100% <br> **EN:** Real-time correction of Thai text typed into web fields (shifted keyboard layout + spelling) — processed 100% on-device. |

## Summary (≤132 chars)

**TH:**

```
แก้พิมพ์ผิดไทยทันทีที่พิมพ์ — เลย์เอาต์เพี้ยน (cdh; ➜ แก้ว) และสะกดผิด ทำงานในเครื่อง 100% ไม่มีข้อมูลออกจากเบราว์เซอร์
```

**EN:**

```
Fix Thai typos as you type — shifted layout (cdh; ➜ แก้ว) and spelling. 100% on-device; nothing ever leaves your browser.
```

## Detailed description (TH)

```
ThaiFix แก้พิมพ์ผิดภาษาไทยแบบเรียลไทม์ ในช่องกรอกข้อความทุกเว็บ

พิมพ์ภาษาไทยแล้วคีย์บอร์ดยังล็อกเป็นอังกฤษ?  "cdh;" กลายเป็น "แก้ว" ในพริบตา
สะกดผิด?  ThaiFix เสนอคำที่ถูกต้องพร้อมวรรณยุกต์ กด Enter ก็จบ

✨ ฟีเจอร์
• แก้เลย์เอาต์คีย์บอร์ด (Kedmanee + Pattachote) — ตรวจทั้งคำ ไม่แตะตัวเลข/URL
• ตรวจสะกดไทย 25,000 คำ + คำบ่อย พร้อมเสนอคำละ 3 ทางเลือก
• การ์ดคำแนะนำ: ใช้คำนี้ / เพิกเฉย / เพิ่มในพจนานุกรมของคุณ
• คีย์บอร์ดครบ: Enter ใช้คำ · Tab เลื่อนตัวเลือก · Esc ปิด · Alt+Shift+K แก้ทันที
• โหมดมืด/สว่าง/อัตโนมัติ · ปิดได้ทั้งเว็บหรือรายเว็บด้วยคลิกเดียว
• ทำงานกับ contenteditable, iframe, React/Vue controlled input

🔒 ความเป็นส่วนตัว (คำมั่นเดิม ตามตัวอักษร)
ThaiFix ประมวลผลข้อความทั้งหมดภายในเครื่องของคุณ ไม่มีการส่งข้อความ การกดปุ่ม
หรือข้อมูลใดๆ ไปยังเซิร์ฟเวอร์ภายนอก — ตรวจสอบได้จากซอร์สโค้ด
ThaiFix processes everything on your device. No text, keystrokes, or analytics
leave your browser — verifiable in our open-source code.

• ไม่มีเซิร์ฟเวอร์ ไม่มี analytics ไม่มี telemetry
• พจนานุกรมฝังในตัว — ไม่ดาวน์โหลดอะไรเพิ่ม
• ปุ่มรหัสผ่าน/ช่องการชำระเงิน ถูกปิดตาย (ไม่อ่าน ไม่แตะ)

🚫 ข้อจำกัดที่ประกาศตรง ๆ (v1.0)
• Google Docs (canvas editor) ยังไม่รองรับ — ข้อความอยู่บน canvas ไม่ใช่ DOM
• คีย์ W-shift บน Pattachote (คีย์ล็อก W สองบทบาท) ยังแปลงไม่ได้
• Firefox ยังไม่รองรับ (Custom Highlight API ยังไม่ครบ)

โอเพนซอร์ส (MIT): โค้ด พจนานุกรม และใบอนุญาตเปิดหมด — ตรวจได้ทุกไบต์
```

## Detailed description (EN)

```
ThaiFix fixes Thai typos in real time, in every text field on the web.

Typing Thai while your keyboard is still on English? "cdh;" becomes "แก้ว"
instantly. Misspelled? ThaiFix suggests the correct word — tone marks included.

✨ Features
• Keyboard layout fix (Kedmanee + Pattachote) — whole-word checks, digits/URLs untouched
• Thai spell check over a 25,000-word dictionary, up to 3 alternates per fix
• Suggestion card: Apply / Ignore / Add to your dictionary
• Full keyboard map: Enter apply · Tab cycle · Esc dismiss · Alt+Shift+K instant fix
• Dark/Light/Auto theme · global and per-site one-click toggle
• Works with contenteditable, iframes, and React/Vue controlled inputs

🔒 Privacy (verbatim promise)
ThaiFix processes everything on your device. No text, keystrokes, or analytics
leave your browser — verifiable in our open-source code.

• No servers, no analytics, no telemetry
• Dictionary is bundled — nothing is downloaded at runtime
• Password and payment fields are hard-blocked (never read, never touched)

🚫 Honest limitations (v1.0)
• Google Docs (canvas editor) is not supported — text lives on canvas, not DOM
• The Pattachote W-shift key (dual-role lock key) is not converted
• Firefox is not supported yet (Custom Highlight API)

Open source (MIT): code, dictionaries, and licenses are public — auditable to
the byte.
```

## Permission justification (line-by-line, PRD G4)

> **G4 (verbatim):** Minimal permissions. `storage` + content-script injection
> into user-text fields. No `tabs` read of arbitrary page content beyond
> focused editable regions, no `cookies`, no `webRequest`, no `identity`, no
> native messaging. Every permission is justified line-by-line in the Web
> Store listing.

| Permission                                  | Justification                                                                                                                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage` (local)                           | Persists the user's own settings (theme, layout, per-site toggles), their personal dictionary, and fix **counts** — all local, `tfx:`-prefixed keys only. No field text is ever stored (G2/G3).                                                                                             |
| `host_permissions: http://*/*, https://*/*` | The single purpose — fixing Thai in text fields — must work on **every site the user types on** (mail, social, docs, forms). The content script only reads text from the **focused editable element**; password/`new-password`/credit-card fields are hard-blocked in code before any read. |
| `tabs` — **not requested**                  | Not a permission in this build. `chrome.tabs.query({url})` for the badge/relay resolves through the host permissions above; `tabs.sendMessage` and `action.setBadgeText({tabId})` require no `tabs` permission. No tab content other than the focused editable is read.                     |
| Not requested, ever (G4)                    | `cookies`, `webRequest`, `identity`, `nativeMessaging`, `downloads` — none present in the manifest, none needed by the single purpose.                                                                                                                                                      |

## Screenshot captions (assets in store/screenshots/)

| #   | File                   | Caption (TH / EN)                                                                           |
| --- | ---------------------- | ------------------------------------------------------------------------------------------- |
| 1   | `1-card-hero.png`      | พิมพ์ cdh; แล้วกลายเป็น "แก้ว" ทันที — Enter เพื่อใช้คำ / Type cdh; — Enter applies the fix |
| 2   | `2-fixed-toast.png`    | แก้แล้ว — Ctrl+Z เพื่อย้อนเสมอ / Fixed — always undoable with Ctrl+Z                        |
| 3   | `3-dark-mode.png`      | โหมดมืดอัตโนมัติ / Automatic dark mode                                                      |
| 4   | `4-popup-wizard.png`   | เริ่มต้นใน 3 ขั้น — เห็นผลทันที / 3-step first-run — see it work instantly                  |
| 5   | `5-popup-controls.png` | เปิด/ปิดรายเว็บ ธีม เลย์เอาต์ — คลิกเดียว / Per-site toggle, theme, layout — one click      |
| 6   | `6-options-dict.png`   | พจนานุกรมของคุณ + ส่งออกข้อมูลได้ / Your own dictionary + data export                       |

## Promo tiles (assets in store/promo/)

- `promo-small-440x280.png` — dark tile: wordmark, `cdh; ➜ แก้ว` demo, "100% ในเครื่อง"
- `promo-marquee-1400x560.png` — wide tile: same message + the verbatim privacy line

## Store-review notes (for 6.10 responses)

- **Single purpose** is stated above and matches the manifest surface.
- **Remote code:** none — MV3 CSP `connect-src 'self'`, zero runtime network
  calls; machine-verified evidence archived in `.docs/privacy/` (task 6.5).
- **Data-use disclosures:** none — no data collected, transmitted, or sold;
  dictionary is bundled; storage holds settings/counts/user's own words only.
- **Known honest limitations** are in the listing body (Google Docs, W-shift).
