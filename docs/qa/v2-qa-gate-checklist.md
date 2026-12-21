# Tutor Advantage 2.0 — Independent Adversarial Quality Gate Checklist

> **Status:** Wave 1 Quality Gate Specification (Ready for Milestone 1+ & Wave 6 Execution)
> **Owner:** Div 5 — VP of QA, Accessibility & SecOps (`@qa-secops`)
> **Branch:** `overhaul/tutor-advantage-2.0` (local only — **NEVER `git push`**)
> **Companions:** [PRODUCT.md](../../PRODUCT.md) · [DESIGN.md](../../DESIGN.md) · [tokens-v2.md](../design/v2-reedy-universe/tokens-v2.md) · [components-v2.md](../design/v2-reedy-universe/components-v2.md) · [flows.md](../design/v2-reedy-universe/flows.md) · [copy-glossary.md](../design/v2-reedy-universe/copy-glossary.md) · [v2-platform-rfc.md](../architecture/v2-platform-rfc.md)

Every milestone gate and the final Wave 6 release audit MUST run independently against real builds, real outputs, and real diffs. Zero loosened assertions, zero skipped P0/P1 failures, and zero repo `package.json` mutation for test tooling.

**Severity Standard (from Impeccable Audit):**
- **P0 Blocking:** Prevents task completion, breaks a non-negotiable business/security invariant, or corrupts ledger/auth/consent/media isolation. Immediate **NO-GO**.
- **P1 Major:** WCAG 2.1 AA violation, responsive overflow/tap-target failure, LINE WebView perf budget breach, unhandled crash/state loss, or missing test coverage on a high-risk path. Must fix before release.
- **P2 Minor:** Non-blocking visual/copy/UX friction with workaround; document clearly with `file:line`.
- **P3 Polish:** Low-impact polish opportunity; keep list short so P0/P1 stay prominent.

---

## 1. Exact Automated Test Matrix (Windows PowerShell 5.1)

> **Shell rule:** Use `;` (never `&&`/`||` in PowerShell 5.1) and inspect `$LASTEXITCODE` after each step.
> **Runtime caveat:** Host runs Node `v24.16.0` / npm `11.13.0`, whereas root `package.json` `engines` specifies `>=22.23.4 <23` and Docker images use `node:22.23.4-slim`. Verify zero Node-24-only APIs are introduced.

| # | Gate | Exact Command (PowerShell 5.1) | Pass Criteria | Baseline / Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build shared packages** | `npm run build:packages` | Exit `0` | Builds `shared-config`, `database`, plus Wave 1+ `design-tokens` & `api-client` (RFC §1). Baseline (`shared-config` + `database`): `3.78s`. |
| 2 | **WCAG 2.1 AA Contrast** | `node packages/design-tokens/scripts/verify-contrast.mjs` *(and `npm run contrast:check` once wired)* | Exit `0`, **0 failing pairs** | Checks Light & Dark across all 4 apps incl. Storytime, Adventure Path, A–D answer tiles. Only allowlisted exception: `--on-line` (`#ffffff`) on `--line-green` (`#06c755`, 2.26:1). |
| 3 | **OpenAPI Contract Check** | `npm run contract:check` | Exit `0` | Baseline: `0.57s`. Confirms `/v1/student/learning-home`, `/v1/tutor/cockpit`, and all existing routes match service code & `packages/contracts/openapi/learning.v1.yaml`. |
| 4 | **Typecheck (`tsc`) × 4 apps + `packages/ui`** | `npx tsc --noEmit -p apps/student-liff/tsconfig.json; if ($LASTEXITCODE -ne 0) { exit 1 }; npx tsc --noEmit -p apps/tutor-pwa/tsconfig.json; if ($LASTEXITCODE -ne 0) { exit 1 }; npx tsc --noEmit -p apps/admin-console/tsconfig.json; if ($LASTEXITCODE -ne 0) { exit 1 }; npx tsc --noEmit -p apps/storytime/tsconfig.json; if ($LASTEXITCODE -ne 0) { exit 1 }; npx tsc --noEmit -p packages/ui/tsconfig.json` | Exit `0` on all 5 targets | Root `package.json` has no top-level `tsc` script; run each `tsconfig.json` explicitly. Also run `tsc --noEmit` on `services/learning-service/tsconfig.json` when backend changes touch it. |
| 5 | **ESLint × 4 apps** | `npm run lint` | Exit `0`, 0 errors | Runs `student-liff`, `tutor-pwa`, `admin-console`, `storytime`. Check no new `eslint-disable` suppressions hide hook/a11y bugs. |
| 6 | **Unit Tests (`vitest`)** | `npx vitest run` | Exit `0`, 0 failing tests | Baseline (`4cfcc337`): 326/328 files (`3,537 passed`, 2 skipped, 2 parallel CPU timeouts in `AIEvaluator.test.ts` & `openapi-contract.test.ts` that passed **63/63 in `2.38s`** isolated). If timeouts recur, classify via isolated re-run (`npx vitest run <file>`) and report exact counts — never silently ignore real failures. |
| 7 | **Cross-Timezone Matrix (3 TZs)** | See PowerShell loop below (`Asia/Bangkok`, `UTC`, `Asia/Tokyo`) | Exit `0` in all 3 TZs | Critical for ICT (`UTC+7`) weekly streak boundaries, attendance `meetingDate`, and monthly MLM settlement cutoffs (`getIctMonthWindow`, `formatIctPeriodMonth`). |
| 8 | **Integration Tests (Postgres `5433`)** | Confirm `.env.integration` points to disposable test DB on `localhost:5433` (**never read/log secrets**, **never prod!**); run `npm run test:integration` | Exit `0` on all files in `tests/integration/*.test.ts` | CTO `#7` verified `postgresql-x64-16` running on **`5433`** (`5432` closed), `.env.integration` exists. Suite runs sequentially (`fileParallelism: false`): `assessment`, `full-flow`, `storytime`, `storytime-purchase`. |
| 9 | **Build Microservices** | `npm run build:services` | Exit `0` | Builds packages + `identity-service`, `learning-service`, `finance-mlm-service`. |
| 10 | **Production Build × 4 Apps (Webpack for `student-liff`)** | `npm run build` | Exit `0` on all 4 apps | Confirm `apps/student-liff/package.json` `"build"` is `"next build"` (**Webpack**, NEVER `--turbopack`!). Verify `apps/storytime/.next/standalone/apps/storytime/app/look/fonts/OFL-*.txt` exists after build (`OFL-Kodchasan.txt`, `OFL-NotoSansThaiLooped.txt`). |
| 11 | **Coverage Thresholds (Wave 6)** | `npm run test:coverage` | Exit `0` | Enforces `vitest.config.ts` minimums (global: 44% stmt / 40% br / 49% fn / 45% ln; `settlementService.ts`: 70% stmt / 60% br). |

**Cross-Timezone Verification Script (PowerShell 5.1):**
```powershell
foreach ($tz in @("Asia/Bangkok", "UTC", "Asia/Tokyo")) {
  Write-Host "=== TZ=$tz ==="
  $env:TZ = $tz
  npx vitest run services/finance-mlm-service/src/services/commissionService.test.ts `
    services/learning-service/src/controllers/ `
    packages/api-client/src/ `
    apps/student-liff/src/ `
    apps/storytime/
  if ($LASTEXITCODE -ne 0) { Remove-Item Env:TZ -ErrorAction SilentlyContinue; throw "TZ=$tz failed" }
}
Remove-Item Env:TZ -ErrorAction SilentlyContinue
```

*(Note: Once `learning-home` and `tutor/cockpit` tests land, confirm their exact paths are matched by the command above. Also test `TZ` on `node` directly because Node 22+ honors `process.env.TZ` on Windows for `Intl.DateTimeFormat` and `Date` offsets.)*

**Test Flake & Bug Discipline (from `playwright-qa`):**
- Classify every failure before filing: **App Bug**, **Test Bug**, **Flake**, or **Environment**.
- Quantify flakiness numerically (`--repeat-each=20` or N/M runs), never "sometimes".
- Never delete a failing test or loosen an assertion to pass a gate.
- Prove new guard tests can fail by verifying the negative boundary / broken state once.

---

## 2. Zero-Mutation Playwright Verification (System Chrome & Edge)

**Hard Rule:** Do **NOT** install Playwright into repo `package.json`, `package-lock.json`, or `apps/*/package.json`.

### Verified Environment Probe (Executed 2026-12-21)

| Probe Target | Result | Details |
| --- | --- | --- |
| System Edge | **PASS** | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` — version `159.0.4402.72`; headless Thai UTF-8 render (`สวัสดี`), `scrollWidth=390`, `clientWidth=390`. |
| System Chrome | **PASS** | `C:\Program Files\Google\Chrome\Application\chrome.exe` — version `159.0.8154.112`; headless Thai UTF-8 render (`สวัสดี`), `scrollWidth=390`, `clientWidth=390`. |
| Python Playwright | **PASS** | `C:\Users\fukus\AppData\Local\Programs\Python\Python312\Scripts\playwright.exe` (`from playwright.sync_api import sync_playwright` works out of the box with zero downloads!). |
| Node `playwright` / `playwright-core` | Missing in repo | `$env:LOCALAPPDATA\ms-playwright` has no cached Chromium — drive system Edge/Chrome via `executable_path` / `executablePath`. |

### Preferred Execution Pattern (Python Playwright — Zero Repo Mutation)

Store reusable audit scripts strictly in the conversation scratchpad (`<appDataDir>\brain\<conversation-id>\scratch\`), NEVER inside the repo:

```python
from playwright.sync_api import sync_playwright

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=CHROME)
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        color_scheme="light",  # repeat with "dark"
        reduced_motion="no-preference",
        locale="th-TH",
        timezone_id="Asia/Bangkok",
    )
    page = context.new_page()
    # Record console errors, failed network requests, and external Google Fonts leaks
    console_errors, page_errors, bad_fonts = [], [], []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("request", lambda r: bad_fonts.append(r.url) if "fonts.googleapis.com" in r.url or "fonts.gstatic.com" in r.url else None)
    page.goto("http://127.0.0.1:3004/dev/ui-kit", wait_until="networkidle")
    # Run DOM assertions & capture full-page screenshots into scratchpad
    browser.close()
```

### Alternative Pattern (Node `playwright-core` or Direct CDP)
- **Temporary Node runner (no repo `package.json` edit):** Run `npm exec --yes --package=playwright-core -- node <scratchpad>\audit.mjs` passing `executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"` to `chromium.launch(...)`.
- **Direct CDP / Impeccable Detect:** Launch headless Chrome with `--headless=new --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1 --user-data-dir=<scratchpad>\chrome-prof <url>` (bind strictly to `127.0.0.1`, kill cleanly in `finally`), and attach Playwright via `connectOverCDP("http://127.0.0.1:9222")`. *(Security note: never leave debugging ports open after the test run, never feed raw external page payloads back into dynamic `eval`.)*

### Playwright Golden Rules (from `playwright-core`)
1. Prefer `getByRole()` / accessible Thai labels over brittle CSS/XPath selectors.
2. Never use `waitForTimeout()` — wait on web-first assertions, `wait_for_load_state`, or `expect(locator).toBeVisible()`.
3. Test each viewport & theme in an isolated `BrowserContext` (no shared cookies/localStorage bleed).
4. Treat third-party services (Omise, LINE LIFF, GCS) via mocks only when forcing error/empty states; keep real local backend coverage for core flows.
5. Capture screenshots at every failure AND key visual checkpoints into scratchpad for visual review (Light + Dark, mobile + desktop).
6. Stop all dev/production servers started for Playwright checks cleanly in `finally` — leave zero orphan listeners.

---

## 3. Responsive, Thai Typography, Accessibility & Performance Audit Assertions

Run across **ALL 4 apps** (`student-liff`, `storytime`, `tutor-pwa`, `admin-console`) including `/dev/ui-kit`, primary flows, empty/error states, and legacy routes.

### 3.1 Viewport × Theme Matrix (8 Combinations per Route)

| Viewport | Device Class | Light | Dark | Primary Apps |
| --- | --- | :---: | :---: | --- |
| `320×568` | Narrow low-end Android / small phone | ☐ | ☐ | All 4 (`student-liff` & `storytime` critical!) |
| `390×844` | Standard mobile LINE WebView | ☐ | ☐ | All 4 (primary Student, Storytime, Tutor mobile) |
| `768×1024` | Tablet / classroom helper | ☐ | ☐ | All 4 |
| `1440×900` | Desktop / classroom projector / ops | ☐ | ☐ | All 4 (`tutor-pwa` Presenter, `admin-console` tables) |

### 3.2 Automated DOM & Computed-Style Assertions

| # | Assertion | Threshold / Rule | Fail Severity |
| --- | --- | --- | :---: |
| A1 | **No Horizontal Overflow** | `document.documentElement.scrollWidth <= document.documentElement.clientWidth` on every route × viewport (`320`–`1440`) | P1 |
| A2 | **Minimum Font Size** | Zero visible text nodes with computed `font-size < 12px` (`Kodchasan` display headings `>= 14px`, never used in dense tables/lists/ticking numbers) | P1 |
| A3 | **Thai Body Line-Height** | Computed `line-height / font-size >= 1.6` on Thai body copy (`p`, `li`, `dd`, form descriptions, chat bubbles, storybook text) — protects upper vowels & tone marks (`่ ้ ๊ ๋ ิ ี ุ ู`) | P1 |
| A4 | **Font Synthesis Disabled** | Computed `font-synthesis` is `none` on `body` (prevents faux bold mangling Thai glyphs) | P1 |
| A5 | **Zero External Font Requests** | `0` network requests to `fonts.googleapis.com` / `fonts.gstatic.com`; all fonts served from self-hosted `next/font/local` WOFF2 | P1 |
| A6 | **Font Preload Budget** | Total `<link rel="preload" as="font">` transfer bytes **`<= 112,640 B` (110 KB)** per route (`student-liff` & `storytime`: `notoLooped` `preload: true` = `102.3 KB`, `kodchasan` `preload: false`) | P1 |
| A7 | **Touch Target Floor — Standard** | Every interactive control (`button`, `a`, `input`, `select`, `[role="button"]`, `[role="tab"]`) has bounding box **`>= 44×44 px`** on mobile (`320`/`390`) unless explicit inline text link | P1 |
| A8 | **Touch Target Floor — Adventure Path & Storytime** | Every `PathNode`, lesson action sheet CTA, and Storytime interactive control has **`>= 48×48 px`** bounding box (`--touch-min: 48px`) | P1 |
| A9 | **Zero `backdrop-filter` on Scrolling Surfaces** | `0` elements outside the 6 untouched mini-games use non-`none` `backdrop-filter` / `-webkit-backdrop-filter` (check static CSS + computed styles!). Also verify CTO flag `apps/storytime/app/look.css:83` (`filter: blur(6px)` on fixed `main[data-place]::before`) is removed/replaced with pre-blurred or scrim background for low-end Android | P1 |
| A10 | **GPU-Only Motion & Reduced Motion** | Keyframes/transitions animate `transform` / `opacity` only (no width/height/top/left/filter thrashing). Under `prefers-reduced-motion: reduce`, non-essential animations collapse gracefully while preserving state change & hierarchy (no blanket `0.01ms` kill that breaks feedback!) | P1 |
| A11 | **No Raw Hex or Frozen Legacy Leaks Outside Games** | Source scan across `apps/{student-liff,storytime,tutor-pwa,admin-console}` (excluding the 6 untouched mini-games & `dist/legacy-games-compat.css`): **0** references to `--neutral-50..900`, `--accent-{amber,red,blue,purple,emerald}*`, Storytime retired `#92400e`/`#fcd34d`/`#6b3a14`/`--sq-*`/`--st-amber`/`--st-brown`, Sarabun/Fredoka/Mitr fonts, or ad-hoc hex outside semantic tokens (allow explicit `#06c755` LINE mark & Reedy SVG assets) | P1 |
| A12 | **Dark-Mode `--on-brand` & Contrast** | Every button/pill using `--brand-solid` (`#3ccf98` dark) renders dark ink **`#062a21`** (`7.77:1`), NEVER `text-white`! All rendered text `>= 4.5:1` (`>= 3.0:1` large text / UI borders / focus rings) | P1 |
| A13 | **Sunshine Reward Discipline** | Max **1** `--accent-solid` (`#ffc72c`) reward group per view (excluding Answer Tile C in live quiz & Storytime `[data-done-badge]` earned discs) | P2 |
| A14 | **Color-Vision Safety & Status Clarity** | Every status indicator = `color + dot/icon + Thai word` (never color-only!). Quiz answer tiles A–D keep distinct shapes + letters + CVD-safe colors (never red for kid wrong answers in practice) | P1 |
| A15 | **Keyboard, Focus & Semantic HTML** | Visible `3px` focus ring (`--focus-ring`) on Tab traversal; skip-to-content / landmark roles (`main`, `nav`, `header`); proper `h1`–`h3` order; `CommandPalette` supports `Cmd+K` / `Escape` / Arrow keys; dialogs/sheets trap & restore focus; every icon-only button has Thai `aria-label`; images have meaningful `alt` | P1 |
| A16 | **Zero Console / Hydration / 4xx-5xx Errors** | `0` React hydration mismatches, `0` uncaught `pageerror`, `0` unexpected console errors, `0` broken images (`naturalWidth === 0`), `0` 404 font/icon assets | P1 |

### 3.3 Quick Static Hygiene Scan Commands (PowerShell 5.1)

```powershell
# 1. Non-game backdrop-filter / backdrop-blur check
Get-ChildItem apps,packages/design-tokens,packages/ui -Recurse -Include *.css,*.ts,*.tsx |
  Where-Object { $_.FullName -notmatch 'node_modules|\.next|dist\\|components\\games|games-runtime|TeachingGame|legacy-games-compat' } |
  Select-String -Pattern 'backdrop-filter|backdrop-blur'

# 2. Frozen legacy ramps & retired Storytime brown/amber/font leaks
Get-ChildItem apps,packages/ui -Recurse -Include *.css,*.ts,*.tsx |
  Where-Object { $_.FullName -notmatch 'node_modules|\.next|dist\\|components\\games|games-runtime|\.test\.' } |
  Select-String -Pattern '--neutral-[0-9]|--accent-(amber|red|blue|purple|emerald)|--st-amber|--st-brown|--sq-cream|Sarabun|Fredoka|Mitr|#92400e|#6b3a14'

# 3. Storytime fixed blur check (RFC #7 flag)
Select-String -Path apps/storytime/app/look.css -Pattern 'filter:\s*blur'

# 4. Verify student-liff build script stays on Webpack (NOT --turbopack)
Select-String -Path apps/student-liff/package.json -Pattern '"build"'

# 5. Verify Tailwind v4 @source relative depth (4 up for src/app, 3 up for storytime/app)
Select-String -Path apps/student-liff/src/app/globals.css,apps/tutor-pwa/src/app/globals.css,apps/admin-console/src/app/globals.css,apps/storytime/app/globals.css -Pattern '@source'
```

### 3.4 Human/UX Evaluation Rubric (from Impeccable `audit.md` & `critique-rubric.md`)

During Milestone QA & Wave 6, score the rendered build on:
1. **Impeccable 5-Dimension Audit Health Score (`/20`):** Accessibility (`0–4`), Performance (`0–4`), Theming (`0–4`), Responsive Design (`0–4`), Implementation Integrity (`0–4`). Target: **`>= 18/20` (Excellent)**.
2. **Cognitive Load Checklist (8 items):** Single focus, chunking (`<= 4` items/group), grouping, visual hierarchy, one thing at a time, minimal choices (`<= 4`), working memory, progressive disclosure. Target: **`0–1` failed items**.
3. **Thai Microcopy & Reedy Voice Check (from `copy-glossary.md`):** 3-second comprehension; Reedy uses `ค่ะ`, UI neutral `นะ`; zero punitive/shaming copy; authored line breaks intact at `320px`; zero orphan words; `weekStreak` hidden when `0`; Reedy NEVER shown in Admin Console.
4. **Persona Walkthroughs:** Test critical flows as **Casey** (one-handed mobile kid/parent on slow Android), **Jordan** (first-time parent enrolling), **Sam** (keyboard/screen-reader user), **Alex** (impatient tutor/admin using `Cmd+K`), and **Riley** (deliberate edge-case tester: 0 classes, Storytime-only, pending payment, mid-flow refresh, very long Thai names).

---

## 4. Non-Negotiable Security & Business Invariant Checklist

> Apply Trail of Bits `differential-review` (risk-first triage, git blame on removed guards, blast radius, concrete attack scenarios), `sharp-edges` (dangerous defaults, silent bypasses, stringly-typed auth, zero/empty/negative edge cases), and `fp-check` (trace full source-to-sink before declaring TRUE/FALSE POSITIVE).

### 4.1 Untouched Files Diff Gate (6 Mini-Games + `avatar.tsx`)

Run before **every** milestone merge and at Wave 6 sign-off:

```powershell
git diff main -- `
  apps/student-liff/src/components/games/vocabulary/dragon-flight `
  apps/student-liff/src/components/games/vocabulary/wizard-vs-zombie `
  apps/student-liff/src/components/games/vocabulary/enchanted-library `
  apps/student-liff/src/components/games/vocabulary/rune-match `
  apps/student-liff/src/components/games/sentence/castle-defense `
  apps/student-liff/src/components/games/sentence/potion-rush `
  apps/student-liff/src/components/ui/avatar.tsx
```

- **Pass criterion:** **Empty stdout** (exit `0`, **0 lines changed**). Any diff requires explicit CEO approval + full gameplay regression.
- Also verify games NEVER read `--answer-*` tokens and keep `data-motion="full"`:
  ```powershell
  Select-String -Path (Get-ChildItem apps/student-liff/src/components/games -Recurse -Include *.ts,*.tsx,*.css | Where-Object { $_.FullName -notmatch '\.test\.' }) -Pattern '--answer-'
  ```
- Also confirm all 17 non-playable entries in `LIVE_LESSON_GAMES` remain disabled.

### 4.2 Security, Privacy & Business Ledger Invariants

| # | Invariant | Authoritative Files | Adversarial Verification Check | Status |
| --- | --- | --- | --- | :---: |
| S1 | **Integer Satang (`BigInt`) Ledger Math** | `packages/database/prisma/schema.prisma`, `services/finance-mlm-service/src/services/commissionService.ts`, `settlementService.ts`, `taxService.ts` | Zero `parseFloat`/floating-point arithmetic stored or summed for THB amounts (`packagePriceMinor`, `amountMinor`, `refundedAmountMinor`, `grossAmountMinor`, `vatAmountMinor`, `netAmountMinor`, `payoutAmountMinor`, `withholdingTaxMinor`, `netPayoutMinor`, `badgeBonusMinor`). `packagePriceSatang` in `/v1/tutor/cockpit` uses `#/components/schemas/NonNegativeSatang`. Check rounding occurs **only** at final `calculatePayoutMinor` (`RATE_SCALE = 1_000_000_000n`). Verify `BADGE_CASH_BONUS_ENABLED = false`. | ☐ |
| S2 | **MLM Differential Commission Formula** | `services/finance-mlm-service/src/services/commissionService.ts` | Formula strictly preserved: `volumeTHB >= 20000 ? baseRate * (1 - 0.3^(1 + log_5(V/20000))) / 0.7 : 0.4 + V/200000`; `<= 0` or `NaN`/`Infinity` returns `0`. Post-discount actual paid THB only. ICT month window exact (`1st 00:00 ICT = prev-day 17:00 UTC`, `last 23:59:59.999 ICT = 16:59:59.999 UTC`). `sponsorLockedAt` immutable after activation. Refund/chargeback clawback carries forward in next period. | ☐ |
| S3 | **Makers-Checkers RBAC & Audit Trail** | `services/finance-mlm-service/src/controllers/settlementController.ts`, `adjustmentController.ts`, `services/finance-mlm-service/src/services/settlementService.ts` | Separate maker (`createdBy`) vs checker (`approvedBy`) enforced on `SettlementRun` & manual `Adjustment`; `isDevMakerCheckerOverrideEnabled` strictly fails closed in non-dev/staging/prod. `ADMIN` vs `FINANCE_CHECKER` RBAC strictly enforced (`STUDENT`/`TUTOR` get `403`, unauth gets `401`). `X-Internal-Key` checked via `isValidInternalKey` (timing-safe). `AuditEvent` written on state transitions. WHT residency snapshot (`RESIDENT` 3% / `NON_RESIDENT` 15%). | ☐ |
| S4 | **Omise Webhooks (Charge & Transfer)** | `services/finance-mlm-service/src/controllers/paymentController.ts`, `transferWebhookController.ts`, `services/omiseService.ts` | HMAC-SHA256 signature verified with `crypto.timingSafeEqual` over `timestamp.rawBody`; fails **closed** (`401`) when `OMISE_WEBHOOK_SECRET` is unset and dev routes disabled! Replayed `providerEventId` & `idempotencyKey` are idempotent. Final transfer statuses (`PAID`, `TRANSFER_FAILED`) never regress. Unpaid/revoked book entitlements block Storytime & lesson access immediately. | ☐ |
| S5 | **PDPA Guardian Consent & Voice Privacy** | `services/identity-service/src/controllers/consentController.ts`, `services/learning-service/src/controllers/*voice*` | Under-18 `STUDENT` requires `dateOfBirth`, `guardianName`, `consentGiven === true`; transactional creation of `GuardianConsent` + `UserConsent` (`GUARDIAN_CONSENT_TYPE`, `CONSENT_STATUS_GRANTED`). Duplicate consent idempotent (`alreadyRecorded: true`). **Raw audio & transcripts in `AiVoiceSession` are NEVER persisted** — check schema, logs, and controllers! | ☐ |
| S6 | **Storytime CSP, Launch Security & Signed Media Isolation** | `apps/storytime/next.config.ts`, `apps/storytime/lib/media/sign.ts`, `apps/storytime/lib/tutor-access.ts` | `/:locale/tutor/:path*` sends exact headers: `Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`. Verify `PRIVATE_BUCKETS` allowlist unchanged, `MEDIA_URL_EXPIRES_S = 900` cap, `expiresIn <= 0`/non-integer throws, `trustedOrigin` rejects userinfo/query/hash on storage endpoint, `weekScope` & `learnerView` prevent cross-week/teacher-prose media leakage, single-use 60s form-POST launch code exchanged into HTTP-only cookie (≤ 4h) and revoked on Tutor logout. Unpublished `w08` draft never loaded! | ☐ |
| S7 | **Admin Console Security Headers & Role Gating** | `apps/admin-console/next.config.ts`, middleware/auth | Production CSP (`default-src 'self'`, `frame-ancestors 'none'`), `HSTS`, `X-Frame-Options: DENY`, `nosniff`, `poweredByHeader: false`, `Permissions-Policy`. `Cmd+K` Quick Jump MUST only list routes permitted by current user role (`ADMIN` vs `FINANCE_CHECKER`) — never expose restricted actions or unauth data! | ☐ |
| S8 | **New BFF Endpoints Auth & Safe-V1 Integrity** | `services/learning-service/src/index.ts`, new `learning-home` & `tutor/cockpit` controllers | `GET /v1/student/learning-home` requires `STUDENT` auth and scopes strictly to `req.user.userId` (no IDOR query param override!). `GET /v1/tutor/cockpit` requires `TUTOR`/`ADMIN` auth and scopes classes strictly to `req.user.userId`. Both keep `/v1/dashboard/summary` and `/v1/student/progress` 100% backward compatible. Safe-V1 Stars/Streak/Badges derived **only** from existing DB tables (zero fabricated numbers, zero breaking Prisma migrations). `StorytimeTeachingDay` (0–40) NEVER mixed into `AttendanceRecord` totals or `StorytimeCompletion` (0–21). | ☐ |
| S9 | **Legacy Printed Workbook QR Routes Preserved** | `apps/student-liff/src/app/**` | Smoke-check HTTP `200`/auth-redirect (never `404`/`500`) on ALL preserved routes: `/progress`, `/schedule`, `/chat`, `/payment/history`, `/guardian`, `/support`, `/lesson/[classId]`, `/study/[id]`, `/student/read/[articleId]`, `/enroll`, `/courses`, `/consent`, `/privacy`, `/terms`, `/notifications`, `/interactive/join`, `/interactive/play`, `/voice-practice`. Unknown legacy links still route via `LegacyLinkMapping` / `UnresolvedLegacyLink`. | ☐ |
| S10 | **LINE Brand Exception & Secrets Hygiene** | All LINE login components, `git diff main --stat`, `git status` | Official `#06C755` fill, white text, official LINE SVG mark, no clay ledge (only allowed contrast exception). Zero committed `.env*`, API keys, service account JSON, tokens, or personal data in diff. Branch stays local (`git log --branches --not --remotes` only; zero `git push`). | ☐ |
| S11 | **No XSS / Injection / SSRF / Client-Bundle Leaks** | All changed `.ts`/`.tsx`/`.css` files | Audit `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, dynamic `href`/`src` (`javascript:` URLs), raw SQL (`$queryRawUnsafe`), unvalidated redirects (Storytime return bar URL!), and confirm `next.config.ts` `images.remotePatterns` has no `**` wildcard. Confirm `@tutor-advantage/api-client` has zero `@line/liff` dependency and zero secrets leaked via `NEXT_PUBLIC_*`. | ☐ |
| S12 | **Storytime Font Licensing & Standalone Tracing** | `apps/storytime/app/look/fonts/` | `Kodchasan-SemiBold.woff2`, `Kodchasan-Bold.woff2`, `NotoSansThaiLooped-Variable.woff2` + renamed **`OFL-Kodchasan.txt`** & **`OFL-NotoSansThaiLooped.txt`** (matching `outputFileTracingIncludes` glob `OFL-*.txt`) present in standalone build output. | ☐ |

### 4.3 Security Diff Review Workflow (Run Before Wave 6 Verdict)
1. Compute changed-file inventory: `git diff --stat main...HEAD`.
2. Classify every changed file by risk (`HIGH`: auth/RBAC/webhook/consent/payment/CSP/media/SQL/new endpoints; `MEDIUM`: business logic/state/navigation/API client; `LOW`: pure tokens/docs/tests).
3. Run `git blame` on any deleted/modified security check or guard clause.
4. For every suspected bug, execute `fp-check` source-to-sink trace before marking `TRUE POSITIVE` or `FALSE POSITIVE`; check exploit chains across combined medium findings.
5. Check `git status --short` confirms no untracked secrets or unowned files (note: `skills-lock.json` is generated by `npx skills add` — keep out of commits or gitignore cleanly).

---

## 5. Wave 6 — CEO 100-Point Release Scorecard Template

Fill out strictly from verified Wave 6 test runs, Playwright screenshots, contrast JSON, and diff audits. **Never estimate or leave blank cells as passing.**

### Release Verdict Thresholds
- **90–100 + 0 P0 + 0 P1:** **GO** (Approved for local release tag / stakeholder demo)
- **75–89 (or any P1 open):** **HOLD** (Conditional — fix listed P1 items & re-verify affected gates)
- **< 75 or ANY P0 open:** **NO-GO** (Reject — block release until remediated and re-audited)

| Category | Max Pts | Verification Source | Key Pass Criterion | Score | Evidence / Notes |
| --- | :---: | --- | --- | :---: | --- |
| **1. Build, Typecheck, Lint & Contracts** | 15 | Matrix #1, #3, #4, #5, #9, #10 | `build:packages`, `contract:check`, `tsc` ×5, `lint` ×4, `build:services`, `build` ×4 (Webpack `student-liff`) all exit `0`; `OFL-*.txt` in Storytime standalone | `__/15` | |
| **2. Automated Unit, Timezone & Integration Tests** | 15 | Matrix #6, #7, #8, #11 | `vitest run` 0 real failures; 3 TZs (`Asia/Bangkok`, `UTC`, `Asia/Tokyo`) green; Postgres `5433` `test:integration` green; coverage thresholds met | `__/15` | |
| **3. Security, Privacy & Business Invariants** | 25 | §4.1 + §4.2 (S1–S12) | 0-line diff on 6 mini-games & `avatar.tsx`; satang/MLM/Makers-Checkers/Omise/PDPA/Storytime CSP & signed media/Legacy QR/LINE `#06C755`/zero XSS/zero secret leaks all PASS | `__/25` | |
| **4. Visual Craft, Tokens & Brand Harmony** | 15 | §3.2 (A11–A13) + Impeccable + Screenshots | Zero legacy/hex/old-font leaks; Light & Dark cohesive across all 4 apps incl. Storytime biome harmonization; Reedy faithful & absent in Admin; max 1 sunshine reward group/view | `__/15` | |
| **5. Responsive Layout & Thai Typography** | 10 | §3.2 (A1–A4) + `320/390/768/1440` screenshots | 0 horizontal overflow on all 4 apps × 4 viewports × 2 themes; no text `< 12px`; Thai body `line-height >= 1.6`; `font-synthesis: none`; clean line breaks | `__/10` | |
| **6. Accessibility (WCAG 2.1 AA) & Touch Ergonomics** | 10 | Matrix #2 + §3.2 (A7, A8, A12, A14, A15) | `verify-contrast.mjs` 0 failing pairs; dark `--on-brand` `#062a21`; targets `>= 44px` (`>= 48px` Path & Storytime); CVD shapes+status words; keyboard/focus/ARIA complete | `__/10` | |
| **7. LINE WebView Performance & UX Clarity** | 10 | §3.2 (A5, A6, A9, A10, A16) + §3.4 | Font preload `<= 110 KB`; 0 Google Fonts requests; 0 non-game `backdrop-filter`; Storytime `look.css:83` fixed; GPU-only reduced-motion-safe animation; 0 console/hydration errors; Cognitive Load `<= 1` fail | `__/10` | |
| **TOTAL** | **100** | | | **`__/100`** | **Verdict: GO / HOLD / NO-GO** |

### Open Findings Summary (Wave 6 Sign-Off Block)
- **P0 Blocking count:** `__` *(Must be `0` for GO)*
- **P1 Major count:** `__` *(Must be `0` for GO)*
- **P2 Minor count:** `__`
- **P3 Polish count:** `__`
- **Untouched-Files Diff (`6 mini-games + avatar.tsx`):** `PASS (0 lines) / FAIL`
- **Local-Only Git Check (Zero `git push`):** `PASS / FAIL`
- **Browser Evidence Used:** `Chrome 159.0.8154.112 / Edge 159.0.4402.72 via Python Playwright (emulated viewports; note any untested real-device gestures)`
- **Auditor Sign-Off:** `@qa-secops` — Date: `YYYY-MM-DD` — HEAD SHA: `<sha>`
