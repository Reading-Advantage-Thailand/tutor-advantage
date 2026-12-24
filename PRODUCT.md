# Product

<!-- impeccable:product-schema 1 -->

Last updated: 2026-12-22 (Tutor Advantage 2.0 Master Overhaul)
Branch context: `overhaul/tutor-advantage-2.0`

## Platform

web

Web-first multi-app monorepo (Next.js App Router, React 19, Tailwind CSS v4) with LINE LIFF delivery for students, standalone web reader for Storytime, installable PWA for tutors, and role-gated web console for operations/finance. No native iOS/Android app store binaries in scope (avoids app-store billing mandates; Service Workers pre-cache active content).

## The Four Apps

| App | Workspace | Audience | Auth | Delivery & Runtime Constraints |
| --- | --- | --- | --- | --- |
| **Student Portal (LIFF)** | `apps/student-liff` | Thai learners aged 7–15 and paying parents/guardians | LINE Login exclusively (LIFF) + PDPA consent gate | LINE WebView (low-end Android first); Webpack production build required (Turbopack broke `Noto Sans Thai Looped`) |
| **Storytime Workspace** | `apps/storytime` | Pilot Storytime learners (home practice) & assigned tutors (lesson plans) | Single-use 60s form-POST launch code exchanged into scoped HTTP-only cookie (max 4h, revoked on Tutor logout) | Standalone host (`STORYTIME_APP_ORIGIN`, local port `3010`); HMAC-signed private media (≤ 15 min TTL) |
| **Tutor Portal (PWA)** | `apps/tutor-pwa` | Independent Thai & eligible foreign tutors | Google OAuth active (Facebook temporarily disabled per live app copy) | Installable mobile-first PWA + desktop classroom projector/TV Presenter (16:9 stage) |
| **Admin Console** | `apps/admin-console` | Internal `ADMIN` and `FINANCE_CHECKER` staff | Signed admin session JWT (`admin-console` / `tutor-advantage-admin`) | Desktop-first dense ops tool with responsive phone support; strict role-to-route gating |

Backend services (`identity`, `learning`, `finance_mlm`) share one PostgreSQL cluster with isolated schemas (`identity`, `learning`, `finance_mlm`) managed via Prisma (`packages/database/prisma/schema.prisma`) and REST OpenAPI contracts (`packages/contracts/openapi/learning.v1.yaml`).

## Users

1. **Students (Ages 7–15)** — Open Tutor Advantage inside LINE on parents' or their own phones (often low-end Android). Jobs: join tutor-led 18-phase live lessons, read workbook articles, play vocabulary/sentence mini-games, complete Storytime home activities (book, phonics, song), practice speaking with AI companion Reedy, and feel steady, low-stress progress.
2. **Parents & Guardians (Payers)** — Review their child's class progress, verify tutor/schedule details, give PDPA guardian consent (required when student is under 18), pay 100% upfront via PromptPay or card (Omise), keep payment receipts, and open support tickets when books or classes need help.
3. **Tutors (Independent Instructors & Network Builders)** — Create classes linked to printed workbooks, share class-bound referral links/QR codes, run scheduled live interactive lessons or Storytime daily teaching plans, track attendance separately from Storytime periods, monitor monthly commissions and network bonuses, upload KYC documents, and chat with students/guardians.
4. **Admin & Finance Checkers** — Approve monthly MLM settlement runs and manual adjustments under Makers-Checkers rules, reconcile Omise payments/refunds/chargebacks, review KYC verifications and fraud flags, manage classes/coupons/single-use discount codes, resolve support tickets, monitor AI Voice Operations, and inspect Storytime rollout health.

## Product Purpose

Tutor Advantage connects printed Reading Advantage, Primary Advantage, and Storytime Advantage workbooks with a Thai-local tutoring commerce and live classroom platform:

- Student-pay enrollment tied to **one printed workbook per class package** (default `฿3,000` / `300,000` satang; 100% upfront before activation).
- Tutor-led growth through class-bound referral links/QR codes and a transparent monthly differential MLM compensation tree.
- Joyful, distraction-free daily English practice for kids that keeps parents informed and reassured without punitive gamification.

## Positioning

A neighboring reading app cannot truthfully combine all four pillars:

1. **Workbook-bound tutoring**: Every digital path, live lesson, Storytime activity, and payment entitlement maps to a physical workbook (`ClassBookCycle`) delivered by the tutor, with printed QR URLs preserved verbatim.
2. **LINE-native family commerce**: Discovery, PDPA guardian consent, PromptPay/card checkout, reminders, and study happen inside LINE LIFF with zero app-store install friction.
3. **Synchronous 18-phase live teaching + solo AI follow-up**: One classroom runs on a tutor's projector while students answer on phones (including 7 playable interactive mini-games), then continue solo with Reedy AI voice practice and Storytime home practice.
4. **Auditable Thai-local tutor economy**: Integer-satang ledger math, continuous differential MLM commission, 3%/15% withholding tax snapshots, and Makers-Checkers payouts.

## Operating Context

- **Curriculum Catalog** (from `conductor/product.md` & `learning.books`):
  - **Reading Advantage / Primary Advantage**: 5 series, 32 books, 448 articles total (Origins A1 L1–3, Quest A2 L4–6, Adventure B1 L7–9, Hero B2 L10–12, Legend C1 L13–15). V1 commercial launch targets Levels 1–6 (Origins + Quest).
  - **Storytime Advantage Pilot**: **Level 2, Unit 1, Student Book** (`apps/storytime/content/l2`). 8 weeks total / **40 half-hour teaching periods** (5 days/week). Weeks 1–7 contain **21 distinct home activities** (3 per week: `book` read-along, `decodable` phonics, `song`). Week 8 is a review week revisiting published Weeks 1–7 (unpublished `w08` draft file is never loaded). Level 2 Unit 2 (Weeks 9–16) remains `draft` and out of pilot scope.
- **Timezone & Cutoff**: All user-facing dates/times, calendar weeks, attendance snapshots (`ClassMeeting.meetingDate`), and monthly MLM settlement cutoffs operate in **Asia/Bangkok (ICT, UTC+7)**.
- **Pricing & Discounts**: Default package price is **`฿3,000`** (`Class.packagePriceMinor @default(300000)` satang — updated from the Feb 2026 planning doc estimate of ~฿2,500). Tutors enter class prices in baht (`> 0` and `≤ 10,000`); requests transmit integer satang. Re-up discount is 10% (7% from tutor volume, 3% from company margin). Admin discount codes for N seats issue N single-use codes.
- **Official Communication**: In-app chat (`Conversation` / `Message`) is the system of record; LINE Official Account (`@readingadvantage`) handles push reminders (`NotificationDelivery`) with deep-linking.

## Capabilities and Constraints (Non-Negotiable Invariants)

### Business, Ledger & Privacy Invariants

1. **Integer Satang Ledger Math**: Every monetary value in `finance_mlm` and `learning` (`packagePriceMinor`, `amountMinor`, `refundedAmountMinor`, `grossAmountMinor`, `vatAmountMinor`, `netAmountMinor`, `payoutAmountMinor`, `withholdingTaxMinor`, `netPayoutMinor`, `badgeBonusMinor`) is stored and calculated as **integer satang (`BigInt`)** in THB only. High-precision internal math rounds only at final tutor-period payout.
2. **MLM Differential Commission**: Uses the exact actual post-discount paid THB amount (no artificial multipliers). Class owner receives direct reward; network bonus uses the continuous differential tree formula `rate(V) = IF(V >= 20000, B1*(1-0.3^(1+LOG(V/20000,5)))/0.7, 0.4 + V/200000)`. Monthly cadence (ICT); ≥ 1 individual sale/month for activity eligibility (inactive nodes compressed); no upline changes after activation (`sponsorLockedAt`); no reserve/holdback in V1; refunds/chargebacks claw back in the next settlement period.
3. **Makers-Checkers Finance Approvals**: Manual `Adjustment` records and `SettlementRun` payout releases require explicit approval by a separate checker (`createdBy` vs `approvedBy`), with full `AuditEvent` trail and velocity/fraud flagging (`FraudFlag`). Withholding tax snapshots `taxResidency` (`RESIDENT` 3%, `NON_RESIDENT` 15%).
4. **Omise Webhooks & Idempotency**: PromptPay and card payments use Omise with idempotent webhook processing (`PaymentEvent.providerEventId` unique, `PaymentIntent.idempotencyKey` unique). Unpaid/revoked book entitlements block Storytime and lesson access immediately even if class enrollment remains active.
5. **PDPA Guardian Consent Logs**: Under-18 learners require verified guardian info and consent (`GuardianConsent`) before payment and contact features. Versioned user consent (`UserConsent`) records acceptance timestamps. Raw voice audio and transcripts in `AiVoiceSession` are **never persisted** — only derived feedback/scores.
6. **Separation of Attendance vs. Teaching vs. Practice**: Scheduled attendance (`ClassMeeting` / `AttendanceRecord`), Storytime taught periods (`StorytimeTeachingDay`, 0–40), and student home completions (`StorytimeCompletion`, 0–21) have strictly separate totals and tables.

### Legacy URLs, Games & Platform Invariants

1. **Printed Workbook QR URLs & Legacy Routes Preserved Unchanged**:
   - `/progress`, `/schedule`, `/chat`, `/payment/history`, `/guardian`, `/support`, `/lesson/*`, `/study/*`, `/student/read/*`, `/enroll` (plus `/courses/*`, `/consent`, `/privacy`, `/terms`, `/notifications`, `/interactive/*`, `/voice-practice`).
   - Unknown/retired legacy links resolve through `LegacyLinkMapping` or log into `UnresolvedLegacyLink` with a graceful recovery/support page.
2. **7 Playable Interactive Mini-Games**:
   - Vocabulary: `dragon-flight`, `wizard-vs-zombie`, `enchanted-library`, `rune-match`
   - Sentence: `castle-defense`, `potion-rush`, `rune-forge-chamber`
   - Keep existing artwork, mechanics, and `data-motion="full"`; games must **never** read `--answer-*` or presenter option styles. (16 additional entries in `LIVE_LESSON_GAMES` remain disabled/coming-soon.)
3. **LINE Login Brand Rule**: Official `#06C755` background, white text, official LINE SVG mark, no clay ledge (documented brand exception; 2.26:1 contrast accepted by delegation).
4. **Low-End Android / LINE WebView Performance**: No `backdrop-filter` on scrolling surfaces; motion strictly `transform`/`opacity` respecting `prefers-reduced-motion`; self-hosted fonts preloaded ≤ 110 KB; `student-liff` builds with Webpack.
5. **Zero Breaking DB Schema Migrations**: All Overhaul 2.0 gamification, cockpit, and command-center views operate on the existing Prisma schema (additive indexes only if needed by CTO RFC).

## Safe-V1 Gamification Derivation Rules

Overhaul 2.0 introduces tactile Duolingo-inspired motivation for kids **with zero new DB tables and zero breaking schema migrations**. Every gamification metric is deterministically derived on read from existing tables:

| Metric | Thai Label | Allowed Existing DB Sources | Safe-V1 Derivation Rule |
| --- | --- | --- | --- |
| **Stars** | `ดาว` | `StorytimeCompletion`, `AssessmentAttempt` (`submittedAt != null`), `AiVoiceSession` (`status` completed / `consumedSeconds > 0`), `SessionParticipant` / `SessionAnswer` (`InteractiveSession`), `Article` catalog mapping | Weighted earned stars per completed activity: **1 star** per finished Storytime activity (`book`/`decodable`/`song`, max 21/book) or completed reading article (`done` / submitted post-assessment); **1 bonus star** for participating in a live `InteractiveSession` (score > 0 or answered ≥ 1); **1 star** per completed `AiVoiceSession` (≥ 30s spoken). Never subtracted; stars only grow. |
| **Adventure Path Progress** | `เส้นทางการเรียนรู้` | `ClassBookCycle`, `Article`, `AssessmentAttempt`, `StorytimeCompletion`, `StorytimeTeachingDay` | Unified node list per active `ClassBookCycle`: for **RA books**, sequential `Article` nodes (`done` / `current` / `locked` via sequential unlock rule, plus milestone node at 50% and final book node at 100%); for **Storytime books**, 8 week nodes (Weeks 1–7 showing 0–3 completed parts from `StorytimeCompletion` and tutor pace marker from `StorytimeTeachingDay`; Week 8 = Review node unlocked once ≥ 1 week is launchable). |
| **Weekly Streak** | `สัปดาห์ต่อเนื่อง` | `SessionParticipant.joinedAt`, `AssessmentAttempt.submittedAt`, `StorytimeCompletion.completedAt`, `AiVoiceSession.startedAt` (reusing existing `weekStreak` contract) | Count of consecutive ICT (`Asia/Bangkok`) calendar weeks ending this week (or last week while current week is still open) containing ≥ 1 learning event. Displayed **only** when `weekStreak > 0`. Zero broken-heart/punishment mechanics; returning after a gap simply starts counting at week 1 again. |
| **Trophy Badges** | `ถ้วยรางวัล` | Derived from the counts above + `ClassBookCycle` completion | Deterministic unlocked shelf (never locked-shaming): e.g., **First Step** (1st article or Storytime activity), **Voice Buddy** (1st completed `AiVoiceSession`), **Live Star** (1st `InteractiveSession` joined), **Song & Phonics Trio** (all 3 parts done in any Storytime week), **Halfway Explorer** (≥ 50% of active book cycle), **Book Finisher** (100% of active book cycle), **Steady Reader** (`weekStreak >= 3`), **Week 8 Reviewer** (Storytime review week visited/all 7 weeks completed). |

**Explicit Non-Goals for Safe-V1 Gamification**: No hearts/lives, no energy paywalls, no streak-freeze purchases, no global public leaderboards comparing kids across classes, no shaming messages when a child misses a day, and no artificial XP inflation stored in mutable ledger columns.

## Brand Commitments

- **Reedy** (orange cat mascot with headphones in a jade `#007352` hoodie): Primary companion across Student and Storytime surfaces, plus Tutor empty states and Presenter screens. Never recolored, never cropped, never placed over tap targets or the LINE button, never shown in Admin Console.
  - `ReedyMini` keeps 5 moods: `happy`, `oops`, `calm`, `sleepy`, `cheer`. Full `voice-practice` Reedy adds conversational states (`idle`, `connecting`, `listening`, `thinking`, `speaking`, `muted`, `reassuring`, `celebrating`).
- **TA Monogram Logo**: Flat jade `#007352` rounded square with outlined `TA` mark (constant across light/dark themes).
- **Voice & Experience Direction**:
  - **Student & Storytime**: *Reedy + Duolingo + Pango* — winding Adventure Learning Path, tactile 3D clay controls, micro-steps, instant joyful celebration, warm storybook charm, low stress, generous 48px tap targets.
  - **Tutor & Admin**: *Linear / Stripe precision* — calm warm paper surfaces, fast scannability, tabular numerals, clear hierarchy, high-trust financial clarity.
- **Visual Spec Authority**: Detailed colors, typography (`Kodchasan`, `Noto Sans Thai Looped`, `Noto Sans Thai`), tokens, and components live in `DESIGN.md` and `docs/design/v2-reedy-universe/{tokens-v2,components-v2}.md`.

## Evidence on Hand

- Live Prisma schema across `identity`, `learning`, `finance_mlm` (`packages/database/prisma/schema.prisma`).
- Verified Storytime L2 Unit 1 pilot integration (`docs/storytime-migration.md`) covering 7 published weeks + Week 8 review, HMAC signing, single-use launch handoff, and session revocation on local PostgreSQL + 390×844 Edge verification (1 Dec 2026).
- Existing redesign foundation (`docs/design/redesign-2026-11/README.md`, `patterns.md`) with delegated owner decisions from 2026-11-10.
- 7 additive v2 DB read indexes landed on `main` (`packages/database/prisma/migrations/20261222085144_add_v2_read_indexes/migration.sql`, commit `a08a1827`) covering `/v1/student/learning-home`, `/v1/tutor/cockpit`, and finance payment reads with zero breaking schema changes.
- Role-gated Admin Global Search (`GET /v1/admin/search`, wired into `Cmd+K` `AdminCommandPalette`) and 30-day `Asia/Bangkok` (ICT) `dailyPayments` time-series chart (`GET /v1/admin/overview` + `DailyPaymentsChart`, integer satang) landed on `main` (commits `1ed9e99e`, `796385de`).
- Opt-in monthly settlement auto-draft scheduler automation (`ta-monthly-settlement-draft` via `INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh`, synced `infra/cloud-scheduler/settlement-cron.yaml`, automatic `^ta-` monitoring coverage, hardened idempotent `autoRunSettlement` with `PREVIEW` audit trail and 3-timezone ICT tests, and updated `docs/runbooks/settlement-runbook.md` / `monitoring-alerts.md`), verified locally via `DRY_RUN=1` and Vitest.
- **Explicit Absences (do not fabricate)**:
  - Monthly settlement auto-draft Cloud Scheduler job (`ta-monthly-settlement-draft`) is repo-ready and opt-in via `INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh` (verified locally via `DRY_RUN=1`; strictly `DRAFT`-only with human Makers-Checkers intact), but has **not** yet been applied to live GCP production — manual runs remain the live default until Finance/Owner sign-off.
  - Storytime L2 Unit 2 (`w09`–`w16`) is still `draft`; physical Unit 1 print delivery date/stock is pending after New Year 2027.
  - 16 non-playable catalog games are not implemented yet.

## Product Principles

1. **First value in seconds, zero confusion** — Every screen leads with the one thing the user came to do (next lesson on the path, next class to teach, top triage queue), comprehensible within 3 seconds in plain Thai.
2. **Encourage, never punish** — Kids aged 7–15 learn best without fear. Celebrate factual progress; treat wrong answers, missed days, and slow networks warmly with clear next steps.
3. **One truth across four apps** — Enrollment, money, teaching days, attendance, and completions share single canonical models and Thai terminology from Student through Admin.
4. **Trust parents and tutors with clarity** — Parents always see receipts, PDPA consent, and real learning progress; tutors always see exact baht/satang math, withholding rates, and class readiness.
5. **Preserve what families hold in their hands** — Printed workbook QR codes, legacy bookmarked routes, and proven mini-games never break during visual or IA evolution.

## Accessibility & Inclusion

- Target standard: **WCAG 2.1 AA** in both Light and Dark (Night-Green) modes (text ≥ 4.5:1, UI ≥ 3:1; LINE `#06C755` login button is the only accepted brand exception).
- Touch targets: **≥ 48px** generous primary targets for kids in Student/Storytime; **≥ 44px** universal touch floor (Admin 36px desktop controls expand to 44px under `pointer: coarse`).
- Status is **never** color alone: always color + icon/dot + Thai word. Answer tiles A–D always carry distinct letter + shape.
- Thai-first readability: looped reading face (`Noto Sans Thai Looped`) for young learners, body `line-height ≥ 1.6`, minimum `12px` text, `tabular-nums` for aligned/ticking figures, `Asia/Bangkok` wall-clock timestamps.

## Open Decisions

1. Physical print date, confirmed stock, and commercial go-live date for Storytime L2 Unit 1.
2. Storytime L2 Unit 2 publication readiness and pricing.
3. Production sign-off and live GCP execution of the opt-in monthly settlement auto-draft scheduler (`INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh` → `ta-monthly-settlement-draft`; manual console run remains live default until approved).
4. Hardware verification on real classroom projector (1080p/720p, lit room) and TV for light-paper presenter & A–D tile separation.
5. Physical Android/iPhone install check for Tutor PWA home-screen label (`TA ครูผู้สอน` vs shortened `TA ครู`).
6. External brand asset refresh outside the repo (LINE OA profile, LIFF channel icon, rich menu, Google consent screen, Omise merchant icon).
