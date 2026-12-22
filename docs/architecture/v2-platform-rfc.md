# Tutor Advantage 2.0 — Platform Architecture RFC (`v2-platform-rfc`)

> **Status:** Wave 0 Architecture Blueprint (Approved for Wave 1+ execution)
> **Owner:** Div 3 — CTO & Principal Systems Architect
> **Branch:** `overhaul/tutor-advantage-2.0` (local only — never `git push`)
> **Date:** 2026-12-21
> **Companions:** [PRODUCT.md](../../PRODUCT.md), [flows.md](../design/v2-reedy-universe/flows.md), [copy-glossary.md](../design/v2-reedy-universe/copy-glossary.md), [DESIGN.md](../../DESIGN.md)

This RFC locks the monorepo package architecture, Tailwind v4 / Next.js 15.5 / Docker standalone build wiring, OpenAPI 3.1 contracts for the two new BFF read endpoints, additive-only Prisma index recommendations, Storytime font vendoring & LINE WebView performance budgets, baseline verification metrics, and environment probe results.

**Non-negotiable invariants enforced by this RFC:**
- Zero breaking DB schema migrations (additive `@@index` only).
- `GET /v1/dashboard/summary` and `GET /v1/student/progress` remain **100% backward compatible**.
- Integer satang (`BigInt`) ledger math, MLM differential commission, Makers-Checkers finance approvals, Omise idempotent webhooks, PDPA Guardian Consent logs, Storytime launch/revocation security, printed workbook QR routes, and all 6 playable mini-games stay intact.
- `apps/student-liff` production builds stay strictly on **Webpack** (`next build`, never `--turbopack`).

---

## 1. Monorepo Package & Build Architecture (3 New Shared Packages)

Root workspace globs in [package.json](../../package.json) already declare `"workspaces": ["apps/*", "packages/*", "services/*"]`, so adding directories under `packages/` registers them automatically after `npm install` (update root `package-lock.json` cleanly in Wave 1).

### Current Build & Bundler Matrix (Verified Baseline)

| Workspace | Next / Tool | `dev` script | `build` script | Special Constraints |
| --- | --- | --- | --- | --- |
| `apps/student-liff` | Next `15.5.29`, React `19.1.0`, Tailwind v4 | `next dev -p 3004` (Webpack) | `next build` (**Webpack**) | **MUST stay on Webpack for builds**; `output: "standalone"`; uses `react-konva` + `@line/liff` |
| `apps/tutor-pwa` | Next `15.5.29`, React `19.1.0`, Tailwind v4 | `next dev -p 3000` (Webpack) | `next build` (**Webpack**) | CJS `next.config.js` wrapped in `@serwist/next`; `output: "standalone"`; depends on `@tutor-advantage/database` |
| `apps/admin-console` | Next `15.5.29`, React `19.1.0`, Tailwind v4 | `next dev -p 3005 --turbopack` | `next build --turbopack` | Strict CSP header (`default-src 'self'`); `output: "standalone"`; depends on `@tutor-advantage/database` |
| `apps/storytime` | Next `15.5.29`, React `19.1.0`, Tailwind v4 | `next dev -p 3010` (Webpack) | `next build` (**Webpack**) | `next-intl` plugin; `output: "standalone"`; `outputFileTracingRoot: path.resolve(__dirname, "../..")`; **`@import "tailwindcss" source(none);`** |
| `packages/shared-config` | TS `^5.7.2` (CJS `tsc`) | — | `tsc` | Base config: `packages/shared-config/tsconfig.json` |
| `packages/database` | Prisma `5.22.0`, TS `^5.7.2` | — | `tsc` | `prepare` runs `prisma generate` |

> **Resolved (`student-liff` dev script):** `apps/student-liff/package.json` now runs `"dev": "next dev -p 3004"` (Webpack) alongside `"build": "next build"` (Webpack) for dev/prod parity and `Noto Sans Thai Looped` safety, matching `tutor-pwa` and `storytime`.

### Root `package.json` & `vitest.config.ts` Build Orchestration

Update root [package.json](../../package.json) `build:packages` in strict topological order (pure tokens & api-client first; services continue using only `shared-config` + `database`):

```json
{
  "scripts": {
    "build:packages": "npm run build -w @tutor-advantage/shared-config && npm run build -w @tutor-advantage/database && npm run build -w @tutor-advantage/design-tokens && npm run build -w @tutor-advantage/api-client",
    "contrast:check": "npm run verify-contrast -w @tutor-advantage/design-tokens"
  }
}
```

Update root [vitest.config.ts](../../vitest.config.ts) `resolve.alias` so all unit tests resolve workspace source directly (matching the existing `database` / `shared-config` pattern):

```ts
"@tutor-advantage/design-tokens": path.resolve(__dirname, "packages/design-tokens/src/index.ts"),
"@tutor-advantage/ui": path.resolve(__dirname, "packages/ui/src/index.ts"),
"@tutor-advantage/api-client": path.resolve(__dirname, "packages/api-client/src/index.ts"),
```

Also note: Vitest currently logs a Vite native-config warning for `vitest.config.ts:1:1` (`ESM syntax in a file loaded as CommonJS`). Keep unchanged in Wave 0; optionally rename to `.mts` or add `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` during test cleanup.

---

### 1.1 `packages/design-tokens` (`@tutor-advantage/design-tokens`)

**Purpose:** Single source of truth for Reedy Universe Light & Dark CSS custom properties, volume dials (`student`, `storytime`, `tutor`, `admin`), isolated legacy mini-game tokens, JS/TS token exports, and automated WCAG 2.1 AA contrast verification.

**Directory layout:**
```text
packages/design-tokens/
├── package.json
├── tsconfig.json
├── scripts/
│   ├── build-tokens.mjs         # Emits dist/*.css + dist/tokens.js/.d.ts from src/
│   └── verify-contrast.mjs      # Computes WCAG 2.1 AA contrast pairs (Light & Dark)
├── src/
│   ├── index.ts                 # Typed JS/TS token constants (colors, radii, motion, zIndex)
│   ├── palette.ts               # Raw Reedy Universe primitives + semantic ramps
│   ├── volumes.ts               # Per-app dial overrides (student, storytime, tutor, admin)
│   └── css/
│       ├── base.css             # Shared keyframes, z-index, safe-area, focus ring, @custom-variant dark, @theme inline, Thai line heights
│       ├── student.css          # :root/.theme-light & .dark overrides (24px card, 4px ledge, #fffaf3 paper, Noto Looped + Kodchasan)
│       ├── storytime.css        # :root/.theme-light & .dark overrides harmonized with student (#fffaf3, 4px clay, >=48px targets)
│       ├── tutor.css            # :root/.theme-light & .dark overrides (16px card, 2px ledge, #f8f5ef paper, ink hero, Noto + Kodchasan)
│       ├── admin.css            # :root/.theme-light & .dark overrides (12px card, 0px ledge, #f6f5f1 paper, Noto only)
│       └── legacy-games-compat.css  # Isolated frozen --neutral-* / --accent-*-light ramps ONLY for legacy games
└── dist/                        # Built artifacts committed or generated by `build:packages` (prefer generated in build)
    ├── base.css
    ├── student.css
    ├── storytime.css
    ├── tutor.css
    ├── admin.css
    ├── legacy-games-compat.css
    ├── index.js
    └── index.d.ts
```

**`package.json` exports contract:**
```json
{
  "name": "@tutor-advantage/design-tokens",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    },
    "./base.css": "./dist/base.css",
    "./student.css": "./dist/student.css",
    "./storytime.css": "./dist/storytime.css",
    "./tutor.css": "./dist/tutor.css",
    "./admin.css": "./dist/admin.css",
    "./legacy-games-compat.css": "./dist/legacy-games-compat.css"
  },
  "files": ["dist", "scripts/verify-contrast.mjs"],
  "scripts": {
    "build": "node scripts/build-tokens.mjs && tsc -p tsconfig.json",
    "verify-contrast": "node scripts/verify-contrast.mjs"
  }
}
```

**`verify-contrast.mjs` contract:**
- Pure Node 22+ ESM script (zero runtime deps, zero headless browser required).
- Parses `src/palette.ts` or generated `dist/*.css` (prefer parsing generated `dist/*.css` so what ships is what gets checked!).
- Computes exact WCAG 2.1 relative luminance contrast ratios for every required pair in **Light** and **Dark** across all 4 app sheets:
  - Text pairs: **≥ 4.5:1** (`--text-primary/secondary/tertiary` on `--surface-bg/card/muted/elevated`, `--on-brand` on `--brand-solid`, `--on-accent` on `--accent-solid`, `--success/warning/danger/info-fg` on matching `*-bg`, `--icon-*` on `--tile-*`, `--hero-fg` / `--hero-fg-muted` on `--hero-bg-base`, `--ink-fg` / `--ink-fg-muted` on `--ink-bg`, `--on-answer-*` on `--answer-*`, `--highlight-text` on `--highlight-bg`).
  - Non-text UI pairs: **≥ 3.0:1** (`--focus-ring` on surfaces, `--field-border` on card/bg).
  - Explicit documented allowlist exception: `--on-line` (`#ffffff`) on `--line-green` (`#06c755`, 2.26:1 — official LINE Login button brand rule).
- Exits `1` on any failure with exact app, theme, token pair, ratio, and threshold.

**Legacy games isolation audit finding:**
- Scanning `apps/student-liff/src` found **0** remaining references to `var(--neutral-*)` or `var(--accent-{amber,red,blue,purple,emerald}-*)`.
- Still emit `dist/legacy-games-compat.css` and import it ONLY in pages/layouts that mount legacy games or unmigrated `tutor-pwa`/`admin-console` screens (never leak frozen ramps into the core app token sheets).
- Remember `@custom-variant dark (&:is(.dark *):not(.theme-light, .theme-light *));` in `base.css` so `/dev/ui-kit` side-by-side light/dark panes continue working identically in all apps.

**CSS import order in each app's `globals.css`:**
- `apps/student-liff/src/app/globals.css`:
  ```css
  @import "tailwindcss";
  @import "tw-animate-css";
  @import "shadcn/tailwind.css";
  @source "../../../../packages/ui/src"; /* verify exact relative depth below! */
  @import "@tutor-advantage/design-tokens/base.css";
  @import "@tutor-advantage/design-tokens/student.css";
  @import "@tutor-advantage/design-tokens/legacy-games-compat.css";
  ```
- Same pattern for `tutor-pwa` (`tutor.css`), `admin-console` (`admin.css`), and `storytime` (`storytime.css`, **without** `legacy-games-compat.css` and keeping `source(none)`).

> **CRITICAL CSS `@source` RELATIVE PATH VERIFICATION:**
> Do **not** blindly copy `"../../../packages/ui/src"` across all 4 apps — file depths differ!
> - `apps/student-liff/src/app/globals.css` → 4 levels up (`../../../../packages/ui/src`)
> - `apps/tutor-pwa/src/app/globals.css` → 4 levels up (`../../../../packages/ui/src`)
> - `apps/admin-console/src/app/globals.css` → 4 levels up (`../../../../packages/ui/src`)
> - `apps/storytime/app/globals.css` → 3 levels up (`../../../packages/ui/src`)
>
> Tailwind v4 resolves `@source` **relative to the CSS file containing it**. Putting 3 `../` in `src/app/globals.css` silently scans `apps/packages/ui/src` (non-existent) and strips every `@tutor-advantage/ui` utility class!

Exact `apps/storytime/app/globals.css` header (preserves `source(none)` isolation):
```css
@import "tailwindcss" source(none);
@source "./";
@source "../lib";
@source "../../../packages/ui/src";
@import "@tutor-advantage/design-tokens/base.css";
@import "@tutor-advantage/design-tokens/storytime.css";
```

Exact `apps/{student-liff,tutor-pwa,admin-console}/src/app/globals.css` header:
```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@source "../../../../packages/ui/src";
@import "@tutor-advantage/design-tokens/base.css";
@import "@tutor-advantage/design-tokens/{student|tutor|admin}.css";
```

---

### 1.2 `packages/ui` (`@tutor-advantage/ui`)

**Purpose:** Shared React 19 + TypeScript + Tailwind v4 component library (primitives, EdTech/Gamification kit, and client hooks) transpiled directly by each consuming Next.js app via `transpilePackages` (no separate CSS bundle step that risks duplicate Tailwind layers, and full tree-shaking per app).

**Architecture & React 19 conventions** (from `vercel-composition-patterns` & `vercel-react-best-practices`):
- **Source-transpiled package** (`"exports"` points to `./src/*.tsx` / `./src/index.ts` and subpath exports so apps avoid giant barrel pulls — `bundle-barrel-imports`!).
- **No `forwardRef`** — React 19 passes `ref` as a standard prop (`react19-no-forwardref`).
- **Compound components** (e.g., `BottomSheet.Trigger/Content/Header`, `DataTable.Root/Toolbar/Body/Pagination`, `AdventurePathMap.Root/Node`) instead of boolean prop explosion (`architecture-compound-components`, `architecture-avoid-boolean-props`).
- **Zero app-specific imports** (`next/navigation` stays in app shells or injected via props/`asChild`/`render` slots, compatible with `@base-ui/react` and `storytime` which has NO `@base-ui/react` dependency today!).
- **`"use client"` directive** strictly at the top of interactive component/hook leaf modules (never on pure server-safe exports like `ThaiText`, `StatusBadge`, `Chip`, `StatStrip`).

**Directory layout:**
```text
packages/ui/
├── package.json
├── tsconfig.json                # noEmit: true (typecheck only; Next transpiles via transpilePackages)
└── src/
    ├── index.ts                 # Convenience re-exports (server-safe vs client documented)
    ├── utils/cn.ts              # clsx + tailwind-merge
    ├── primitives/              # Button (clay/flat), SurfaceCard, StatusBadge, Chip, StatStrip, Notice,
    │                            # EmptyState, ErrorState, Skeleton, BottomSheet, Dialog, ConfirmDialog,
    │                            # CommandPalette, DataTable, FilterBar, CountTabs, PageHeader, AppBar, TabBar
    ├── edtech/                  # AdventurePathMap, PathNode, StreakPill, StarProgressBar,
    │                            # CelebrationOverlay, ReedyMascot, ThaiText
    └── hooks/                   # useSoundEffects, useHaptics, useReducedMotion
```

**`package.json` key fields:**
```json
{
  "name": "@tutor-advantage/ui",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./primitives/*": "./src/primitives/*.tsx",
    "./edtech/*": "./src/edtech/*.tsx",
    "./hooks/*": "./src/hooks/*.ts",
    "./cn": "./src/utils/cn.ts"
  },
  "sideEffects": false,
  "peerDependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "tailwindcss": "^4.0.0"
  },
  "dependencies": {
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "lucide-react": "^0.575.0",
    "tailwind-merge": "^3.5.0"
  },
  "devDependencies": {
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "typescript": "^5"
  },
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

> **Note on `apps/storytime`:** Adding `@tutor-advantage/ui` brings `lucide-react`, `clsx`, `tailwind-merge`, and `class-variance-authority` cleanly via workspace hoisting. Do **not** make `@base-ui/react` a required dependency of `packages/ui` core exports (optional peer or lightweight native `<dialog>`/ARIA primitives so `storytime` stays lean in LINE WebView).
>
> **Note on `ThaiText` consolidation:** Both `apps/tutor-pwa/src/lib/thaiText.tsx` (30 tests) and `apps/admin-console/src/lib/thaiText.tsx` (27 tests) already implement Thai NBSP/syllable-safe wrapping. Move the canonical implementation into `packages/ui/src/edtech/ThaiText.tsx` and keep thin re-export shims in apps until tests migrate.
>
> **Note on `packages/ui/tsconfig.json`:** Must use `"jsx": "react-jsx"`, `"module": "esnext"`, `"moduleResolution": "bundler"`, `"strict": true`, `"noEmit": true` (unlike `packages/shared-config/tsconfig.json`, which targets CommonJS backend services!).

---

### 1.3 `packages/api-client` (`@tutor-advantage/api-client`)

**Purpose:** Eliminates the **three duplicated `cachedResource.ts` implementations** (`apps/student-liff/src/lib/cachedResource.ts`, `apps/tutor-pwa/src/lib/cachedResource.ts`, `apps/admin-console/src/lib/cachedResource.ts`) and unifies typed fetch + error classification across frontends without bundling `@line/liff` or app-specific cookie handlers into the shared library.

**Directory layout:**
```text
packages/api-client/
├── package.json
├── tsconfig.json                # Builds ESM + CJS declarations OR TS dist via tsc
└── src/
    ├── index.ts
    ├── errors.ts                # ApiClientError (status, code, requestId, details, data), HttpError type guard, classifyError()
    ├── fetch.ts                 # createApiClient({ baseUrl, headers, credentials, onUnauthorized, onError, timeoutMs })
    ├── cachedResource.ts        # Shared SWR store + useCachedResource (injectable onUnauthorized / sessionRetry hook)
    └── types/
        ├── learningHome.ts      # Exact TS types mirroring GET /v1/student/learning-home
        └── tutorCockpit.ts      # Exact TS types mirroring GET /v1/tutor/cockpit
```

**Design contract:**
- **Zero `@line/liff` dependency** — `student-liff` injects `sessionRetry` (calling `waitForSession` from its existing `cookieUtils.ts`) and `onNetworkError` (posting to `/api/debug/client-error`).
- **Zero Next.js / router dependency** — `tutor-pwa` and `admin-console` inject `onUnauthorized` (clear cache + redirect `/login` or `/`).
- **Server-safety invariant preserved verbatim:** `fetchResource` and `mutateResource` are strict no-ops when `typeof window === "undefined"`, and keys stay `${userId}:<resource>[:<params>]` to guarantee zero cross-account leakage.
- **Error classification helper (`classifyError`):** maps errors deterministically to `"offline" | "timeout" | "unauthorized" | "forbidden" | "not_found" | "conflict" | "validation" | "rate_limited" | "server" | "unknown"` so all 4 apps share uniform Thai `ErrorState` recovery actions.
- **Dual build config:** Emit ESM (`dist/esm`) or standard TS bundle with `"type": "module"` + `"exports"` compatible with both Next.js 15.5 Webpack/Turbopack and Vitest (all consumers are frontend/Vitest — no CJS Express service consumes `api-client`). Wait: keep `"sideEffects": false` and also add `@tutor-advantage/api-client` to `transpilePackages` in Next configs just in case.

---

### 1.4 Exact `transpilePackages` & `next.config.*` Updates (All 4 Apps)

| App Config File | Required Updates |
| --- | --- |
| [apps/student-liff/next.config.ts](../../apps/student-liff/next.config.ts) | Add `transpilePackages: ["@tutor-advantage/ui", "@tutor-advantage/api-client"]`. Keep `output: "standalone"`, `rewrites()`, `headers()` for `/games/:path*`, and `images.remotePatterns`. **Do NOT switch build to Turbopack.** |
| [apps/tutor-pwa/next.config.js](../../apps/tutor-pwa/next.config.js) | Add `transpilePackages: ["@tutor-advantage/ui", "@tutor-advantage/api-client"]` inside `nextConfig` before `module.exports = withSerwist(nextConfig)`. Keep Serwist `globPublicPatterns` unchanged (never precache `/games`). |
| [apps/admin-console/next.config.ts](../../apps/admin-console/next.config.ts) | Add `transpilePackages: ["@tutor-advantage/ui", "@tutor-advantage/api-client"]`. Keep `experimental.optimizePackageImports: ["lucide-react"]` and security headers (CSP `default-src 'self'` already permits self-hosted fonts & same-origin API). Verify `--turbopack` build passes with `transpilePackages`. |
| [apps/storytime/next.config.ts](../../apps/storytime/next.config.ts) | Add `transpilePackages: ["@tutor-advantage/ui", "@tutor-advantage/api-client"]` (keep `outputFileTracingRoot: path.resolve(__dirname, "../..")`). Update `outputFileTracingIncludes` (see §4) to include the new Kodchasan + Noto Sans Thai Looped OFL license files! |

*(Note: `@tutor-advantage/design-tokens` ships prebuilt CSS + JS in `dist/`, so it does not require `transpilePackages` — CSS imports resolve straight from `node_modules/@tutor-advantage/design-tokens/dist/*.css` via package `exports`.)*

---

### 1.5 Exact Dockerfile Updates for Standalone Docker Builds

All 4 frontend Dockerfiles use monorepo root as build context (`docker build -f apps/<app>/Dockerfile .`).

1. **[apps/student-liff/Dockerfile](../../apps/student-liff/Dockerfile)**
   - In `builder` before `RUN npm ci`:
     ```dockerfile
     COPY packages/design-tokens/package.json ./packages/design-tokens/
     COPY packages/ui/package.json ./packages/ui/
     COPY packages/api-client/package.json ./packages/api-client/
     ```
   - After `RUN npm ci`:
     ```dockerfile
     COPY packages/design-tokens/ ./packages/design-tokens/
     COPY packages/ui/ ./packages/ui/
     COPY packages/api-client/ ./packages/api-client/
     ```
   - Before `RUN npm run build -w student-liff`:
     ```dockerfile
     RUN npm run build -w @tutor-advantage/design-tokens
     RUN npm run build -w @tutor-advantage/api-client
     ```
   - `runner`: No extra `COPY` needed (Next.js standalone bundles JS and PostCSS compiles CSS into `.next/static`). Keep `public`, `.next/standalone`, `.next/static` copies untouched.

2. **[apps/tutor-pwa/Dockerfile](../../apps/tutor-pwa/Dockerfile)**
   - Identical `builder` additions (`package.json` copies before `npm ci`, full package dir copies after `npm ci`, `build -w @tutor-advantage/design-tokens` and `build -w @tutor-advantage/api-client` before `npm run build -w tutor-pwa`).
   - `runner`: Keep existing `@tutor-advantage/database` + `.prisma` copies untouched.

3. **[apps/admin-console/Dockerfile](../../apps/admin-console/Dockerfile)**
   - Identical `builder` additions (`package.json` copies before `npm ci`, full package dir copies after `npm ci`, `build -w @tutor-advantage/design-tokens` and `build -w @tutor-advantage/api-client` before `npm run build -w admin-console`).
   - `runner`: Unchanged.

4. **[apps/storytime/Dockerfile](../../apps/storytime/Dockerfile)** *(BIGGEST CHANGE)*
   - Today `storytime/Dockerfile` copies **only** `apps/storytime/package.json` and runs `npm ci --workspace=storytime`. That **will fail** once `storytime` depends on workspace packages!
   - Update `builder` to match the other 3 apps (keeping `--no-audit --no-fund` and keeping `packages/database/prisma` out unless required — wait: verify `npm ci --workspace=storytime --workspace=@tutor-advantage/design-tokens --workspace=@tutor-advantage/ui --workspace=@tutor-advantage/api-client --include=dev --no-audit --no-fund` **or** copy `packages/database/package.json` + `prisma/` only if using plain `npm ci`, because root `packages/database` runs `prepare: prisma generate`!).
   - **Recommended clean recipe for `apps/storytime/Dockerfile`:**
     ```dockerfile
     FROM node:22.23.4-slim AS builder
     WORKDIR /app
     COPY package.json package-lock.json ./
     COPY packages/design-tokens/package.json ./packages/design-tokens/
     COPY packages/ui/package.json ./packages/ui/
     COPY packages/api-client/package.json ./packages/api-client/
     COPY apps/storytime/package.json ./apps/storytime/
     RUN npm ci --workspace=storytime --workspace=@tutor-advantage/design-tokens --workspace=@tutor-advantage/ui --workspace=@tutor-advantage/api-client --include=dev --no-audit --no-fund
     COPY packages/design-tokens ./packages/design-tokens
     COPY packages/ui ./packages/ui
     COPY packages/api-client ./packages/api-client
     COPY apps/storytime ./apps/storytime
     ENV NEXT_TELEMETRY_DISABLED=1
     RUN npm run build -w @tutor-advantage/design-tokens
     RUN npm run build -w @tutor-advantage/api-client
     RUN npm run build -w storytime
     ```
     *(Verify in Wave 1 Docker dry-run that `npm ci --workspace=...` does not trigger `packages/database`'s `prepare` script; if npm requires `packages/database`, copy `packages/database/package.json` + `prisma/` and switch to `npm ci`.)*
   - `runner`: Unchanged (`standalone` includes `content/l2/*.json` and `app/look/fonts/OFL-*.txt` via `outputFileTracingIncludes`).

---

## 2. OpenAPI 3.1 Specifications & BFF Read Endpoints

Both endpoints live in **`services/learning-service`**, are documented in [packages/contracts/openapi/learning.v1.yaml](../../packages/contracts/openapi/learning.v1.yaml), and are automatically enforced at runtime by `express-openapi-validator` ([services/learning-service/src/index.ts:166](../../services/learning-service/src/index.ts#L166)) and checked statically by `npm run contract:check` ([scripts/check-openapi-routes.mjs](../../scripts/check-openapi-routes.mjs)) + `packages/contracts/openapi-contract.test.ts`.

**Backward-compatibility guarantee:**
- `GET /v1/dashboard/summary` — **UNCHANGED** (same path, query params, status codes, JSON payload).
- `GET /v1/student/progress` — **UNCHANGED**.
- All new fields live strictly under `/v1/student/learning-home` and `/v1/tutor/cockpit`.
- Both endpoints set `Cache-Control: no-store` (account-scoped data) and enforce role guards (`STUDENT` for `learning-home`, `TUTOR` for `cockpit`).

### 2.1 `GET /v1/student/learning-home`

Replaces multi-waterfall dashboard + progress + storytime + voice entitlement calls with one parallelized read aggregation.

**Query parameters (optional):**
- `classId` (`string`, `uuid`) — selects which active class's Adventure Path is expanded (defaults to live class first, then most recently active enrollment, matching `getPrimaryClass`).
- `cycleId` (`string`, `uuid`) — selects which accessible `ClassBookCycle` is expanded (defaults to most recently studied accessible cycle, else highest accessible sequence).
- `historyFrom`, `historyTo` (`string`, `date-time`) — optional ISO range for `todayHistory` (matches `/v1/dashboard/summary`).

**Parallel Prisma Query Plan (≤ 2 round-trip stages, zero N+1):**
- **Stage A (`Promise.all`):**
  1. `prisma.enrollment.findMany({ where: { studentUserId, status: "ACTIVE" }, include: { class: { include: { book: { include: { series: true } }, bookCycles: { include: { book: { include: { series: true } } }, orderBy: { sequence: "asc" } } } }, packageAccess: { where: { status: "ACTIVE" } } }, orderBy: { createdAt: "desc" } })`
  2. `prisma.enrollmentPackage.findMany({ where: { studentUserId, status: "PENDING_PAYMENT" }, include: { classBookCycle: { include: { book: { include: { series: true } }, class: true } } }, orderBy: { createdAt: "desc" } })`
  3. `prisma.sessionParticipant.findMany({ where: { studentUserId, session: { status: "FINISHED" } }, select: { joinedAt: true, score: true, session: { select: { sessionId: true, classId: true, classBookCycleId: true, bookId: true, articleId: true, createdAt: true, updatedAt: true } } } })`
  4. `prisma.storytimeCompletion.findMany({ where: { userId: studentUserId }, select: { cycleId: true, week: true, part: true, completedAt: true } })`
  5. `prisma.assessmentAttempt.findMany({ where: { studentUserId, submittedAt: { not: null } }, select: { classBookCycleId: true, articleId: true, submittedAt: true } })`
  6. `prisma.aiVoiceSession.findMany({ where: { studentUserId }, select: { enrollmentPackageId: true, classBookCycleId: true, status: true, consumedSeconds: true, startedAt: true } })` *(note: NEVER selects `summary`/`providerUsage` unless needed; never touches raw audio/transcripts — none exist in schema!)*
  7. `prisma.activeAiVoiceSession.findUnique({ where: { studentUserId }, select: { voiceSessionId: true, expiresAt: true, session: { select: { articleId: true, classBookCycleId: true, enrollmentPackageId: true, reservedSeconds: true } } } })`
  8. `getUnreadMessageCount(studentUserId)` (existing raw SQL helper in [dashboardController.ts:149](../../services/learning-service/src/controllers/dashboardController.ts#L149))
  9. `prisma.sessionAnswer.findMany({ where: { studentUserId }, distinct: ["sessionId"], select: { sessionId: true } })` *(for exact Safe-V1 `LIVE_STAR` / live bonus star rule when `score === 0`)*
  10. `historyFrom && historyTo ? getDashboardHistory(studentUserId, historyFrom, historyTo) : Promise.resolve([])`
- **Stage B (`Promise.all` using IDs resolved in Stage A):**
  1. `prisma.user.findMany({ where: { userId: { in: tutorIds } }, select: { userId: true, displayName: true } })`
  2. `prisma.article.findMany({ where: { bookId: { in: bookIds } }, select: { bookId: true, articleId: true, title: true, createdAt: true }, orderBy: [{ createdAt: "asc" }, { articleId: "asc" }] })`
  3. `storytimeCycleIds.length > 0 ? prisma.storytimeTeachingDay.findMany({ where: { cycleId: { in: storytimeCycleIds } }, select: { cycleId: true, week: true, day: true } }) : Promise.resolve([])`
- **In-memory check:** `lessonSessionService.getSessionByClassId(classId)` for live room state (`isLive`, `activeSessionId`, `activeArticleId`, `currentPhase`).
- **Pending package rule preserved verbatim:** Filter `!storytimeSaleClosed(pkg.classBookCycle.book?.bookCode)`, and only populate `cycleId` when the enrollment is already `ACTIVE` (upgrade cycle).

**Safe-V1 Gamification Derivation Rules (Strictly Existing DB Tables — Aligned with `PRODUCT.md`):**
- **`weekStreak`**: Consecutive `Asia/Bangkok` (`UTC+7`) ISO Monday-start weeks ending this week (or last week while current week has no event yet) containing ≥ 1 event from `SessionParticipant.joinedAt`, `AssessmentAttempt.submittedAt`, `StorytimeCompletion.completedAt`, or `AiVoiceSession.startedAt`. (Client hides pill when `weekStreak === 0`.)
- **`stars` (`ดาว`, never decreases)**:
  - `+1` per distinct completed Storytime `(cycleId, week, part)` row in `StorytimeCompletion` (`max 21/book`)
  - `+1` per distinct completed regular article `(bookId, articleId)` (from finished `SessionParticipant` or submitted `AssessmentAttempt`)
  - `+1` bonus per `FINISHED` `InteractiveSession` where participant has `score > 0` OR ≥ 1 `SessionAnswer`
  - `+1` per `AiVoiceSession` with `consumedSeconds >= 30`
- **`badges` (`ถ้วยรางวัล`, deterministic unlocked shelf — zero fake/locked-shaming)**:
  - `FIRST_STEP`: ≥ 1 completed article OR ≥ 1 Storytime completion
  - `VOICE_BUDDY`: ≥ 1 `AiVoiceSession` with `consumedSeconds >= 30`
  - `LIVE_STAR`: ≥ 1 `FINISHED` `InteractiveSession` with `score > 0` OR ≥ 1 `SessionAnswer`
  - `TRIO_WEEK`: ≥ 1 Storytime week with all 3 parts (`book`, `decodable`, `song`) completed
  - `HALFWAY_EXPLORER`: ≥ 50% progress in any active `ClassBookCycle`
  - `BOOK_FINISHER`: 100% progress in any active `ClassBookCycle`
  - `STEADY_READER`: `weekStreak >= 3`
  - `WEEK8_REVIEWER`: all 7 Storytime weeks completed (`21/21` in `StorytimeCompletion`) — *honest note: "review hub visited" is not persisted in DB, so derivation uses 21/21 completion strictly.*

**Unified `AdventurePathNode` Mapping:**
- **Regular books (`kind: "article"`):** Ordered via `isCatalogArticleVisible` + `compareArticlesByCatalogOrder`. Status: `done` (in finished participations or post-assessment), `current` (first not-done node), `available` (optional review/open rules), or `locked` (nodes after `current`, unless unlocked sequentially). Flags `isMilestone` at every 5th node / 50% and final node (`100%`).
- **Storytime books (`kind: "storytime_week"`):** Weeks 1–7 (`kind: "storytime_week"`, `parts: [{ part: "book"|"decodable"|"song", completed }]`, `taughtDays: number[]`, `taught: boolean`), plus Week 8 (`kind: "storytime_review"`, `reviewWeeks: [1..7]`, `launchable: storytimeEnabled`, unlocked once ≥ 1 week is launchable).

**Voice Entitlement Summary (matches `AiVoiceService.ts` math without opening extra transactions):**
- Reuses `calculateTotalSeconds(totalArticles)` and `calculateUnlockedSeconds(completedCount, totalArticles)` from `voiceEntitlement.ts`.
- Never blocks the response if `AI_VOICE_ENABLED !== "true"` (`enabled: false`, `remainingSeconds: 0`).

**OpenAPI 3.1 YAML Specification (append to `packages/contracts/openapi/learning.v1.yaml`):**

```yaml
  /v1/student/learning-home:
    get:
      summary: Unified Student Learning Home (classes, Adventure Path, Storytime, voice, Safe-V1 rewards)
      description: Read-only parallel aggregation keeping /v1/dashboard/summary and /v1/student/progress unchanged.
      security: [{ bearerAuth: [] }]
      parameters:
        - { name: classId, in: query, required: false, schema: { type: string, format: uuid } }
        - { name: cycleId, in: query, required: false, schema: { type: string, format: uuid } }
        - { name: historyFrom, in: query, required: false, schema: { type: string, format: date-time } }
        - { name: historyTo, in: query, required: false, schema: { type: string, format: date-time } }
      responses:
        "200":
          description: Learning home snapshot for the authenticated student
          content:
            application/json:
              schema: { $ref: "#/components/schemas/StudentLearningHome" }
        "401": { $ref: "#/components/responses/UnauthorizedError" }
        "403": { $ref: "#/components/responses/ForbiddenError" }
        "500": { $ref: "#/components/responses/InternalServerError" }
```

```yaml
    LearningHomeClassSummary:
      type: object
      additionalProperties: false
      required:
        [classId, name, status, tutorName, nextSession, bookId, bookName, bookCode,
         seriesCefr, isStorytime, isLive, progressPercent, activeCycleId, cycles]
      properties:
        classId: { type: string, format: uuid }
        name: { type: string }
        status: { type: string }
        tutorName: { type: string }
        nextSession: { type: string }
        bookId: { type: string, format: uuid }
        bookName: { type: [string, "null"] }
        bookCode: { type: [string, "null"] }
        seriesCefr: { type: string }
        isStorytime: { type: boolean }
        isLive: { type: boolean }
        liveArticleId: { type: [string, "null"] }
        livePhase: { type: [integer, "null"] }
        progressPercent: { type: integer, minimum: 0, maximum: 100 }
        activeCycleId: { type: [string, "null"], description: "UUID when persisted ClassBookCycle exists; null for legacy base-book fallback" }
        cycles:
          type: array
          items:
            type: object
            additionalProperties: false
            required: [id, title, bookCode, cefr, sequence, status, hasAccess, completedCount, totalCount, percent, isComplete, isStorytime]
            properties:
              id: { type: string }
              title: { type: string }
              bookCode: { type: [string, "null"] }
              cefr: { type: string }
              sequence: { type: integer, minimum: 1 }
              status: { type: string }
              hasAccess: { type: boolean }
              completedCount: { type: integer, minimum: 0 }
              totalCount: { type: integer, minimum: 0 }
              percent: { type: integer, minimum: 0, maximum: 100 }
              isComplete: { type: boolean }
              isStorytime: { type: boolean }

    LearningHomePendingPayment:
      type: object
      additionalProperties: false
      required: [classId, name, status, tutorName, nextSession, bookName, bookCode, seriesCefr, priceThb]
      properties:
        classId: { type: string, format: uuid }
        cycleId: { type: [string, "null"], format: uuid, description: "Populated only for active-enrollment book upgrades" }
        name: { type: string }
        status: { type: string }
        tutorName: { type: string }
        nextSession: { type: string }
        bookName: { type: [string, "null"] }
        bookCode: { type: [string, "null"] }
        seriesCefr: { type: string }
        priceThb: { type: number, minimum: 0 }
        paymentExpiresAt: { type: [string, "null"], format: date-time }

    AdventurePathNode:
      type: object
      additionalProperties: false
      required: [nodeId, kind, order, title, state, isMilestone, href]
      properties:
        nodeId: { type: string }
        kind: { type: string, enum: [article, storytime_week, storytime_review] }
        order: { type: integer, minimum: 1 }
        title: { type: string }
        state: { type: string, enum: [done, current, available, locked] }
        isMilestone: { type: boolean }
        href: { type: string }
        # Article-only fields
        articleId: { type: [string, "null"] }
        minutes: { type: [integer, "null"], minimum: 0 }
        assessmentSupported: { type: boolean }
        assessmentDone: { type: boolean }
        # Storytime-only fields
        week: { type: [integer, "null"], minimum: 1, maximum: 8 }
        taughtDays: { type: array, items: { type: integer, minimum: 1, maximum: 5 } }
        taught: { type: boolean }
        launchable: { type: boolean }
        storytimeParts:
          type: array
          items:
            type: object
            additionalProperties: false
            required: [part, completed]
            properties:
              part: { $ref: "#/components/schemas/StorytimePart" }
              completed: { type: boolean }

    StudentVoiceSummary:
      type: object
      additionalProperties: false
      required: [enabled, cycleId, totalSeconds, unlockedSeconds, usedSeconds, remainingSeconds, completedArticles, completedSessionsCount, activeSession]
      properties:
        enabled: { type: boolean }
        cycleId: { type: [string, "null"], format: uuid }
        totalSeconds: { type: integer, minimum: 0 }
        unlockedSeconds: { type: integer, minimum: 0 }
        usedSeconds: { type: integer, minimum: 0 }
        remainingSeconds: { type: integer, minimum: 0 }
        completedArticles: { type: integer, minimum: 0 }
        completedSessionsCount: { type: integer, minimum: 0 }
        activeSession:
          oneOf:
            - type: "null"
            - type: object
              additionalProperties: false
              required: [sessionId, expiresAt, articleId, classBookCycleId]
              properties:
                sessionId: { type: string, format: uuid }
                expiresAt: { type: string, format: date-time }
                articleId: { type: string }
                classBookCycleId: { type: string, format: uuid }

    StudentRewardsSummary:
      type: object
      additionalProperties: false
      required: [stars, starsBreakdown, weekStreak, weeklyActivity, badges]
      properties:
        stars: { type: integer, minimum: 0 }
        starsBreakdown:
          type: object
          additionalProperties: false
          required: [articles, storytimeParts, liveSessions, voiceSessions]
          properties:
            articles: { type: integer, minimum: 0 }
            storytimeParts: { type: integer, minimum: 0 }
            liveSessions: { type: integer, minimum: 0 }
            voiceSessions: { type: integer, minimum: 0 }
        weekStreak: { type: integer, minimum: 0 }
        weeklyActivity:
          type: array
          items:
            type: object
            additionalProperties: false
            required: [day, minutes, active]
            properties:
              day: { type: string }
              minutes: { type: integer, minimum: 0 }
              active: { type: boolean }
        badges:
          type: array
          items:
            type: object
            additionalProperties: false
            required: [code, unlockedAt]
            properties:
              code:
                type: string
                enum: [FIRST_STEP, VOICE_BUDDY, LIVE_STAR, TRIO_WEEK, HALFWAY_EXPLORER, BOOK_FINISHER, STEADY_READER, WEEK8_REVIEWER]
              unlockedAt: { type: [string, "null"], format: date-time }

    StudentLearningHome:
      type: object
      additionalProperties: false
      required:
        [generatedAt, activeEnrollments, selectedClassId, selectedCycleId, primaryClass,
         classes, pendingPayments, adventurePath, voice, rewards, unreadMessages, todayHistory]
      properties:
        generatedAt: { type: string, format: date-time }
        activeEnrollments: { type: integer, minimum: 0 }
        selectedClassId: { type: [string, "null"], format: uuid }
        selectedCycleId: { type: [string, "null"] }
        primaryClass:
          oneOf:
            - type: "null"
            - { $ref: "#/components/schemas/LearningHomeClassSummary" }
        classes: { type: array, items: { $ref: "#/components/schemas/LearningHomeClassSummary" } }
        pendingPayments: { type: array, items: { $ref: "#/components/schemas/LearningHomePendingPayment" } }
        adventurePath:
          type: object
          additionalProperties: false
          required: [classId, cycleId, bookTitle, bookCode, isStorytime, completedCount, totalCount, percent, nodes]
          properties:
            classId: { type: [string, "null"], format: uuid }
            cycleId: { type: [string, "null"] }
            bookTitle: { type: [string, "null"] }
            bookCode: { type: [string, "null"] }
            isStorytime: { type: boolean }
            completedCount: { type: integer, minimum: 0 }
            totalCount: { type: integer, minimum: 0 }
            percent: { type: integer, minimum: 0, maximum: 100 }
            nodes: { type: array, items: { $ref: "#/components/schemas/AdventurePathNode" } }
        voice: { $ref: "#/components/schemas/StudentVoiceSummary" }
        rewards: { $ref: "#/components/schemas/StudentRewardsSummary" }
        unreadMessages: { type: integer, minimum: 0 }
        todayHistory: { type: array, items: { type: object, additionalProperties: true } }
```

---

### 2.2 `GET /v1/tutor/cockpit`

Consolidates the two `learning-service` calls currently fired by [apps/tutor-pwa/src/app/dashboard/page.tsx](../../apps/tutor-pwa/src/app/dashboard/page.tsx) (`GET /v1/dashboard/summary` + `GET /v1/classes`) **plus** Storytime teaching-day progress into one server-side round trip (finance `/v1/tutors/earnings/summary` stays a parallel call to `finance-mlm-service` — preserving service boundary isolation!).

**Parallel Prisma Query Plan (≤ 2 round-trip stages):**
- **Stage A (`Promise.all`):**
  1. `prisma.class.findMany({ where: { tutorUserId: userId }, include: { book: { include: { series: true } }, bookCycles: { where: { status: "OPEN" }, select: { classBookCycleId: true, bookId: true, sequence: true, openedAt: true, closedAt: true, book: { select: { bookCode: true, title: true } } }, orderBy: { sequence: "desc" } }, referrals: { select: { token: true }, take: 1 } }, orderBy: { createdAt: "desc" } })`
  2. `getUnreadMessageCount(userId)`
  3. `prisma.storytimeTeachingDay.groupBy({ by: ["cycleId"], where: { tutorId: userId }, _count: { _all: true }, _max: { week: true, taughtAt: true } })`
- **Stage B (only if any class has `setupRequiredAt !== null`):**
  1. `prisma.enrollment.groupBy({ by: ["classId"], where: { classId: { in: pendingSetupClassIds }, status: "ACTIVE" }, _count: { _all: true } })`
- **In-memory check:** `lessonSessionService.getSessionByClassId(cls.classId)` flags `isLive` + `scheduledStorytimeWeek(...)` computes `storytime.currentWeek` for each Storytime cycle.

**Important Separation Invariant:** `storytime.taughtDaysCount` (0–40 from `StorytimeTeachingDay`) is strictly distinct from `AttendanceRecord` counts — never summed or conflated.

**OpenAPI 3.1 YAML Specification (append to `packages/contracts/openapi/learning.v1.yaml`):**

```yaml
  /v1/tutor/cockpit:
    get:
      summary: Unified Tutor Cockpit (learning summary, classes with schedules, setup queue, Storytime teaching days)
      description: Aggregates learning-service data for Tutor Today Cockpit while keeping finance-mlm-service calls separate.
      security: [{ bearerAuth: [] }]
      responses:
        "200":
          description: Tutor cockpit snapshot
          content:
            application/json:
              schema: { $ref: "#/components/schemas/TutorCockpit" }
        "401": { $ref: "#/components/responses/UnauthorizedError" }
        "403": { $ref: "#/components/responses/ForbiddenError" }
        "500": { $ref: "#/components/responses/InternalServerError" }
```

```yaml
    TutorCockpitClass:
      type: object
      additionalProperties: false
      required:
        [id, classId, name, book, bookTitle, bookId, bookCode, cefrLevel, status,
         students, enrolledCount, capacity, maxStudents, packagePriceSatang,
         nextSession, scheduleData, startsAt, endsAt, isDemo, expiresAt,
         referralToken, setupRequired, isLive, isStorytime, storytime]
      properties:
        id: { type: string, format: uuid }
        classId: { type: string, format: uuid }
        name: { type: string }
        book: { type: string }
        bookTitle: { type: string }
        bookId: { type: string, format: uuid }
        bookCode: { type: [string, "null"] }
        cefrLevel: { type: [string, "null"] }
        status: { type: string }
        students: { type: integer, minimum: 0 }
        enrolledCount: { type: integer, minimum: 0 }
        capacity: { type: integer, minimum: 0 }
        maxStudents: { type: integer, minimum: 0 }
        packagePriceSatang: { $ref: "#/components/schemas/NonNegativeSatang" }
        nextSession: { type: string }
        scheduleData: { type: [array, object, "null"] }
        startsAt: { type: [string, "null"], format: date-time }
        endsAt: { type: [string, "null"], format: date-time }
        isDemo: { type: boolean }
        expiresAt: { type: [string, "null"], format: date-time }
        referralToken: { type: [string, "null"] }
        setupRequired: { type: boolean }
        isLive: { type: boolean }
        isStorytime: { type: boolean }
        storytime:
          oneOf:
            - type: "null"
            - type: object
              additionalProperties: false
              required: [cycleId, currentWeek, taughtDaysCount, totalDailyPlans, lastTaughtAt]
              properties:
                cycleId: { type: string, format: uuid }
                currentWeek: { type: [integer, "null"], minimum: 1, maximum: 8 }
                taughtDaysCount: { type: integer, minimum: 0, maximum: 40 }
                totalDailyPlans: { type: integer, enum: [40] }
                lastTaughtAt: { type: [string, "null"], format: date-time }

    TutorClassNeedingSetup:
      type: object
      additionalProperties: false
      required: [classId, title, bookTitle, activeStudents, setupRequiredAt]
      properties:
        classId: { type: string, format: uuid }
        title: { type: string }
        bookTitle: { type: [string, "null"] }
        activeStudents: { type: integer, minimum: 0 }
        setupRequiredAt: { type: string, format: date-time }

    TutorCockpit:
      type: object
      additionalProperties: false
      required: [generatedAt, summary, classes, classesNeedingSetup, storytimeTotals]
      properties:
        generatedAt: { type: string, format: date-time }
        summary:
          type: object
          additionalProperties: false
          required: [openClasses, totalStudents, openSeats, classesThisWeek, unreadMessages]
          properties:
            openClasses: { type: integer, minimum: 0 }
            totalStudents: { type: integer, minimum: 0 }
            openSeats: { type: integer, minimum: 0 }
            classesThisWeek: { type: integer, minimum: 0 }
            unreadMessages: { type: integer, minimum: 0 }
        classes: { type: array, items: { $ref: "#/components/schemas/TutorCockpitClass" } }
        classesNeedingSetup: { type: array, items: { $ref: "#/components/schemas/TutorClassNeedingSetup" } }
        storytimeTotals:
          type: object
          additionalProperties: false
          required: [activeClasses, totalTaughtDays, totalPossibleDays]
          properties:
            activeClasses: { type: integer, minimum: 0 }
            totalTaughtDays: { type: integer, minimum: 0 }
            totalPossibleDays: { type: integer, minimum: 0 }
```

*(Note: `packagePriceSatang` uses existing `#/components/schemas/NonNegativeSatang` to preserve exact integer satang math.)*

---

## 3. Prisma Index Audit (Additive-Only Indexes — Shipped)

Audited [packages/database/prisma/schema.prisma](../../packages/database/prisma/schema.prisma) (Prisma **`5.22.0`** — latest migration: `20261222085144_add_v2_read_indexes`, commit `a08a1827`).

### Already Optimal (No Change Needed)
- `Enrollment`: `@@index([studentUserId, status])`, `@@index([classId, status, paymentExpiresAt])`
- `EnrollmentPackage`: `@@index([studentUserId, status])`, `@@index([classBookCycleId, status])`
- `Class`: `@@index([tutorUserId, status])`
- `ClassBookCycle`: `@@index([classId, status])`
- `AssessmentAttempt`: `@@index([studentUserId, submittedAt])`
- `SessionParticipant`: `@@index([studentUserId, joinedAt])`
- `ConversationParticipant`: `@@unique([conversationId, userId])`, `@@index([userId])`
- `Article`: `@@unique([articleId, bookId])`, `@@index([bookId])`
- `AuditEvent`: `[entityType, entityId, createdAt DESC]`, `[createdAt DESC]`, `[action, createdAt DESC]`

### Shipped Additive Indexes (Zero Breaking Changes — Commit `a08a1827`)

| Priority | Status | Schema / Table | Model | Shipped Index | Query Served |
| --- | --- | --- | --- | --- | --- |
| **P1** | **Shipped (`a08a1827`)** | `learning.ai_voice_sessions` | `AiVoiceSession` | `@@index([studentUserId, status, createdAt], map: "ai_voice_sessions_student_status_created_idx")` | `/v1/student/learning-home` cross-cycle voice session counts, stars, streak, and `VOICE_BUDDY` badge (existing indexes start with `enrollmentPackageId`, `classBookCycleId`, or `status`). |
| **P1** | **Shipped (`a08a1827`)** | `learning.storytime_completions` | `StorytimeCompletion` | `@@index([userId, completedAt], map: "storytime_completions_user_completed_idx")` | `/v1/student/learning-home` student-wide Storytime completions & weekly streak (existing PK starts with `cycleId`). |
| **P1** | **Shipped (`a08a1827`)** | `learning.storytime_teaching_days` | `StorytimeTeachingDay` | `@@index([tutorId, cycleId, taughtAt, week], map: "storytime_teaching_days_tutor_cycle_taught_week_idx")` | `/v1/tutor/cockpit` tutor-wide `groupBy(cycleId)` + `_max: { week, taughtAt }` teaching day counts (expanded from Wave 0 `[tutorId, taughtAt]`; existing PK starts with `cycleId`). |
| **P2** | **Shipped (`a08a1827`)** | `learning.interactive_sessions` | `InteractiveSession` | `@@index([classId, status, bookId], map: "interactive_sessions_class_status_book_idx")` | Filtering `FINISHED` or active sessions per class and book without scanning `createdAt` (expanded from Wave 0 `[classId, status]`). |
| **P2** | **Shipped (`a08a1827`)** | `learning.classes` | `Class` | `@@index([tutorUserId, setupRequiredAt], map: "classes_tutor_setup_required_idx")` | Fast lookup of admin-created classes awaiting tutor setup. |
| **P3** | **Shipped (`a08a1827`)** | `finance_mlm.payment_intents` | `PaymentIntent` | `@@index([studentUserId, status], map: "payment_intents_student_status_idx")` | Student payment history & reconciliation reads in `finance-mlm-service`. |
| **P3** | **Shipped (`a08a1827`)** | `learning.messages` | `Message` | `@@index([conversationId, createdAt, senderId], map: "messages_conv_created_sender_idx")` | Covering index for `getUnreadMessageCount` in `dashboardController.ts`. |

**Shipped migration (Prisma 5.22.0 — NOT Prisma 7):**
- Landed in `packages/database/prisma/migrations/20261222085144_add_v2_read_indexes/migration.sql` (`a08a1827`) using transactional idempotent `CREATE INDEX IF NOT EXISTS` statements matching `packages/database/prisma/schema.prisma` verbatim (compatible with `prisma migrate deploy`, safe if pre-built `CONCURRENTLY` in production, and zero schema drift). Never run `prisma migrate reset` or `db push --force-reset`.

---

## 4. Font Vendoring Plan (`apps/storytime`) & LINE WebView Performance Budget

### Existing Vendored Font Audit (Verified Byte Sizes)

| App | File | Bytes | KiB | Current `localFont` |
| --- | --- | --- | --- | --- |
| `student-liff` | `Kodchasan-SemiBold.woff2` | `39,056` | `38.1 KB` | `kodchasan` (600, `preload` default `true` ⚠️) |
| `student-liff` | `Kodchasan-Bold.woff2` | `36,244` | `35.4 KB` | `kodchasan` (700, `preload` default `true` ⚠️) |
| `student-liff` | `NotoSansThaiLooped-Variable.woff2` | `104,792` | `102.3 KB` | `notoLooped` (400–600, `preload` default `true`) |
| `tutor-pwa` | `Kodchasan-SemiBold.woff2` | `39,056` | `38.1 KB` | `kodchasan` (600) |
| `tutor-pwa` | `NotoSansThai-Variable.woff2` | `107,932` | `105.4 KB` | `notoThai` (400–600) |
| `admin-console` | `NotoSansThai-Variable.woff2` | `107,932` | `105.4 KB` | `notoThai` (400–600) |
| `storytime` *(today)* | `Sarabun-Regular.ttf` / `Bold.ttf` + `fredoka-latin.woff2` + `mitr-500-thai.woff2` | `223,896` | `218.6 KB` | Replaced in Wave 1/3 |

### CRITICAL Preload Budget Catch (≤ 110 KB Preload Rule)

In Next.js 15.5, `next/font/local` sets **`preload: true` by default**.
- If both `kodchasan` (38.1 + 35.4 = 73.5 KB) AND `notoLooped` (102.3 KB) keep default `preload: true`, the browser emits `<link rel="preload" as="font">` for **180,092 B (175.9 KB)** — **exceeding the 110 KB LINE WebView budget**!
  *(Note: `docs/design/redesign-2026-11/README.md` measured 103 KB because `next/font/google` splits Thai & Latin subset files; the vendored full-charset WOFF2 files in `apps/student-liff/public/fonts/` retain all OpenType tables and both scripts in one file per face.)*
- **Required configuration in BOTH `apps/student-liff/src/app/fonts.ts` AND `apps/storytime/app/fonts.ts`:**
  - `notoLooped`: **`preload: true`** (`104,792 B` = **102.3 KB ≤ 110 KB** — primary body text renders immediately with zero FOUT!).
  - `kodchasan`: **`preload: false`** (loads immediately via `@font-face` + `display: "swap"` once CSS references headings, keeping initial `<link rel="preload">` strictly **102.3 KB ≤ 110 KB**!).
- **Long-term optimization (optional Wave 5):** Split/subset `Kodchasan` and `NotoSansThaiLooped` into `thai` + `latin` WOFF2s (matching `next/font/google` byte sizes: ~103 KB total combined). Confirm zero Thai tone-mark/OpenType GPOS loss before replacing full WOFF2s.

### `apps/storytime` Vendoring Recipe

1. Copy from `apps/student-liff/public/fonts/` → **`apps/storytime/app/look/fonts/`** (keeps Storytime self-contained for Docker builds and avoids breaking `apps/storytime`'s standalone `outputFileTracingRoot` asset paths):
   - `Kodchasan-SemiBold.woff2` (SHA-256: `8b428f71a822be40dd9c6e31d5415f9b956becd486e39f86ec5a61c61bedb1e6`)
   - `Kodchasan-Bold.woff2` (SHA-256: `1403e37b4c2e75ccd08e242fb6b7136a529407a41d3dbc2b994e299ac4e65c8`)
   - `NotoSansThaiLooped-Variable.woff2` (SHA-256: `8be69d46cad53a332cdfbd75ed459e3eb57d38ca17c827eea6cc03d79d53e801`)
2. **CRITICAL License Filename Catch:** `apps/storytime/next.config.ts` line 8 already has:
   ```ts
   outputFileTracingIncludes: {
     "/*": ["./content/l2/*.json", "./app/look/fonts/OFL-*.txt"],
   }
   ```
   `apps/student-liff/public/fonts/` names its licenses `kodchasan-OFL.txt` and `notosansthailooped-OFL.txt` — which **do NOT match `OFL-*.txt`!** When copying into `apps/storytime/app/look/fonts/`, **rename** them to:
   - `OFL-Kodchasan.txt`
   - `OFL-NotoSansThaiLooped.txt`
   *(Remove `fredoka-latin.woff2`, `mitr-500-thai.woff2`, `Sarabun-*.ttf`, and their old `OFL-*.txt` files only once all references in `look.css` and tests are migrated.)*
3. Update `apps/storytime/app/[locale]/layout.tsx` to load `kodchasan` (`preload: false`, `--font-kodchasan`) and `notoLooped` (`preload: true`, `--font-noto-thai-looped`), matching `student-liff`.
4. Confirm `OFL-Kodchasan.txt` and `OFL-NotoSansThaiLooped.txt` appear in `apps/storytime/.next/standalone/apps/storytime/app/look/fonts/` after `npm run build -w storytime`.

### LINE WebView Performance Budget Checks (Automated Gate for Wave 6)

| Check | Budget / Rule | Baseline Audit Finding |
| --- | --- | --- |
| Font `<link rel="preload">` bytes | **≤ 110 KB (112,640 B)** per route | ⚠️ Current `student-liff` defaults both fonts to `preload: true` (~175.9 KB). Fix with `kodchasan: { preload: false }` (**102.3 KB**) in Wave 1/2! |
| `backdrop-filter` / `backdrop-blur` on scrolling surfaces | **0 occurrences** outside the 6 untouched mini-games | ✅ **0** non-game occurrences found across `student-liff`, `admin-console`, `storytime`, and non-game `tutor-pwa` (all hits live in `components/games/**`, `games-runtime/VirtualDPad.tsx`, and `*TeachingGame.tsx`). |
| Expensive full-screen CSS `filter: blur(...)` | Avoid runtime blur on fixed backgrounds | ⚠️ [apps/storytime/app/look.css:83](../../apps/storytime/app/look.css#L83) applies `filter: blur(6px) saturate(1.05)` to `main[data-place]::before` (`position: fixed`). Recommend pre-blurring biome backgrounds or using a static scrim overlay in Wave 3 to protect low-end Android GPU rasterization. |
| Animation properties | `transform` / `opacity` only; respect `prefers-reduced-motion` | Enforced in `@tutor-advantage/ui` & `base.css` |
| External font network requests | **0 requests** to `fonts.googleapis.com` / `fonts.gstatic.com` | ✅ Self-hosted WOFF2 via `next/font/local` across all 4 apps |
| `font-synthesis` | `none` on `body` | Enforced via `@tutor-advantage/design-tokens/base.css` |

---

## 5. Baseline Verification Results & Environment Probe

### Build & Contract Checks (Run on clean Wave 0 HEAD `4cfcc337`)
- **`npm run build:packages`**: **PASS** (exit `0`, **3.78s**) — `@tutor-advantage/shared-config` + `@tutor-advantage/database` built cleanly.
- **`npm run contract:check`**: **PASS** (exit `0`, **0.57s**) — `OpenAPI route contracts match their service implementations.`

### Vitest Unit Suite (`npx vitest run`)
- **Full run:** `326 passed | 2 failed (328 test files)`, **`3,537 passed | 1 failed | 2 skipped (3,540 tests)`**, Vitest duration **226.95s** (wall **229.81s**), exit `1`.
- **Failure root-cause check (`systematic-debugging` Phase 1):** Both failures were **timeout-under-parallel-CPU contention**, not logic regressions:
  1. `services/learning-service/src/services/AIEvaluator.test.ts` — `beforeAll` dynamic import timed out at `15000ms`.
  2. `packages/contracts/openapi-contract.test.ts` — `accepts tutor signup intent and rejects arbitrary role selection` timed out at `5000ms`.
- **Isolated re-run of those 2 files:** **PASS — `2 passed (2 files), 63 passed (63 tests)` in `2.38s`**.
- **Existing warnings observed:**
  - `VITE_CONFIG_NATIVE_IGNORE_WARNING` hint (3×): `ESM syntax in a file loaded as CommonJS (vitest.config.ts:1:1)`.
  - `AIEvaluator.test.ts` logs intentional negative-test ERROR events to stdout when mocking provider failures (expected behavior).

### Environment Probe (for Wave 6 Visual & Integration Testing)

| Tool / Service | Status | Notes |
| --- | --- | --- |
| **Node / npm** | `v24.16.0` / `11.13.0` | ⚠️ Root `package.json` `engines` specifies `>=22.23.4 <23`. Docker images use `node:22.23.4-slim`. Flag for CI/local parity check (do not assume Node 24-only APIs). |
| **Playwright (`playwright` / `playwright-core`)** | **Not installed in repo `node_modules`** | `$env:LOCALAPPDATA\ms-playwright` contains only `.links` and `__dirlock` (no cached Chromium binary). |
| **System Browsers** | **Chrome ✅ / Edge ✅** | `C:\Program Files\Google\Chrome\Application\chrome.exe` and `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` are both present — Wave 6 can drive Edge/Chrome via `executablePath` using `npx playwright` / `playwright-core` without downloading a 150 MB Chromium bundle. |
| **Local PostgreSQL (`postgresql-x64-16`)** | **Running ✅ (port `5433`)** | Port `5432` is **closed**; port **`5433`** is **open**. Note `.env.integration.example` defaults to `localhost:5432/tutor_advantage_test` — Wave 6 should verify `.env.integration` targets port `5433` (never read/log secrets). `vitest.config.integration.ts` is present. |
| **`psql` / `pg_isready` / `docker`** | Not on default PowerShell `PATH` | Use Prisma CLI (`@tutor-advantage/database`) or add Postgres 16 `bin` to session `PATH` if needed; confirm Docker Desktop availability before running container build smoke checks. |
| **Gitignore note** | Untracked `skills-lock.json` | Generated by `npx skills add` at repo root; leave out of commits or add to `.gitignore` in Wave 1 cleanup. |

---

## 6. Department Skill Playbook & Readiness Checklist

### Installed & Consulted Skills (`.agents/skills/`)
- **`vercel-react-best-practices`** (`vercel-labs/agent-skills`) — Waterfall elimination (`Promise.all` stages in both BFF endpoints), barrel-import avoidance in `packages/ui`, server/client split, `useCachedResource` dedup.
- **`vercel-composition-patterns`** (`vercel-labs/agent-skills`) — Compound components, no boolean prop explosion, React 19 direct `ref` prop (no `forwardRef`).
- **`prisma-cli`** (`prisma/skills`) — *Version caveat:* Skill targets Prisma ORM 7 (`prisma.config.ts`), whereas **this repo runs Prisma `5.22.0`**. Use project-pinned Prisma 5.22.0 CLI only (`--schema=packages/database/prisma/schema.prisma`), never `prisma@latest`, never destructive `reset`/`push --force-reset`. *(Note: Snyk flagged `prisma-cli` as High Risk during install; read reference text only, executed zero scripts.)*
- **`systematic-debugging`** (`obra/superpowers`) — Root-cause isolation used on the 2 baseline Vitest timeout flakes before concluding they pass cleanly in isolation.
- **`test-driven-development`** (`obra/superpowers`) — Wave 1+ rule: failing contract/unit test first for `/v1/student/learning-home`, `/v1/tutor/cockpit`, `verify-contrast.mjs`, and `packages/api-client`.
- **`nodejs-backend-patterns`** (`wshobson/agents`) — Clean replacement for unavailable `langfuse/skills@backend-development`; Express middleware, typed custom errors, structured Winston logging, graceful shutdown, OpenAPI validation.

### Wave 0 → Wave 1 Readiness Checklist
- [x] Exact package architecture, `exports`, TS configs, and `vitest.config.ts` aliases specified for `design-tokens`, `ui`, `api-client`.
- [x] Exact Tailwind v4 `@source` relative depths verified per app (`../../../../packages/ui/src` for 3 apps; `../../../packages/ui/src` for `storytime` with `source(none)`).
- [x] `transpilePackages` and standalone `Dockerfile` updates specified for all 4 apps (including `storytime/Dockerfile` workspace fix and `student-liff` Webpack lock).
- [x] Full OpenAPI 3.1 contracts defined for `GET /v1/student/learning-home` and `GET /v1/tutor/cockpit` with backward compatibility guaranteed.
- [x] Safe-V1 stars/badges/streak aligned strictly with `PRODUCT.md` and existing DB tables (zero breaking migrations).
- [x] Additive-only Prisma index audit complete (3 P1, 2 P2, 2 P3).
- [x] Storytime font vendoring plan includes license rename catch (`OFL-*.txt`) and LINE WebView ≤ 110 KB preload fix (`kodchasan: { preload: false }`).
- [x] Baseline `build:packages`, `contract:check`, `vitest run` (plus isolated re-run), and environment probe recorded.
- [x] Zero code, config, schema, or `package.json` files modified in Wave 0.
