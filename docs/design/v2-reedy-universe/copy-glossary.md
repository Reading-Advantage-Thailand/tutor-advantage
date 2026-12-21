# Tutor Advantage 2.0 — Thai-First UX Microcopy Glossary

Companion specs: [PRODUCT.md](../../../PRODUCT.md) · [flows.md](flows.md) · Design System `DESIGN.md`

---

## 1. Core Microcopy Rules

1. **3-Second Comprehension Rule**: A 7–15-year-old child (or a busy parent glancing inside LINE) must understand *what this screen is* and *what to tap next* within 3 seconds. One fact per slot, max 12–16 words per kid-facing sentence.
2. **Active Verb + Object**: Buttons name the concrete outcome (`เข้าห้องเรียนเลย`, `เริ่มอ่านบทเรียน`, `ชำระเงิน ฿3,000`, `บันทึกว่าสอนแล้ว`, `อนุมัติเอกสาร`). Never use vague `ตกลง`, `ยืนยัน`, `Submit`, or `OK` on consequential or destructive buttons.
3. **Say Each Idea Once**: If a heading names the state (`ยังไม่มีคลาสเรียน`), helper text must add *the next step or value*, never paraphrase the heading.
4. **Zero Internal Jargon for Families**: Never expose `cycleId`, `EnrollmentPackage`, `PaymentIntent`, `webhook`, `satang`, `JWT`, `grant`, `401`, or `Settlement` to students, parents, or tutors. Show copyable short reference IDs only inside support/profile/admin contexts.
5. **Voice & Politeness Register Matrix**:

| App / Speaker | Register & Tone | Sentence Ending | Rules |
| --- | --- | --- | --- |
| **Student UI & Storytime** | Warm, playful, reassuring older-buddy | `นะ`, `ได้เลย`, `ไหม` (no heavy formal `กรุณา/ข้าพเจ้า` except PDPA legal) | Short everyday words Thai primary students know; zero blame |
| **Reedy Mascot** | Factual, encouraging cat companion | **UI bubbles**: gender-neutral friendly (`นะ`, `กันนะ`, `ไหม`). **Live AI Voice**: always warm `ค่ะ` (never `ครับ/ค่ะ` slash) | Always driven by real data; never fake praise or guilt |
| **Parent Corner & Checkout** | Clear, calm, trustworthy | Polite neutral (`สามารถ`, `กรุณา` only where action is required) | State exact baht totals, Omise security, and PDPA reasons plainly |
| **Tutor PWA** | Capable, respectful, practical colleague | Polite `คุณ` / neutral active verbs | Fast scanning; numbers in baht with clear tax/period notes |
| **Admin Console** | Crisp, neutral, auditable operator | Concise imperative / noun phrases | Exact counts, ICT timestamps, monetary amounts, mandatory reason prompts |

---

## 2. Thai Typography & Authored Line Break Rules

- **Authored breaks on static headlines & short labels**: Wrap meaningful Thai phrases in `white-space: nowrap` spans or explicit `<br>` so browsers never break mid-word (e.g., `ไว้ / วางใจ` or `ทีม / งาน` or `ลอง / ฝึกพูด`).
  - Landing headline: `เรียนภาษาอังกฤษ` / `กับติวเตอร์` / `ที่คุณไว้วางใจ`
  - Trust line: `ชำระเงินผ่าน PromptPay` + space + `หรือบัตร โดย Omise`
  - Reveal banner: `ถูกต้อง!` / `ทำได้ดีมาก`
  - Quick-action two-line labels (verified at 320px): `แชท` / `ติวเตอร์`, `ตาราง` / `เรียน`, `ประวัติ` / `การเรียน`, `ประวัติ` / `การชำระ`
- **Templated sentences**: Keep fixed Thai phrases whole; let only dynamic variables (`{className}`, `{studentName}`) wrap:
  - `ไปเรียน` `{className}` `ต่อกันนะ`
- **Dynamic headings**: Use `text-wrap: balance`; test every card header at `320px` with longest real class names and stacked Thai diacritics (e.g., `ปุณณ์ชนิดา`).
- **Forbidden Thai styling**: Never apply `letter-spacing`, `text-transform: uppercase`, or `italic` on Thai glyphs.
- **Line-height & minimum size**: Thai body `line-height >= 1.6`, display `>= 1.3` (prevents stacked vowel/tone clipping), minimum font size `12px`.
- **Numbers & dates**:
  - Aligning/ticking numbers (scores, timers, prices in lists, table cells, counts) use reading face + `tabular-nums`.
  - All timestamps render in **Asia/Bangkok (ICT, UTC+7)**. Thai formal/document dates use Buddhist Era (`พ.ศ.`, e.g., `21 ธ.ค. 2569`).
  - Money uses `฿` prefix with commas and no slash-zero fonts (e.g., `฿3,000` on student/marketing hero; `฿3,000.00` in Tutor earnings lists and Admin tables).
- **English learning content**: Wrap English article titles, passages, Storytime phonics/words, and mini-game titles with `lang="en"`.

---

## 3. Exact Navigation Labels (All 4 Apps)

### 3.1 Student LIFF (`apps/student-liff`) — 4 Bottom Tabs
| Slot | Exact Label | Route | Aria / Context | Replaces v1 Label |
| --- | --- | --- | --- | --- |
| Tab 1 | `เรียน` | `/dashboard` | `เรียน · หน้าหลักเส้นทางการเรียนรู้` | `หน้าหลัก` |
| Tab 2 | `ฝึกฝน` | `/practice` **(new)** | `ฝึกฝน · ฝึกพูด นิทาน และเกมทบทวน` | Replaces tab slot of `ความก้าวหน้า` (`/progress` preserved!) |
| Tab 3 | `คลาส & แชท` | `/classes` | `คลาสและแชท · คลาสเรียนและข้อความจากครู` | `คลาสเรียน` (now also surfaces `/chat`) |
| Tab 4 | `ฉัน` | `/profile` | `ฉัน · ถ้วยรางวัลและมุมผู้ปกครอง` | `โปรไฟล์` |

**Parent Corner sub-labels inside `/profile`**: `ความก้าวหน้าและเวลาเรียน` (`/progress`), `ตารางเรียน` (`/schedule`), `ประวัติการชำระเงินและใบเสร็จ` (`/payment/history`), `ข้อมูลผู้ปกครอง` (`/guardian`), `การยินยอมข้อมูล (PDPA)` (`/consent`), `คำร้องและแจ้งปัญหา` (`/support`), `ติดต่อทีมงาน` (LINE OA).

### 3.2 Storytime Workspace (`apps/storytime`) — Unified Return Bar & Activities
| Element | Thai (`th`) | English (`en`) |
| --- | --- | --- |
| Back to class | `กลับไปยังคลาส Tutor` | `Return to Tutor class` |
| Week selector prefix | `สัปดาห์ที่ {week}` | `Week {week}` |
| Review week | `สัปดาห์ทบทวน` / `ทบทวนหน่วยที่ 1` | `Review Week` / `Unit 1 review` |
| Part: `book` | `ฟังนิทาน` | `Read-Along` |
| Part: `decodable` | `ฝึกผสมเสียง` | `Phonics` |
| Part: `song` | `ร้องเพลง` | `Song` |
| Choose another part | `เลือกกิจกรรมอื่น` | `Choose another activity` |

### 3.3 Tutor PWA (`apps/tutor-pwa`) — 4 Mobile Tabs + Drawer / SideNav
| Mobile Slot | Exact Label | Rail Label (88px) | Route | Desktop Group |
| --- | --- | --- | --- | --- |
| Tab 1 | `วันนี้` | `วันนี้` | `/dashboard` | `การสอน` (replaces `ภาพรวม`) |
| Tab 2 | `คลาสเรียน` | `คลาสเรียน` | `/dashboard/classes` | `การสอน` |
| Tab 3 | `รายได้` | `รายได้` | `/dashboard/earnings` | `ธุรกิจ` (promoted to Tab 3!) |
| Tab 4 | `ข้อความ` | `ข้อความ` | `/dashboard/chat` | `การสอน` |
| Drawer item | `ตารางสอน` | `ตารางสอน` | `/dashboard/schedule` | `การสอน` |
| Drawer item | `ลองสอน Demo` | `ลองสอน` | `/dashboard/demo` | `การสอน` |
| Drawer item | `เครือข่าย` | `เครือข่าย` | `/dashboard/network` | `ธุรกิจ` |
| Drawer item | `ผลงาน` | `ผลงาน` | `/dashboard/performance` | `ธุรกิจ` |
| Drawer item | `คำร้อง/ติดต่อทีมงาน` | `คำร้อง` | `/dashboard/support` | `บัญชี` |
| Drawer item | `ตั้งค่า` | `ตั้งค่า` | `/dashboard/settings` | `บัญชี` |
| Mobile 5th slot | `โปรไฟล์` | — | Opens Profile/Settings Drawer | — |

### 3.4 Admin Console (`apps/admin-console`) — SideNav & TopBar
Keep exact established canonical labels from `apps/admin-console/src/locales/th/shell.ts` — add only `ค้นหาด่วน · ⌘K` for the new Command Palette trigger:
- **การเงิน**: `ภาพรวม` (`/`), `ตรวจสอบการชำระเงิน` (`/reconciliation`), `รอบจ่ายเงินครู` (`/settlements`), `ปรับปรุงยอด` (`/adjustments`), `ประวัติกิจกรรม` (`/audit`)
- **งานปฏิบัติการ**: `รายการผิดปกติ` (`/operations/exceptions`), `ความเสี่ยงและทุจริต` (`/fraud`), `คำร้องจากผู้ใช้` (`/support/tickets`)
- **ผู้ใช้และความเสี่ยง**: `ผู้ใช้งาน` (`/users`), `คูปองชั่วโมงสอน` (`/coupons`), `คลาสเรียน` (`/classes`), `โค้ดส่วนลดคลาส` (`/discount-codes`), `การฝึกเสียงกับรีดี้` (`/voice-operations`)
- **ตั้งค่า**: `สิทธิ์ผู้ดูแล` (`/settings/roles`), `คู่มือระบบ` (`/docs`)
- **Quick Jump Trigger**: `ค้นหาด่วน` (`⌘K` / `Ctrl+K`)

---

## 4. Status Words Standard (`Color + Dot/Icon + Thai Word`)

**Absolute Rule**: Never convey status by color alone. Every badge/chip/indicator pairs a semantic tone with a dot or Lucide icon **and** the exact Thai word below.

| Domain | System State | Semantic Tone | Icon / Dot | Exact Thai Word |
| --- | --- | --- | --- | --- |
| **Lesson / Path** | Completed | `success` | `check` | `ผ่านแล้ว` |
| | Current / Ready | `brand` | `play` / dot | `บทปัจจุบัน` |
| | Locked | `neutral` | `lock` | `รอปลดล็อก` |
| **Live Lesson** | Tutor live now | `danger` | live dot | `ครูกำลังสอนอยู่` |
| | MCQ Right | `success` | `check-circle` | `ถูกต้อง` |
| | MCQ Wrong (kid-facing) | `neutral` (**never red!**) | `circle-x` | `ยังไม่ถูก` |
| **Class Status** | Open (`OPEN`) | `success` | dot | `เปิดรับสมัคร` (Admin) / `รับสมัครอยู่` (Tutor) |
| | Full (`FULL`) | `warning` | dot | `เต็มแล้ว` |
| | Closed / Ended | `neutral` | dot | `ปิดแล้ว` |
| | Setup required | `info` | `wrench` / dot | `รอตั้งค่าคลาส` |
| **Enrollment / Payment** | Active (`ACTIVE`) | `success` | dot | `ใช้งานอยู่` |
| | Pending payment | `warning` | dot | `รอชำระเงิน` |
| | Paid (`SUCCESS`) | `success` | `check` / dot | `ชำระแล้ว` |
| | Refunded | `neutral` | dot | `คืนเงินแล้ว` |
| | Failed | `danger` | `alert-circle` | `ชำระไม่สำเร็จ` |
| **Attendance** | `PRESENT` | `success` | `check` | `มา` |
| | `LATE` | `warning` | `clock` | `สาย` |
| | `ABSENT` | `neutral`/`danger` | `minus` | `ขาด` |
| **Storytime** | Activity done | `success` | `check` | `ทำแล้ว` / `ครบแล้ว` |
| | Current week | `brand` | dot | `สัปดาห์นี้` |
| | Unpublished / locked | `neutral` | `lock` | `ยังไม่เปิด` |
| | Day taught | `success` | `check` | `สอนแล้ว` |
| **KYC / Docs** | `UNVERIFIED` | `neutral` | dot | `ยังไม่ส่ง` |
| | `REVIEW` | `info` | dot | `รอตรวจ` |
| | `VERIFIED` | `success` | `check` | `ผ่าน` |
| | `REJECTED` | `danger` | `alert-circle` | `ไม่ผ่าน` |
| **Settlement / Payout** | Pending approval | `warning` | dot | `รออนุมัติ` |
| | Transfer created (`CREATED`) | `info` | dot | `สร้างคำสั่งโอนแล้ว` |
| | Transferred | `success` | `check` | `โอนแล้ว` |
| | Transfer failed | `danger` | `alert-circle` | `โอนไม่สำเร็จ` |
| **Support Ticket** | `OPEN` | `info` | dot | `รอทีมงาน` |
| | `IN_PROGRESS` | `warning` | dot | `กำลังดำเนินการ` |
| | `WAITING_ON_REQUESTER` | `warning` | `message-circle` | `รอข้อมูลจากคุณ` |
| | `RESOLVED` | `success` | `check` | `ปิดแล้ว` |
| **Voice Ops (Admin)** | Rate `< 5%` | `success` | dot | `ปกติ` |
| | Rate `5%–15%` | `warning` | dot | `เฝ้าระวัง` |
| | Rate `>= 15%` / safety stop | `danger` | `alert-triangle` | `สูง` / `หยุดเพื่อความปลอดภัย` |
| **Queue Empty (Admin)** | 0 pending | `success` | `check` | `ไม่มีงานค้าง` |

---

## 5. Reedy Factual Dialogue Templates

**Rules**:
- At most **one** Reedy per screen.
- Every line states a **real fact from data** (class name, live status, completed count, remaining seconds, actual rank) — never generic empty cheerleading.
- Do not repeat the same line across hero + card on one screen.

| Screen / Trigger | Mood (`ReedyMini` / Voice) | Exact Thai Template | Fallback When Field Missing |
| --- | --- | --- | --- |
| Student Home — live class | `happy` | `ครูกำลังสอนอยู่` | — |
| Student Home — next scheduled session | `happy` | `ไปเรียน` `{className}` `ต่อกันนะ` | `ยังไม่มีคาบถัดไป ลองฝึกพูดกับรีดี้ไหม` |
| Student Home — Storytime week in progress | `happy` | `สัปดาห์นี้เหลืออีก {n} กิจกรรม` | `ไปดูเรื่องสัปดาห์นี้กันนะ` |
| Student Home — no enrollments (empty card) | `calm` | `ยังไม่มีคลาสที่ลงทะเบียน` | Sub: `เลือกคลาสเรียนที่ชอบเพื่อเริ่มผจญภัยได้เลย` |
| Adventure Path — locked node tapped | `calm` | `เรียนบทที่ {prevNo} ให้จบก่อนนะ` | `เรียนบทก่อนหน้าให้จบก่อนนะ` |
| Checkout Success / Book Complete | `cheer` | `ยินดีต้อนรับสู่ {className}` / `เรียนจบ {bookTitle} แล้ว` | `พร้อมเริ่มบทแรกกันเลย` |
| Live Lesson — waiting for teacher | `calm` | `รอคุณครูไปขั้นถัดไป` | — |
| Live Lesson — MCQ correct | `cheer` | `ถูกต้อง!` / `ตอบเร็วเป็นอันดับ {rank} ของห้อง` | `ถูกต้อง!` / `ทำได้ดีมาก` |
| Live Lesson — MCQ wrong | `calm` | `ยังไม่ถูก ไม่เป็นไรนะ` + `คำตอบคือ {letter}` | `ยังไม่ถูก ไม่เป็นไรนะ` |
| Live Lesson — wrap-up podium | `cheer` | `เก่งมาก! คุณอันดับ {rank}` | `เรียนจบคาบแล้ว เยี่ยมมาก` |
| Voice Practice — idle / ready | `idle` | `รีดี้พร้อมฝึกกับคุณ` | — |
| Voice Practice — reading offer | `reassuring` | `จำไม่ได้ก็ไม่เป็นไร เปิดบทความอ่านไปกับรีดี้ไหม` | — |
| Voice Practice — mic not allowed | `oops` | `ยังไม่ได้อนุญาตไมโครโฟน เปิดสิทธิ์ใน LINE แล้วลองใหม่นะ` | — |
| Practice Hub — quiet week | `calm` | `สัปดาห์นี้เริ่มจาก 1 กิจกรรมสั้นๆ ได้เลย` | — |
| Progress / Trophy Shelf — empty | `sleepy` | `ยังไม่มีรางวัล รีดี้รอฉลองชิ้นแรกอยู่นะ` | — |
| Load Error / Offline | `oops` | `อุ๊ย! โหลดข้อมูลไม่สำเร็จ` | Sub: `ไม่ต้องกังวลนะ กด "ลองอีกครั้ง" ได้เลย` |
| Not Found / Broken Legacy QR | `oops` | `ไม่พบหน้าที่เปิดอยู่` | Sub: `ลิงก์อาจเก่าหรือถูกย้าย กลับหน้าหลักหรือแจ้งทีมงานได้เลย` |
| Tutor Empty List (classes/history) | `calm` | `ยังไม่มีคลาสในตอนนี้` | Sub: `สร้างคลาสแรกเพื่อเริ่มรับนักเรียน` |

*(Reminder: Admin Console never shows Reedy.)*

---

## 6. Zero Punitive Copy Rules

| Context | Forbidden Punitive Copy (NEVER USE) | Approved Supportive Copy (USE INSTEAD) |
| --- | --- | --- |
| Wrong quiz answer | `ผิด!` / `ตอบผิด เสียคะแนน` / red error banner | `ยังไม่ถูก ไม่เป็นไรนะ` (neutral tone + check/x icon + correct letter) |
| Streak reset / 0 weeks | `สตรีคขาดแล้ว!` / `คุณไม่ได้เรียนมา 5 วัน` / broken heart | *(Hide streak chip when 0)* · In `/practice`: `สัปดาห์นี้เริ่มจาก 1 กิจกรรมสั้นๆ ได้เลย` |
| Locked lesson | `ล็อก! คุณยังไม่มีสิทธิ์` / `ห้ามเข้า` | `เรียนบทก่อนหน้าให้จบก่อนนะ แล้วบทนี้จะเปิดให้เรียน` |
| Unpaid book / pending checkout | `คุณยังไม่จ่ายเงิน!` / `บัญชีถูกบล็อก` | `ค่าเรียนค้างชำระ — ชำระเงินเพื่อเปิดบทเรียนและเริ่มเรียนได้เลย` |
| Slow Storytime progress | `คุณตามเพื่อนไม่ทัน` / `ช้ากว่ากำหนด 3 สัปดาห์` | `ทำแล้ว {done} จาก {total} กิจกรรม` (factual count only) |
| Voice practice hesitation | `พูดผิด` / `คะแนนต่ำ` | `จำใจความได้ไม่หมดก็ไม่เป็นไร รีดี้จะช่วยค่อยๆ ทวนระหว่างคุย` |
| Save/network failure | `เกิดข้อผิดพลาดร้ายแรง (ERR_500)` | `ยังบันทึกผลไม่ได้ ลองกด "ลองอีกครั้ง" ได้เลย` |
| Payment card failure | `บัตรของคุณถูกปฏิเสธ กรุณาตรวจสอบ` | `ชำระผ่านบัตรยังไม่สำเร็จ ลองอีกครั้งหรือเปลี่ยนเป็น PromptPay ได้เลย` |
| Destructive action confirm | `คุณแน่ใจหรือไม่? [ตกลง] [ยกเลิก]` | `ออกจากระบบใช่ไหม?` / `[ออกจากระบบ]` `[กลับไป]` (names object & consequence) |

---

## 7. Canonical Product Terminology Glossary

Use **one** Thai term per concept across all 4 apps. Do not vary words for literary flair.

| Concept | Canonical Thai Term | Avoid / Deprecated |
| --- | --- | --- |
| Monthly tutor payout cycle | `รอบจ่ายเงิน` | `Settlement`, `รอบเซตเทิลเมนต์` |
| Withholding tax | `หัก ณ ที่จ่าย 3%` / `หัก ณ ที่จ่าย 15%` | `WHT`, `ภาษีหัก` (unqualified) |
| Payout transfer created | `สร้างคำสั่งโอนแล้ว` | `CREATED`, `Initiated` |
| Tuition input unit (Tutor UI) | `บาท` (sends integer satang behind the scenes) | `สตางค์` in UI inputs |
| Student class unit | `คลาสเรียน` (short: `คลาส`) | `ห้อง` (reserve `ห้องเรียนสด` for live session) |
| Workbook lesson | `บทเรียน` (counted: `บท`) | `บทความ` (reserve only when talking about reading text specifically) |
| Teaching slot / Storytime period | `คาบเรียน` / `คาบ` | `เซสชัน` in kid-facing copy |
| Live classroom | `ห้องเรียนสด` | `Interactive Session` |
| Parent / legal guardian | `ผู้ปกครอง` | `Guardian` |
| Support request | `คำร้อง` | `Ticket` in user-facing copy |
| Stars (Safe-V1) | `ดาว` | `XP`, `Gems`, `Coins` |
| Weekly streak (Safe-V1) | `สัปดาห์ต่อเนื่อง` | `Streak`, `สตรีค` |
| Trophy badge (Safe-V1) | `ถ้วยรางวัล` | `Achievement`, `Badge` |
| Adventure learning path | `เส้นทางการเรียนรู้` | `Roadmap`, `Node Graph` |
| Storytime parts | `ฟังนิทาน` / `ฝึกผสมเสียง` / `ร้องเพลง` | `Read-Along` / `Decodable` / `Song` in Thai mode |
| App name (Tutor PWA) | `Tutor Advantage ครูผู้สอน` (home screen: `TA ครูผู้สอน`, fallback `TA ครู`) | `Tutor PWA` |

---

## 8. Quick-Copy PR Review Checklist

Before merging any UI screen across the 4 apps:

- [ ] Can a 7–15-year-old (or parent/tutor) explain the screen's goal and primary button in **3 seconds**?
- [ ] Every status chip, attendance pill, and MCQ result uses **color + icon/dot + exact Thai word** (§4) — zero red on kids' wrong answers.
- [ ] Zero forbidden punitive phrases, zero fake praise, zero leaked backend terms (`cycleId`, `satang`, `Settlement`, `webhook`).
- [ ] Static Thai headlines use authored breaks (`<br>` / `whitespace-nowrap` phrase spans) and were checked at **320px**; zero letter-spacing/uppercase/italics on Thai.
- [ ] Reedy appears at most once per screen (never in Admin), saying factual data-driven copy from §5.
- [ ] Exact tab labels match §3 and terminology matches §7 verbatim.
