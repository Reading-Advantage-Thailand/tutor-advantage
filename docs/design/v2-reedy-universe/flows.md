# Tutor Advantage 2.0 — Information Architecture & UX Flows

Companion specs: [PRODUCT.md](../../../PRODUCT.md) · [copy-glossary.md](copy-glossary.md) · Design System `DESIGN.md`

---

## 1. Cross-App Ecosystem Map

```mermaid
flowchart LR
  QR["Printed Workbook QR / Referral Link"] --> LIFF["Student LIFF (apps/student-liff)"]
  LIFF -->|"Form POST 60s code (/api/storytime/enter)"| ST["Storytime Workspace (apps/storytime)"]
  ST -->|"POST /api/tutor/complete + Return Bar"| LIFF
  TUTOR["Tutor PWA (apps/tutor-pwa)"] -->|"Form POST 60s code (/api/storytime/enter)"| ST
  ST -->|"Return to exact class/cycle"| TUTOR
  TUTOR -->|"Share Referral Link / QR"| QR
  TUTOR <-->|"18-Phase Live Socket + Chat"| LIFF
  ADMIN["Admin Console (apps/admin-console)"] -->|"Settlements, KYC, Coupons, Voice & Storytime Ops"| TUTOR
  ADMIN -->|"Refunds, Tickets, PDPA Audit"| LIFF
```

**Core Routing Rule**: New v2 navigation shells sit on top of existing route contracts. Every printed workbook QR URL and deep link remains live with zero 404 regressions.

---

## 2. Student 4-Tab IA (`apps/student-liff`)

### 2.1 Navigation Structure

| Tab # | Label | Route | Primary Purpose | Badge / State |
| --- | --- | --- | --- | --- |
| 1 | `เรียน` | `/dashboard` | Winding Adventure Path, live-class banner, 1-tap Lesson Action Sheet | Live pulse dot when tutor is teaching |
| 2 | `ฝึกฝน` | `/practice` **(new v2 route)** | Solo practice hub: AI Voice with Reedy, Storytime home activities, 6-game Arcade/Review launcher, weekly goal | Count of remaining weekly Storytime/voice picks (optional, non-punitive) |
| 3 | `คลาส & แชท` | `/classes` | Enrolled classes, class browsing/enrollment, and Tutor chat entry / unread threads | Unread chat count (`unreadMessages`) |
| 4 | `ฉัน` | `/profile` | Top = Kid Trophy Shelf + sound/theme toggles; Bottom = Parent Corner (progress, receipts, PDPA, support) | Pending PDPA or ticket reply dot |

```mermaid
flowchart TD
  ROOT["Student Bottom TabBar (4 Tabs)"]
  ROOT --> T1["เรียน (/dashboard)"]
  ROOT --> T2["ฝึกฝน (/practice) NEW"]
  ROOT --> T3["คลาส & แชท (/classes)"]
  ROOT --> T4["ฉัน (/profile)"]

  T1 --> LIVE["Live Class Banner -> /lesson/[classId]"]
  T1 --> PAY["Pending Payment Notice -> /payment?classId=..."]
  T1 --> PATH["Winding Adventure Path Nodes"]
  PATH --> SHEET["1-tap Lesson Action Sheet (BottomSheet)"]
  SHEET --> READ["อ่านบทเรียน (/student/read/[articleId])"]
  SHEET --> VOICE["ฝึกพูดกับรีดี้ (/voice-practice)"]
  SHEET --> STLAUNCH["เปิด Storytime (POST /api/storytime/enter)"]
  SHEET --> LOBBY["เข้าห้องเรียนสด (/lesson/[classId])"]

  T2 --> GOAL["Weekly Goal Card (non-punitive)"]
  T2 --> VHUB["AI Voice Practice (/voice-practice)"]
  T2 --> STHUB["Storytime Activities -> POST /api/storytime/enter"]
  T2 --> ARCADE["Arcade / Review (6 untouched mini-games)"]

  T3 --> MYCLS["My Classes + Browse Catalog (/classes/[id], /courses)"]
  T3 --> CHAT["Chat Threads (/chat, /chat/[conversationId])"]

  T4 --> KID["Top: Kid Trophy Shelf (Stars, Streak, Badges, Toggles)"]
  T4 --> PARENT["Bottom: Parent Corner"]
  PARENT --> PROG["/progress (Full Progress & History)"]
  PARENT --> HIST["/payment/history (Receipts)"]
  PARENT --> SCHED["/schedule (Calendar)"]
  PARENT --> PDPA["/guardian & /consent (PDPA)"]
  PARENT --> SUP["/support (Tickets & LINE OA)"]
```

### 2.2 Screen Anatomies

#### Tab 1 — `เรียน` (`/dashboard`)
1. **Compact Greeting Header** (flat hero surface, bottom radius): time-of-day greeting, student name, avatar, active book/level chip, and **single sunshine reward element**: Streak Pill (`flame` + `3 สัปดาห์ต่อเนื่อง`, shown only when `weekStreak > 0`) + Star counter (keep sunshine group unified in one pill group so view keeps max 1 sunshine reward group).
2. **Urgent Banner Slot (conditional, above the path)**:
   - Tutor is live → `ครูกำลังสอนอยู่` card with 1-tap `เข้าห้องเรียนเลย` (`/lesson/[classId]`). If unpaid live class → warning `ชำระเงิน` CTA.
   - Pending payment → Warning `Notice` with `ชำระเงิน` (`/payment?classId=...&cycleId=...`).
3. **Reedy Companion Strip** (max 1 Reedy on screen): factual line from `GET /v1/student/learning-home` (e.g., next node title, live status, or gentle invite to `/practice`).
4. **Winding Adventure Path** (core surface):
   - Vertical S-curve path connecting nodes for the active `ClassBookCycle`.
   - **Class/Book switcher** chip row above the path when the student has multiple active enrollments or book cycles.
   - **RA Books**: Sequential `Article` nodes (`done` ✓ / `current` pulsing tactile jade clay node / `locked` soft muted node with tooltip explanation) + Milestone flag at 50% + Trophy flag at 100%.
   - **Storytime Books**: Weeks 1–7 nodes showing 3 mini-progress pips (`book` / `decodable` / `song`) + tutor pace marker (`StorytimeTeachingDay`), plus Week 8 `ทบทวน` node.
5. **1-tap Lesson Action Sheet (`BottomSheet`)** on node tap:
   - Never navigates blindly for multi-action nodes! Shows node title, estimated minutes, completion stars earned (`0/1` or `1/3`), and clear action buttons:
     - Primary: `เริ่มอ่านบทเรียน` (`/student/read/[articleId]`) or Storytime next unfinished part (`ฟังนิทาน` / `ฝึกผสมเสียง` / `ร้องเพลง`).
     - Secondary (when unlocked/eligible): `ฝึกพูดกับรีดี้` (`/voice-practice?cycleId=...&articleId=...`), `เข้าห้องเรียนสด` (`/lesson/[classId]`), or `ทบทวนอีกครั้ง`.
   - Locked node tap shows gentle sheet: `เรียนบทก่อนหน้าให้จบก่อนนะ` + button to jump straight to the current unlocked node.
6. **Zero-enrollment Empty State**: Single Reedy `calm` card (`ยังไม่มีคลาสที่ลงทะเบียน`) + `ดูคลาสเรียนทั้งหมด` (`/courses`) + quick link to `ชวนเพื่อน / ใส่ลิงก์ครู`.

#### Tab 2 — `ฝึกฝน` (`/practice` — NEW v2 route)
1. **Header**: `ฝึกฝน` + weekly gentle goal card (e.g., progress ring derived from this ICT week's completed activities: Voice + Storytime + Reading — no punitive countdowns or broken hearts).
2. **Voice Coach Card (`ฝึกพูดกับรีดี้`)**: shows remaining voice seconds from `AiVoiceSession` entitlement + quick launch to last eligible article (`/voice-practice?cycleId=...&articleId=...`). If no active voice quota, explains calmly how to unlock (finish 1st lesson or check class).
3. **Storytime Home Practice Card** (shown when enrolled in a Storytime cycle; hidden gracefully otherwise): direct launch tiles for the active week's `ฟังนิทาน`, `ฝึกผสมเสียง`, `ร้องเพลง`, and `ทบทวน`.
4. **Arcade & Review Section** (`เกมทบทวนและคำศัพท์`): showcases the **6 untouched playable mini-games** grouped by `คำศัพท์` (`Dragon Flight`, `Wizard vs Zombie`, `Enchanted Library`, `Rune Match`) and `เรียงประโยค` (`Castle Defense`, `Potion Rush`). Launches in solo/review preview wrapper without modifying game internals (`data-motion="full"`). When live lesson is running, notes clearly that games also run live with classmates.
   - *Design guard*: Arcade cards launch only approved standalone/practice routes that exist; if standalone solo mode requires backend wiring, route to existing game-eligible lobby or lesson review preview with honest label (never dead buttons!).
5. **History Shortcut**: quiet link row `ดูประวัติการเรียนทั้งหมด` → `/lesson/history`.

#### Tab 3 — `คลาส & แชท` (`/classes`)
1. **Header + Segmented Switch** (`คลาสเรียน` / `แชท` with unread count dot; default shows `คลาสเรียน` with prominent recent-chat strip at top so kids never hunt for tutor messages).
2. **`คลาสเรียน` View**: Active paid classes (with CEFR band, progress bar, next session time, Storytime badge if applicable), Pending payment card, `ค้นหาคลาสเรียนใหม่` CTA (`/courses`), and Invite Friend QR trigger.
3. **`แชท` View**: Embedded conversation list mirroring `/chat` rows (tutor avatar, class context, last message preview, timestamp, unread pill). Tapping a row opens `/chat/[conversationId]` (full-screen room, TabBar hides while typing). Direct visits to `/chat` continue to work standalone.

#### Tab 4 — `ฉัน` (`/profile`)
Clearly splits playful **Kid Zone (top)** from calm **Parent Corner (bottom)** using a generous section divider:
1. **Profile Hero**: Avatar, display name, active book/CEFR chip.
2. **Top — Kid Trophy Shelf (`ชั้นถ้วยรางวัลของฉัน`)**:
   - Safe-V1 derived stats row (read-only from existing tables): Total Stars (`ดาว`), Weekly Streak (`สัปดาห์ต่อเนื่อง`), Books/Weeks Completed.
   - Badge Shelf grid showing unlocked Trophy Badges (`PRODUCT.md` derivation rules) with calm silhouettes for unearned badges (`ทำกิจกรรมต่อเพื่อสะสมเพิ่มนะ`).
   - Kid-friendly quick toggles: `เสียงแจ้งเตือน` (switch), `ธีม` (`สว่าง` / `มืด` / `ตามระบบ`).
3. **Bottom — Parent Corner (`มุมผู้ปกครอง`)** (calmer flat `ListGroup` cards, no mascots/sparkles):
   - `ความก้าวหน้าและเวลาเรียน` → `/progress`
   - `ตารางเรียน` → `/schedule`
   - `ประวัติการชำระเงินและใบเสร็จ` → `/payment/history`
   - `ข้อมูลผู้ปกครอง` → `/guardian`
   - `การยินยอมข้อมูล (PDPA)` → `/consent`
   - `การแจ้งเตือน` → `/notifications`
   - `คำร้องและแจ้งปัญหา` → `/support`
   - `ติดต่อทีมงาน LINE OA` → `@readingadvantage`
   - `รหัสผู้ใช้` (tap to copy), `เงื่อนไขการใช้งาน` (`/terms`), `นโยบายความเป็นส่วนตัว` (`/privacy`)
   - Separated destructive ghost button: `ออกจากระบบ` (confirm sheet).

### 2.3 Legacy Route & Printed QR Coexistence Map

Every existing route stays mounted and reachable with zero redirects that break deep links or printed QR URLs.

| Legacy / Deep Route | Status in v2 | Parent Tab Highlight | Entry / Coexistence Behavior |
| --- | --- | --- | --- |
| `/progress` | **Preserved** | None (pushed sub-screen, Back → `/profile` or `/dashboard`) | Full analytics, weekly bar chart, book switcher, and article list; linked from Parent Corner & voice-practice deep fallback |
| `/schedule` | **Preserved** | None (sub-screen) | Full month calendar + daily sessions; linked from Parent Corner & Class Detail |
| `/chat`, `/chat/[conversationId]` | **Preserved** | `/classes` (when reached from list) | Standalone route still works directly from LINE OA push deep-links |
| `/payment/history` | **Preserved** | None (sub-screen) | Payment list + printable/viewable Omise receipt metadata; linked from Parent Corner |
| `/guardian` | **Preserved** | None (sub-screen) | 3-step PDPA guardian verification form; linked from Parent Corner & Checkout Age Check |
| `/support`, `/support/new`, `/support/[ticketId]` | **Preserved** | None (sub-screen) | Full support ticket creation & thread; linked from Parent Corner & error recovery screens |
| `/lesson/[classId]` | **Preserved** | None (full-screen lobby) | Live classroom socket lobby; auto-redirects Storytime books to `/classes/[id]#storytime-activities` |
| `/lesson/history`, `/lesson/history/[sessionId]` | **Preserved** | None (sub-screen) | Past live session rankings and scores |
| `/study/[id]` | **Preserved** | None (sub-screen) | Existing study fallback page with safe return CTA to `/dashboard` |
| `/student/read/[articleId]` | **Preserved** | None (reader screen) | Article reader + read-aloud TTS; updated with Lesson Action Sheet return & completion celebration hook |
| `/enroll` | **Preserved & Unified** | None (checkout Step 1) | Handles `?classId=` & `?referralToken=` / `?token=` QR links verbatim |
| `/payment` | **Preserved & Unified** | None (checkout Step 2) | Unified checkout with Omise PromptPay/Card, Discount Code, Age Check |
| `/courses`, `/courses/[classId]` | **Preserved** | None (catalog/detail) | Public browse + class detail entering `/enroll` |
| `/interactive/join`, `/interactive/play` | **Preserved** | None (full-screen live) | 18-phase live classroom + 6 untouched mini-games |
| `/voice-practice` | **Preserved** | None (full-screen voice) | WebRTC AI Voice Practice with Reedy + Guided Reading |
| `/consent`, `/privacy`, `/terms`, `/notifications` | **Preserved** | None | Legal/PDPA/notification settings |
| Unknown legacy workbook URL | **Fallback Handler** | None | Checks `LegacyLinkMapping` → redirects to `targetPath`; otherwise logs `UnresolvedLegacyLink` + renders Reedy `oops` recovery page with `/support` & `/dashboard` |

---

## 3. First-Run Onboarding & Unified 2-Step Checkout

Goal: Get a new family from **tapping a tutor QR/link → paying safely → celebrating → opening Lesson 1** with minimum friction and full PDPA compliance.

```mermaid
sequenceDiagram
  actor Family as Student / Parent
  participant LIFF as Student LIFF
  participant LINE as LINE Login / OA
  participant API as Backend (Identity/Learning/Finance)
  participant Omise as Omise Gateway

  Family->>LIFF: Scan QR / Tap /enroll?referralToken=...
  alt Signed out
    LIFF->>LINE: LINE Login (#06C755)
    LINE-->>LIFF: OAuth code -> session cookie
    LIFF->>Family: PDPA ConsentGate (once per user)
    Family->>API: Accept TERMS_AND_PRIVACY (UserConsent)
  end
  LIFF->>API: Load class & seat details (GET referral/class)
  Note over LIFF: Step 1 of 2 — ยืนยันคลาสเรียน (/enroll)
  LIFF-->>Family: Book, CEFR, tutor, schedule, seats, THB price
  alt Price = 0 THB (Free Demo / Admin Free)
    Family->>API: Request free enrollment
    API-->>LIFF: ACTIVE enrollment
    LIFF-->>Family: Celebration (Reedy cheer) -> Lesson 1
  else Paid Class (default 3,000 THB)
    Family->>LIFF: Tap "ไปขั้นตอนชำระเงิน" -> /payment
    Note over LIFF: Step 2 of 2 — ชำระเงิน (/payment)
    opt Under 18 & no GuardianConsent yet
      LIFF-->>Family: Inline Age Check + Guardian Consent step
      Family->>API: Save GuardianConsent (PDPA audit log)
    end
    opt Has discount code
      Family->>API: Apply single-use code (quote recalculated in satang)
    end
    Family->>LIFF: Choose PromptPay OR Card & tap "ชำระเงิน ฿X"
    LIFF->>API: Create PaymentIntent (idempotencyKey)
    API->>Omise: Create PromptPay QR / Card charge
    Omise-->>LIFF: QR image + countdown OR Card 3DS redirect
    Omise-->>API: Webhook charge.complete (verified)
    API-->>LIFF: Activate Enrollment + EnrollmentPackage
    LIFF-->>Family: Celebration Screen (Reedy cheer, 1x confetti)
    Family->>LIFF: Tap "เริ่มบทเรียนแรก" (Lesson 1 / Storytime W1)
  end
```

### 3.1 Edge & Recovery States
- **Missing/Invalid/Expired Link**: Reedy `oops` status screen explaining the link cannot be used + CTA `ดูคลาสเรียนทั้งหมด` (`/courses`) + `แจ้งทีมงาน` (`/support`).
- **Class Full**: Amber `Notice` with seat bar `เต็มแล้ว` + CTA `ดูคลาสเรียนอื่น` (never silent disable).
- **Student Already Enrolled**: Skips checkout and lands straight on Adventure Path (`/dashboard`) or class detail (`/classes/[id]`).
- **PromptPay QR Timeout / App Switch**: Shows `QrCountdown` (warning under 1 min, `role="timer"`), `บันทึกรูป QR`, and `สร้าง QR ใหม่` button; delayed webhook still activates the paid book safely once even if reservation expired.
- **Card Declined / 3DS Abandoned**: Preserves order summary & discount code; offers `ลองชำระอีกครั้ง` or `เปลี่ยนเป็น PromptPay` with clear non-blaming Thai message.
- **Resume Unpaid Enrollment**: `PendingPaymentNotice` on Home (`/dashboard`) jumps straight back to Step 2 (`/payment?classId=...&cycleId=...`).
- **Celebration → Lesson 1 Routing**:
  - Storytime book → `/classes/[id]?cycleId=...#storytime-activities` (or direct Week 1 `ฟังนิทาน` button).
  - RA book → `/student/read/[firstArticleId]` or `/dashboard` focused on Node 1.

---

## 4. Storytime Unified Flow (`student-liff` ↔ `apps/storytime` ↔ `tutor-pwa`)

```mermaid
sequenceDiagram
  actor User as Student or Tutor
  participant Portal as Student LIFF / Tutor PWA
  participant Learn as Learning Service
  participant ST as apps/storytime
  participant GCS as Private Media Bucket

  User->>Portal: Tap activity (W1-W7 part / W8 review / Teacher day)
  Portal->>Portal: POST /api/storytime/enter (cycleId, week, locale, part|day)
  Portal->>Learn: Mint single-use 60s launch code
  Learn-->>Portal: Launch code + target URL
  Portal->>ST: Browser form POST handoff
  ST->>Learn: Exchange code -> scoped grant (max 4h, session-bound)
  ST-->>User: Set HTTP-only cookie & render harmonized page
  ST->>GCS: Sign HMAC media URLs (<= 15 min TTL)
  Note over ST,User: Unified Return Bar (Back to exact cycleId + Week Switcher)
  opt Student completes book / decodable / song
    User->>ST: Finish final page / activity
    ST->>ST: Show gentle celebration & fire POST /api/tutor/complete
    ST->>Learn: Persist StorytimeCompletion (idempotent cycleId+userId+week+part)
    alt Save fails (network/5xx)
      ST-->>User: Inline warning + "ลองอีกครั้ง" (never fakes saved state)
    else Grant expired / revoked (401/403)
      ST-->>User: Clear message + "กลับไปยังคลาส Tutor"
    end
  end
  User->>Portal: Tap Back arrow in Return Bar
  Portal->>Portal: pageshow/refetch refreshes progress (0-21) & Adventure Path
```

### 4.1 Week & Activity Mapping (Level 2, Unit 1)

| Week | Content Kind | Activities (`part`) | Tutor Days | Launch Path |
| --- | --- | --- | --- | --- |
| Weeks 1–7 | `teach` (published) | `book` (`ฟังนิทาน`), `decodable` (`ฝึกผสมเสียง`), `song` (`ร้องเพลง`) → **21 total** | Days 1–5 (30 min each → 35 periods) | `/<locale>/tutor/st/2/<week>?part=<part>` (student) / `/<locale>/tutor/teacher/2/<week>/<day>` (tutor) |
| Week 8 | `review` (no draft loaded!) | Revisits published Weeks 1–7; completions count against **original week** | Days 1–5 review (→ 5 periods, **40 total**) | `/<locale>/tutor/review` |

### 4.2 Return Bar & Harmonization Behavior
- Every student Storytime view (`book`, `decodable`, `song`, `review`, week home) keeps the sticky **Unified Return Bar** (`StudentWeekHeader`):
  - Left: 48px Back arrow returning to the **exact originating `cycleId`** (even if the class later opened a newer book cycle).
  - Center: Level & Week selector dropdown (`สัปดาห์ที่ 1–7` + `สัปดาห์ที่ 8 · ทบทวน`) to switch stories without dropping back to LINE.
  - Chrome shifts from brown/amber legacy borders to Reedy Universe Warm Paper + Clay Rim + Jade controls while preserving the 5 painted Biome artworks (`meadow`, `grove`, `trail`, `oak`, `path`).
- **Logout / Revocation Guarantee**: Logging out of Student LIFF or Tutor PWA revokes the bound `StorytimeSession`; unpaid/cancelled entitlements block access immediately.

---

## 5. Tutor 4-Tab IA & Teaching Flows (`apps/tutor-pwa`)

### 5.1 Navigation Mapping (Mobile 4 Tabs + Profile/Settings Drawer; Desktop SideNav)

| Mobile Tab | Label | Route | Desktop SideNav Group | What Lives Here |
| --- | --- | --- | --- | --- |
| 1 | `วันนี้` | `/dashboard` | การสอน | Today Cockpit (Next Class 1-tap start, Earnings Goal Ring, Today's sessions, Mini week grid on desktop) |
| 2 | `คลาสเรียน` | `/dashboard/classes` | การสอน | Active classes, Setup-required alerts, Auctions (`/classes/auction`), Class Detail, Create Wizard |
| 3 | `รายได้` | `/dashboard/earnings` | ธุรกิจ | Estimated wallet hero, tier goal progress, monthly payout statements, 3%/15% WHT breakdown |
| 4 | `ข้อความ` | `/dashboard/chat` | การสอน | Student/guardian inbox (`unreadChat` badge), 2-pane on desktop |
| Drawer (5th slot: `โปรไฟล์/เมนู`) | `เพิ่มเติม` | Sheet / Drawer | การสอน · ธุรกิจ · บัญชี | `ตารางสอน` (`/dashboard/schedule`), `ลองสอน Demo` (`/dashboard/demo`), `เครือข่าย` (`/dashboard/network`), `ผลงาน` (`/dashboard/performance`), `คำร้อง/ติดต่อทีมงาน` (`/dashboard/support`), `ตั้งค่า & KYC` (`/dashboard/settings`), Theme & Logout |

> **Coexistence note**: `/dashboard/schedule` remains directly linked from the Today Cockpit `ดูตารางสอนทั้งหมด` link, Class Detail, and Drawer. All existing URLs remain unchanged.

### 5.2 `วันนี้` Today Cockpit Anatomy
1. **Header**: Date caption (`ICT`) + time-of-day greeting (`สวัสดีตอนบ่าย ครูนกเอี้ยง`) + quick `+ สร้างคลาสใหม่` + notification bell.
2. **Actionable Notice** (conditional): KYC review/rejection notice linking to `/dashboard/settings`, OR Admin-created class needing setup linking directly to `/dashboard/classes/[classId]/setup`.
3. **Next Class Card (Primary Focus)** — 1-tap `เริ่มสอนสด`:
   - Start time (static display numeral), countdown (`อีก 35 นาที` / `กำลังสอนอยู่`), class title, book/lesson, student count stack.
   - Primary button: `เริ่มสอนสด` (opens `/lesson/[id]` lobby for RA, or jumps to today's Storytime lesson plan drawer for Storytime!). Secondary: `ดูคลาส`.
4. **Earnings Goal Ring Card** (replaces flat duplicate rate card):
   - Tactile progress ring showing real current monthly volume vs next MLM commission tier target (zero fabricated numbers; omits sub-line gracefully if finance summary fails).
   - Displays estimated net pre-tax commission, current tier rate chip (`เรท 35%`), and personal vs network split when applicable, linking directly to `/dashboard/earnings`.
5. **Today's Sessions List**: Chronological list of remaining today's classes. The class already featured in Next Class shows a `ถัดไป` chip (no duplicate start button); other startable sessions (within 15 min) get a tonal `เริ่มสอน` button.
6. **Desktop ≥ 1024**: 2-column grid pairing Cockpit + Earnings Goal Ring + Stat Strip on Row 1, and Today's Sessions + 7-day Mini Week Grid on Row 2.

### 5.3 3-Step Guided Class Setup Wizard
Unifies `/dashboard/classes/new` (tutor-created) and `/dashboard/classes/[classId]/setup` (admin-created class awaiting tutor setup):

```mermaid
flowchart LR
  S1["Step 1: ข้อมูลคลาสและหนังสือ"] --> S2["Step 2: ตารางเรียนและลิงก์สอน"]
  S2 --> S3["Step 3: ตรวจสอบและเปิดรับสมัคร"]
  S3 --> DONE["Class Ready -> Referral Link & QR Sheet"]

  S1 -.->|"Admin-created setup"| LOCK["Book locked (students already paid)"]
  S1 -.->|"Storytime selected"| STAUTO["Auto-set 30-min slots (40 periods)"]
  S1 -.->|"RA selected"| RAAUTO["Standard class hours (+ coupon freeHours)"]
```

- **Step 1 (`ข้อมูลคลาสและหนังสือ`)**: Class name + book selection grouped by program (`Reading / Primary Advantage` vs `Storytime Advantage`). Admin-created setup locks the book field with plain explanation (`นักเรียนชำระค่าหนังสือเล่มนี้แล้ว`). Optional teaching-hour coupon input (`new` flow only).
- **Step 2 (`ตารางเรียนและลิงก์สอน`)**: Guided weekly template generator (days + start time → auto-generates schedule respecting 40 half-hour Storytime periods or RA `maxHours + freeHours`) + manual date overrides + optional online meeting URL. Inline validation before advancing.
- **Step 3 (`ตรวจสอบและเปิดรับสมัคร`)**: Single-glance summary card (book, package price in **baht** sent as integer **satang**, total scheduled hours/periods, seats, start date). Primary `เปิดคลาสเรียน` / `บันทึกการตั้งค่า` → instant Share Referral Link & QR modal on completion. Leave guard warns on unsaved changes.

### 5.4 Unified Live Presenter + Storytime Day Recording

```mermaid
flowchart TD
  START["Tap 'เริ่มสอนสด' from Today Cockpit or Class Detail"] --> CHECK{"Book Program?"}
  CHECK -->|"Reading / Primary Advantage"| RA["RA Live Classroom Flow"]
  CHECK -->|"Storytime Advantage"| ST["Storytime Daily Teaching Flow"]

  RA --> SEL["Select Article (/lesson/[id]/select) or Prepare"]
  SEL --> LOBBY["Live Lobby (/lesson/[id]/interactive) — Students ready up"]
  LOBBY --> STAGE["16:9 Presenter Stage (Light for projector / Dark for TV)"]
  STAGE --> PHASES["18 Phases: Reading, Vocab, MCQ (A-D), 6 Mini-Games, Written/Spoken AI"]
  PHASES --> REV["Reveal (Correct bar jade/success + Shapes) -> Podium Wrap-Up"]

  ST --> PLAN["Lessons Tab -> StorytimeTeaching Component"]
  PLAN --> WEEK["Pick Week 1-7 (Teach) or Week 8 (Review)"]
  WEEK --> DAY["Pick Day 1-5 (30 min): บทเรียนเสียง / นิทาน / สะกด / อ่านเขียน / เล่นตรวจ"]
  DAY --> OPEN["Launch Storytime Teacher View (POST /api/storytime/enter)"]
  DAY --> MARK["1-tap 'บันทึกว่าสอนแล้ว' -> StorytimeTeachingDay (X / 40 คาบ)"]
  DAY --> PROG["Expandable Learner Completion Check (0-21 home activities)"]
  PLAN -.->|"Strictly separate"| ATT["Scheduled Attendance (/attendance -> AttendanceRecord)"]
```

- **Projector Safety Rule**: Theme toggle (`สว่าง`/`มืด`) sits directly in the lesson bar before entering fullscreen. Presenter defaults clearly for lit-room projectors (light paper + distinct A–D berry/ocean/sunshine/violet tiles with shapes).
- **Idempotency Rule**: Double-tapping `บันทึกว่าสอนแล้ว` records a single `StorytimeTeachingDay` (`@@id([cycleId, week, day])`).

---

## 6. Admin Command Center (`apps/admin-console`)

Strictly preserves `ADMIN` vs `FINANCE_CHECKER` role guards (`apps/admin-console/src/lib/routes.ts`). Never displays Reedy or decorative gamification.

```mermaid
flowchart TD
  SHELL["Admin Shell (TopBar 56px + SideNav 248px/72px)"]
  SHELL --> CMDK["Cmd+K / Ctrl+K Quick Jump Palette"]
  CMDK --> NAVJUMP["Instant Route Jump (role-filtered)"]
  CMDK --> ENT["Live Role-Gated Entity Search (GET /v1/admin/search: ADMIN 5 entities; FINANCE_CHECKER payments & settlements)"]

  SHELL --> OV["Overview Command Center (/)"]
  OV --> KPI["Joined KPI Strip (4 cells: Pending Payouts, 30d Payments, High/Critical Risk, 30d Runs)"]
  OV --> CHART["30-Day Daily Payments Chart (dailyPayments, ICT, integer satang)"]
  OV --> QUEUE["Priority Triage Queue (งานที่รอดำเนินการ)"]
  QUEUE --> Q1["1. Fraud High/Critical -> /fraud?status=ACTIVE"]
  QUEUE --> Q2["2. Settlement Approvals -> /settlements?status=SUBMITTED"]
  QUEUE --> Q3["3. Manual Adjustments -> /adjustments?status=PENDING"]
  QUEUE --> Q4["4. Unresolved Exceptions -> /operations/exceptions?status=UNRESOLVED"]
  QUEUE --> Q5["5. KYC Verifications -> /users?role=TUTOR&verification=REVIEW (ADMIN)"]
  QUEUE --> Q6["6. Support Tickets -> /support/tickets (ADMIN)"]
  OV --> ACT["Recent Activity Feed + Category Legend"]

  SHELL --> OPS["Operational Views"]
  OPS --> VOICE["Voice Ops (/voice-operations): Cost, Disconnects, Safety Stops"]
  OPS --> CLS["Classes (/classes): Attendance + Storytime Taught/Home Health (read-only)"]
  OPS --> TABLES["Standardized DataTable -> Right Side Sheet Drawer (560px)"]
  TABLES --> MAKER["Makers-Checkers ConfirmDialog (amount + recipient + typed reason)"]
```

### 6.1 Key Command Center Upgrades
1. **`Cmd+K` / `Ctrl+K` Quick Jump & Live Entity Search (`AdminCommandPalette`)**:
   - Keyboard trigger button in TopBar (`ค้นหาด่วน · ⌘K`).
   - Instant client-side jump across all role-permitted routes, actions (`สร้างคูปอง`, `สร้างโค้ดส่วนลด`), and recently viewed IDs.
   - **Live Role-Gated Entity Search (`GET /v1/admin/search`, shipped `1ed9e99e` / `796385de`)**: Accepts `q` (2–100 chars; UUIDs match exact IDs, `#digits` match ticket numbers) and `limit` (1–10, default 5), returns `Cache-Control: no-store` with strict non-PII response schemas. `ADMIN` searches across 5 entity categories (`payments`, `settlements`, `users`, `classes`, `tickets`); `FINANCE_CHECKER` searches `payments` and `settlements` only (restricted categories are never queried and return empty arrays).
2. **30-Day Daily Payments Chart (`DailyPaymentsChart`, shipped `1ed9e99e` / `796385de`)**:
   - Rendered below the Joined KPI Strip on Overview (`/`), fed by the additive `dailyPayments` array on `GET /v1/admin/overview` (30 ascending zero-filled `Asia/Bangkok` ICT calendar days with `date`, `count`, and integer `amountSatang`).
3. **Priority Triage Queue (`งานที่รอดำเนินการ`)**:
   - Ordered strictly by operational urgency (high/critical risk → money/payout approvals → exceptions → KYC → support tickets), showing oldest wait date (`รอตั้งแต่ ...`), exact count badge (dot + number + word, or success `ไม่มีงานค้าง`), and 1-click pre-filtered destination.
4. **Voice Ops + Storytime Operational Visibility**:
   - `/voice-operations`: retains USD 4-decimal cost metrics, failed-start/disconnect/summary-failure rate chips with micro-bars, and safety-stop flagging (`HARASSMENT_OR_HATE`, `PERSONAL_DATA`, etc.).
   - **Storytime Visibility** (inside `/classes` detail drawer + overview health notice if flagged): displays book program badge (`Storytime L2 U1`), taught periods (`X/40` from `StorytimeTeachingDay`), total student home completions (`StorytimeCompletion`), and link to inspect attendance separately (`ClassMeeting`). *No breaking schema changes.*
5. **Standardized `DataTable` + Side Sheet Drawer**:
   - Toolbar: Segmented **count tabs** → Search → max 2 inline selects → `คอลัมน์` toggle (overflow filters in sheet).
   - Rows: `52px` standard / `40px` compact (`audit`, `reconciliation`).
   - Footer: `{from}–{to} จาก {total} รายการ` + rows-per-page + numbered pagination.
   - Record click opens a **560px right side sheet** on desktop (or full-height sheet on phone) keeping table context highlighted (`--row-selected`); deep records (`settlements/[id]`, `users/[id]/verification`) link to full page with breadcrumbs.
   - Every money-moving or destructive action requires `ConfirmDialog` restating exact amount, recipient, and mandatory reason logged to `AuditEvent`.

---

## 7. Cross-App Empty, Loading, Offline & Error Flow Rules

| State | Student LIFF & Storytime | Tutor PWA | Admin Console |
| --- | --- | --- | --- |
| **Loading (>300ms)** | Layout-matched skeleton (`Skeleton`), spinner inside buttons only | Layout-matched skeleton (`PageSkeleton`, `StatGridSkeleton`) | `TableSkeleton` preserving headers & 10 rows |
| **Empty (first use)** | Reedy `calm` / `sleepy` + 1 plain Thai reason + 1 CTA | Reedy `calm` + 1 line + 1 CTA | Tone icon tile + 1 line + 1 CTA |
| **Empty (filtered/search)** | Short neutral card + `ล้างตัวกรอง` | Same | Same |
| **Offline** | Sticky `OfflineBanner` under AppBar (keeps cached view readable) | Warning `Notice` | Warning `Notice` |
| **Load / Action Error** | Reedy `oops` + what failed + `ลองอีกครั้ง` (preserves form input) | Tone tile + cause + retry (preserves input) | Tone tile + cause + retry + copyable error ID |
| **Not Found / Bad QR** | Reedy `oops` + `ไม่พบหน้านี้` + `กลับหน้าหลัก` / `แจ้งทีมงาน` | Tone tile + `กลับหน้าแรก` | Tone tile + `กลับหน้าภาพรวม` |
