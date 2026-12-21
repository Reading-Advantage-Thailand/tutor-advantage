# Tokens v2 — Reedy Universe (All 4 Apps, Light & Dark)

> **Status:** Authoritative Wave 0 Token Contract for `@tutor-advantage/design-tokens`
> **Outputs Generated in Wave 1:** `packages/design-tokens/dist/{base,student,storytime,tutor,admin,legacy-games-compat}.css` + typed TS exports + `verify-contrast.mjs`
> **Baseline:** Preserves every semantic token name from `docs/design/redesign-2026-11/tokens.md` (522 verified pairs, 0 failing) and adds **Storytime v2**, **Adventure Path / Gamification Kit**, and **strict isolation of frozen legacy ramps**.

---

## 1. Architecture & Isolation Rules

1. **Zero Frozen Legacy Ramps in App CSS:** The legacy variables (`--neutral-50..900`, `--accent-amber`, `--accent-amber-light`, `--accent-red`, `--accent-red-light`, `--accent-blue`, `--accent-blue-light`, `--accent-purple`, `--accent-purple-light`, `--accent-emerald`, `--accent-emerald-light`) are **REMOVED** from `student.css`, `storytime.css`, `tutor.css`, and `admin.css`. They move exclusively into `dist/legacy-games-compat.css`, imported ONLY by the 6 mini-game wrappers (`data-motion="full"`).
2. **Theme Root Scoping:** Every app declares `:root, .theme-light` and `.dark` (with `color-scheme: only light` / `only dark` on `student` & `storytime`, `light` / `dark` on `tutor` & `admin`). Derived aliases (shadcn tokens, retired flat aliases, font aliases) MUST be re-declared on `:root, .theme-light, .dark` so nested forced-theme preview panes (`/dev/ui-kit`) recompute locally instead of inheriting `<html>`.
3. **No Hex in shadcn Aliases:** `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--sidebar*` point solely to semantic variables.
4. **No `--font-display` inside `@theme inline`:** `:root` owns `--font-display`; `@theme inline` exposes `--font-sans: var(--font-body); --font-heading: var(--font-display);` to avoid Tailwind v4 self-referential cycles.
5. **Retired Names (Flat Aliases Only):** Keep `--gradient-brand`, `--hero-bg`, `--shadow-green`, `--shadow-green-lg`, `--nav-glass-bg`, `--nav-glass-border`, `--nav-active-bg`, `--surface-card-trans` as flat semantic aliases during migration so zero gradients or glass sneak back in.

---

## 2. Shared Primitive Palette (`base.css` / JS source)

Primitives are the single source of truth; apps consume semantic tokens (except `--brand-50..900` exposed for `bg-brand-*` utilities).

| Ramp | Values |
|---|---|
| **Jade (Brand — Reedy's hoodie)** | `jade50` `#ecfbf4` · `jade100` `#d4f5e6` · `jade200` `#a9e9cf` · `jade300` `#6fd8b0` · `jade400` `#2fc490` · `jade500` `#0caa75` · `jade600` `#008c62` · `jade700` `#007352` · `jade800` `#005a41` · `jade900` `#0b4334` · `jade950` `#062a21` |
| **Tangerine (Accent text — Reedy's fur)** | `tang100` `#ffe8d3` · `tang200` `#ffd0a6` · `tang300` `#ffb072` · `tang600` `#d4600f` · `tang700` `#ad4a0b` · `tang800` `#86390c` |
| **Sunshine (REWARDS ONLY, max 1/view)** | `sun100` `#fff3c4` · `sun200` `#ffe58a` · `sun300` `#ffd65a` · `sun400` `#ffc72c` · `sun800` `#6e4b00` · `sun900` `#3d2900` · `sunEdgeL` `#b07c00` · `sunEdgeD` `#a87700` |
| **Sky (Info & Focus)** | `sky100` `#e2eeff` · `sky200` `#c3dbff` · `sky300` `#8cb8ff` · `sky500` `#2f7fe8` · `sky600` `#1d66cf` · `sky700` `#1752a8` |
| **Success** | `suc100` `#e2f6e7` · `suc200` `#b4e6c2` · `suc400` `#6fdc8f` · `suc600` `#18803f` · `suc700` `#17703a` · `sucDarkBg` `#12301e` · `sucDarkBd` `#1f4d31` |
| **Coral (Danger)** | `coral100` `#ffe4e0` · `coral200` `#ffc6bd` · `coral300` `#ff9d8f` · `coral500` `#ec4f3c` · `coral600` `#cc3626` · `coral700` `#a92b1e` · `coralDarkBg` `#3a1a16` · `coralDarkBd` `#5e2a22` · `coralDarkInk` `#2a0a05` |
| **Plum / Berry / Teal (Tiles & CEFR)** | `plum100` `#eee9ff` · `plum300` `#b9a5ff` · `plum600` `#6e4fd8` · `plum700` `#5536b8` · `berry100` `#ffe5f1` · `berry300` `#ff9cc9` · `berry600` `#bf2c77` · `teal100` `#d6f4f2` · `teal300` `#5fd6cc` · `teal700` `#0b716c` |
| **Answer Tiles A–D (Shared S & T only)** | `ansBerry` `#c81e5a` (edgeL `#8c1540` / edgeD `#6b1031`) · `ansOcean` `#0f6fc6` (edgeL `#0a4b87` / edgeD `#083c6c`) · `ansSun` `#ffc72c` (edgeL `#b98400` / edgeD `#946a00`) · `ansViolet` `#4b2ca0` (edgeL `#2c1868` / edgeD `#22134f`) |
| **Medals** | `gold` `#ffc72c` · `silver` `#dde3e6` · `bronze` `#f2b48a` · `onMedal` `#13211f` |
| **Paper / Ink (Light Neutrals)** | `white` `#ffffff` · `paperStudent` `#fffaf3` · `paperTutor` `#f8f5ef` · `paperAdmin` `#f6f5f1` · `stone700` `#4f483d` · `ink700` `#33403f` · `ink900` `#13211f` |
| **Night / Mist (Dark Neutrals)** | `mist100` `#f3efe7` · `mist200` `#d6dcd7` · `mist300` `#b8c2bd` · `adminMist100` `#eef0ec` · `adminMist200` `#cdd3d0` · `adminMist300` `#a3ada9` |
| **LINE Brand (Exception)** | `lineGreen` `#06c755` · `lineHover` `#05b34d` · `linePressed` `#048b3c` · `lineLight` `#e6f9ed` |

> **Retired:** `paper100` (`#fff4e6`, rendered peach), Storytime's `#92400e` brown chrome / `#fcd34d` amber plaque / `#fffaf0` cream / `#6b3a14` html ground, and `--font-sarabun` / `--font-display-latin` (Fredoka) / `--font-display-thai` (Mitr).

---

## 3. Shared Semantic Tokens (Identical Across All 4 Apps Unless Overridden in §4)

| Token | Light | Dark | Role |
|---|---|---|---|
| `--brand-50` | `#ecfbf4` | `#0c2a20` | Softest jade tint |
| `--brand-100` | `#d4f5e6` | `#123a2e` | Brand tint |
| `--brand-200` | `#a9e9cf` | `#1a5040` | Brand soft border / selection |
| `--brand-300` | `#6fd8b0` | `#6fd8b0` | Ramp 300 |
| `--brand-400` | `#2fc490` | `#2fc490` | Ramp 400 |
| `--brand-500` | `#0caa75` | `#0caa75` | Ramp 500 |
| `--brand-600` | `#008c62` | `#008c62` | Ramp 600 |
| `--brand-700` | `#007352` | `#007352` | Ramp 700 (core brand) |
| `--brand-800` | `#005a41` | `#005a41` | Ramp 800 |
| `--brand-900` | `#0b4334` | `#0b4334` | Ramp 900 |
| `--brand-fg` | `#007352` | `#54d8a5` | Brand text / link / active icon |
| `--brand-vivid` | `#008c62` | `#2fc490` | Progress bar fill / switch ON |
| `--brand-solid` | `#007352` | `#3ccf98` | Primary solid button / active fill |
| `--brand-solid-pressed` | `#005a41` | `#2fc490` | Primary pressed fill |
| `--brand-solid-edge` | `#0b4334` | `#008c62` | Primary clay ledge |
| `--on-brand` | `#ffffff` | `#062a21` | **Mandatory** text/icon on `--brand-solid` (never `text-white`!) |
| `--brand-soft` | `#d4f5e6` | `#153d31` | Active nav pill / tonal button / selected bg |
| `--brand-soft-border` | `#a9e9cf` | `#1f5544` | Soft brand border / ledge |
| `--brand-soft-fg` | `#005a41` | `#9eeccb` | Text/icon on `--brand-soft` |
| `--accent-solid` | `#ffc72c` | `#ffc72c` | **REWARDS ONLY** (stars, streak, earned points, goal bar) |
| `--on-accent` | `#3d2900` | `#3d2900` | Text/icon on `--accent-solid` |
| `--accent-edge` | `#b07c00` | `#a87700` | Sunshine reward ledge / outer rim |
| `--accent-fg` | `#ad4a0b` | `#ffb072` | Tangerine warm accent text |
| `--accent-soft` | `#ffe8d3` | `#3a2414` | Soft tangerine tile/chip bg |
| `--accent-soft-fg` | `#86390c` | `#ffd0a6` | Text on `--accent-soft` |
| `--success-fg` / `--success-bg` / `--success-border` | `#17703a` / `#e2f6e7` / `#b4e6c2` | `#6fdc8f` / `#12301e` / `#1f4d31` | Success badge, notice, banner |
| `--success-solid` / `--on-success` | `#18803f` / `#ffffff` | `#18803f` / `#ffffff` | Correct reveal ring/bar |
| `--warning-fg` / `--warning-bg` / `--warning-border` | `#6e4b00` / `#fff3c4` / `#ffe58a` | `#ffd65a` / `#33270a` / `#5a4510` | Pending / warning notice |
| `--warning-solid` / `--on-warning` | `#ffc72c` / `#3d2900` | `#ffc72c` / `#3d2900` | Pending payment CTA |
| `--danger-fg` / `--danger-bg` / `--danger-border` | `#a92b1e` / `#ffe4e0` / `#ffc6bd` | `#ff9d8f` / `#3a1a16` / `#5e2a22` | Error / destructive notice |
| `--danger-solid` / `--on-danger` | `#cc3626` / `#ffffff` | `#ec4f3c` / `#2a0a05` | Destructive button / alert badge |
| `--info-fg` / `--info-bg` / `--info-border` / `--info-solid` | `#1752a8` / `#e2eeff` / `#c3dbff` / `#1d66cf` | `#8cb8ff` / `#132a45` / `#1f416b` / `#2f7fe8` | Info banner / pending AI |
| `--tile-brand` / `--icon-brand` | `#d4f5e6` / `#007352` | `#153d31` / `#6fe0b4` | Tile tone pair |
| `--tile-amber` / `--icon-amber` | `#fff3c4` / `#6e4b00` | `#33270a` / `#ffd65a` | Tile tone pair |
| `--tile-blue` / `--icon-blue` | `#e2eeff` / `#1752a8` | `#132a45` / `#8cb8ff` | Tile tone pair (chat) |
| `--tile-purple` / `--icon-purple` | `#eee9ff` / `#5536b8` | `#261d45` / `#b9a5ff` | Tile tone pair (schedule / A1) |
| `--tile-pink` / `--icon-pink` | `#ffe5f1` / `#bf2c77` | `#3a1729` / `#ff9cc9` | Tile tone pair (B2) |
| `--tile-red` / `--icon-red` | `#ffe4e0` / `#a92b1e` | `#3a1a16` / `#ff9a8a` | Tile tone pair (risk) |
| `--tile-teal` / `--icon-teal` | `#d6f4f2` / `#0b716c` | `#0f3532` / `#5fd6cc` | Tile tone pair (history / A0) |
| `--tile-orange` / `--icon-orange` | `#ffe8d3` / `#ad4a0b` | `#3a2414` / `#ffb072` | Tile tone pair (payment / B1) |
| `--tile-neutral` / `--icon-neutral` | `#f3ece1` / `#4f483d` | `#25332f` / `#b8c2bd` | Tile tone pair (settings) |
| `--focus-ring` / `--focus-ring-ink` | `#1d66cf` / `#8cb8ff` | `#8cb8ff` / `#8cb8ff` | 3px solid, 2px offset |
| `--chart-1..5` | `#008c62` · `#1d66cf` · `#d4600f` · `#bf2c77` · `#6e4fd8` | `#6fd8b0` · `#8cb8ff` · `#ffb072` · `#ff9cc9` · `#b9a5ff` | Charts & micro-bars |
| `--line-green` / `--on-line` / `-hover` / `-pressed` | `#06c755` / `#ffffff` / `#05b34d` / `#048b3c` | `#06c755` / `#ffffff` / `#05b34d` / `#048b3c` | LINE login button ONLY |
| `--logo-bg` / `--logo-fg` | `#007352` / `#ffffff` | `#007352` / `#ffffff` | TA mark (constant both themes) |
| `--medal-gold` / `--medal-silver` / `--medal-bronze` / `--on-medal` | `#ffc72c` / `#dde3e6` / `#f2b48a` / `#13211f` | `#ffc72c` / `#dde3e6` / `#f2b48a` / `#13211f` | Podium & leaderboard ranks 1–3 |
| `--highlight-bg` / `--highlight-text` | `#fff3c4` / `#6e4b00` | `#33270a` / `#ffd65a` | Vocab highlight in reading |
| `--highlight-mark` | `#ffd65a` | `#6e4b00` | Static headline marker |
| `--answer-a` / `--on-answer-a` / `--answer-a-edge` | `#c81e5a` / `#ffffff` / `#8c1540` | `#c81e5a` / `#ffffff` / `#6b1031` | Student & Tutor Presenter only |
| `--answer-b` / `--on-answer-b` / `--answer-b-edge` | `#0f6fc6` / `#ffffff` / `#0a4b87` | `#0f6fc6` / `#ffffff` / `#083c6c` | Student & Tutor Presenter only |
| `--answer-c` / `--on-answer-c` / `--answer-c-edge` | `#ffc72c` / `#3d2900` / `#b98400` | `#ffc72c` / `#3d2900` / `#946a00` | Student & Tutor Presenter only |
| `--answer-d` / `--on-answer-d` / `--answer-d-edge` | `#4b2ca0` / `#ffffff` / `#2c1868` | `#4b2ca0` / `#ffffff` / `#22134f` | Student & Tutor Presenter only |
| `--answer-rim` | `rgba(255, 255, 255, 0)` | `rgba(255, 255, 255, 0.38)` | Dark-mode boundary ring on A/B/D tiles |

---

## 4. Per-App Surface, Neutral & Domain Token Tables (Light & Dark)

### 4.1 `student-liff` (`dist/student.css`)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `--surface-bg` | `#fffaf3` | `#101c1b` | Warm Paper / Night-Green |
| `--surface-card` | `#ffffff` | `#1b2b29` | Card surface |
| `--surface-muted` | `#fdf0de` | `#152321` | Wells, muted rows |
| `--surface-elevated` | `#ffffff` | `#213431` | Sheets, popovers, toasts |
| `--surface-nav` | `#ffffff` | `#1b2b29` | App bar & bottom TabBar |
| `--surface-border` | `rgba(110, 76, 28, 0.10)` | `rgba(220, 240, 230, 0.10)` | Subtle border |
| `--clay-rim` | `#efdfc6` | `#2c403c` | Mandatory `1.5px` card rim |
| `--clay-ledge` | `#ead6b8` | `#0a1312` | `4px` ledge on tappables only |
| `--hairline` | `rgba(110, 76, 28, 0.13)` | `rgba(220, 240, 230, 0.12)` | Dividers |
| `--field-border` | `#8c7f6c` | `#76877f` | `2px` input border (≥ 3.48:1) |
| `--fill-muted` | `rgba(140, 110, 70, 0.12)` | `rgba(200, 220, 210, 0.10)` | Switch off, chips |
| `--press-tint` | `rgba(19, 33, 31, 0.06)` | `rgba(255, 255, 255, 0.07)` | Flat row press |
| `--skeleton-base` / `--skeleton-shine` | `#f3e7d6` / `rgba(255, 255, 255, 0.65)` | `#22322f` / `rgba(255, 255, 255, 0.06)` | Shimmer sweep |
| `--scrim` | `rgba(19, 33, 31, 0.45)` | `rgba(0, 0, 0, 0.60)` | Sheet backdrop |
| `--text-primary` / `-secondary` / `-tertiary` | `#13211f` / `#45524f` / `#5d6965` | `#f3efe7` / `#d6dcd7` / `#a7b2ad` | ≥ 5.09:1 all surfaces |
| `--hero-bg-base` | `#d4f5e6` | `#143a2f` | Student home/class hero |
| `--hero-fg` / `--hero-fg-muted` | `#062a21` / `#005a41` | `#f0fbf5` / `#a9e9cf` | Hero copy |
| `--hero-blob-a` / `--hero-blob-b` | `#a9e9cf` / `#c3dbff` | `#1a5040` / `#1f416b` | Non-sunshine flat circles |
| `--hero-chip` / `--hero-ring` / `--hero-progress-track` | `rgba(255,255,255,0.78)` / `rgba(6,42,33,0.12)` / `rgba(6,42,33,0.12)` | `rgba(255,255,255,0.10)` / `rgba(255,255,255,0.16)` / `rgba(255,255,255,0.18)` | Chips & tracks on hero |
| `--track` | `#f1e4d1` | `#2b3d3a` | Progress bar track |
| `--shadow-card` | `0 1px 0 rgb(110 76 28 / 0.05), 0 14px 28px -22px rgb(110 76 28 / 0.40)` | `0 1px 0 rgb(0 0 0 / 0.35), 0 14px 28px -22px rgb(0 0 0 / 0.70)` | Containers (no ledge) |
| `--shadow-tap` | `0 var(--ledge) 0 var(--clay-ledge), 0 14px 28px -22px rgb(110 76 28 / 0.40)` | `0 var(--ledge) 0 var(--clay-ledge), 0 14px 28px -22px rgb(0 0 0 / 0.70)` | Tappables only |
| `--shadow-float` | `0 -12px 32px -14px rgb(90 60 20 / 0.30)` | `0 -12px 32px -14px rgb(0 0 0 / 0.60)` | Bottom TabBar |
| `--shadow-popover` | `0 16px 40px -12px rgb(60 40 10 / 0.28), 0 2px 6px rgb(60 40 10 / 0.08)` | `0 16px 40px -12px rgb(0 0 0 / 0.70), 0 0 0 1px rgb(255 255 255 / 0.06)` | Popovers, toasts |

**New Adventure Path & Gamification Tokens (Shared by `student.css` & `storytime.css`):**

| Token | Light | Dark | Purpose |
|---|---|---|---|
| `--path-stroke` | `#8c7f6c` | `#76877f` | Upcoming dashed connector curve (3.77:1 / 4.60:1) |
| `--path-done` | `#008c62` | `#2fc490` | Completed solid connector curve (4.10:1 / 7.82:1) |
| `--node-locked-bg` / `--node-locked-fg` / `--node-locked-edge` | `#f3ece1` / `#4f483d` / `#d8ccb9` | `#25332f` / `#b8c2bd` / `#13201e` | Locked step (7.69:1 / 7.21:1) |
| `--node-done-bg` / `--node-done-fg` / `--node-done-edge` | `#d4f5e6` / `#005a41` / `#a9e9cf` | `#153d31` / `#9eeccb` / `#0c2a20` | Completed lesson/week (7.09:1 / 8.78:1) |
| `--node-current-bg` / `--node-current-fg` / `--node-current-edge` | `#007352` / `#ffffff` / `#0b4334` | `#3ccf98` / `#062a21` / `#008c62` | Active next lesson (5.88:1 / 7.77:1) |
| `--node-live-bg` / `--node-live-fg` / `--node-live-edge` | `#c81e5a` / `#ffffff` / `#8c1540` | `#c81e5a` / `#ffffff` / `#6b1031` | Active live class node (5.54:1; paired with "สดตอนนี้" dot+word) |
| `--node-reward-bg` / `--node-reward-fg` / `--node-reward-edge` | `#ffc72c` / `#3d2900` / `#b07c00` | `#ffc72c` / `#3d2900` / `#a87700` | Chest / milestone trophy node (counts as view's 1 sunshine group!) |

### 4.2 `storytime` (`dist/storytime.css`) — Harmonized Reedy Universe

Inherits **every** surface, neutral, brand, accent, semantic, tile, focus, track, and Adventure Path token directly from `student-liff` (§4.1), adding Storytime biome-harmonization tokens below. **All legacy brown/amber chrome tokens (`--st-amber`, `--st-brown`, `--st-ink`, `--st-ink-soft`, `--sq-cream`, `--sq-chip-text`, `--sq-display`, `--sq-shadow`) are retired after migration.**

| New Token | Light | Dark | Replaces / Role |
|---|---|---|---|
| `--st-biome-base` | `#2b6a3a` | `#122e22` | Painted art fallback base under WebP biomes |
| `--st-biome-scrim-top` | `rgba(6, 42, 33, 0.14)` | `rgba(10, 19, 18, 0.56)` | Top of vertical vignette over `ground-*.webp` |
| `--st-biome-scrim-bottom` | `rgba(6, 42, 33, 0.44)` | `rgba(10, 19, 18, 0.80)` | Bottom of vertical vignette over `ground-*.webp` |
| `--st-biome-scrim-edge` | `rgba(6, 42, 33, 0.52)` | `rgba(10, 19, 18, 0.86)` | Outer radial vignette replacing brown 60% vignette |
| `--st-hero-rule` | `var(--brand-solid)` (`#007352`) | `var(--brand-solid)` (`#3ccf98`) | Bottom border of `header[data-hero]` (was `#fcd34d`) |
| `--st-hero-shadow` | `0 6px 0 rgb(11 67 52 / 0.32), 0 14px 28px rgb(6 42 33 / 0.24)` | `0 6px 0 rgb(0 0 0 / 0.52), 0 14px 28px rgb(0 0 0 / 0.48)` | Hero window drop edge |
| `--st-plaque-bg` | `#ffffff` | `#1b2b29` | Title plaque fill (was amber `#fcd34d`; frees Sunshine for rewards!) |
| `--st-plaque-fg` | `#062a21` | `#f0fbf5` | Title plaque ink (15.43:1 / 13.06:1) |
| `--st-plaque-ring` | `#007352` | `#3ccf98` | `4px` outer plaque ring (replaces `--st-brown` ring) |
| `--st-stitch-ring` | `var(--brand-soft-border)` (`#a9e9cf`) | `var(--brand-soft-border)` (`#1f5544`) | Gentle dashed inner storybook frame on reading/decodable cards |
| `--st-level-pill-bg` / `-fg` | `#007352` / `#ffffff` | `#3ccf98` / `#062a21` | `[data-level-week]` pill (5.88:1 / 7.77:1) |
| `--st-tile-thumb-ring` | `var(--brand-soft-border)` | `var(--brand-soft-border)` | Ring around `72px` circular biome thumbnail |
| `--st-done-bg` / `-fg` / `-edge` | `#ffc72c` / `#3d2900` / `#b07c00` | `#ffc72c` / `#3d2900` / `#a87700` | `[data-done-badge]` **earned reward disc** (8.88:1) |
| `--st-lyric-active-bg` | `#d4f5e6` | `#153d31` | Active karaoke lyric row (`13.23:1` / `11.37:1` w/ `--st-lyric-active-fg`) |
| `--st-lyric-active-fg` | `#062a21` | `#f0fbf5` | Active karaoke lyric text |
| `--st-lyric-active-border` | `#007352` | `#3ccf98` | Full `2px` border on active lyric row (no side-stripe bar!) |
| `--st-gesture-bg` / `-fg` | `#ecfbf4` / `#005a41` | `#12301e` / `#9eeccb` | `[data-action-chip]` gesture hint pill (7.75:1 / 10.44:1) |
| `--st-reader-frame-border` | `#ffffff` | `#2c403c` | Inner mat around storybook page illustration |
| `--st-section-pill-bg` / `-fg` | `#062a21` / `#f0fbf5` | `#143a2f` / `#f0fbf5` | Section heading pill over painted biome (14.57:1 / 11.83:1) |
| `--st-page-pad` | `16px` (`24px` ≥ 640px) | inherits | Kept for edge-bleeding phone song stage |
| `--touch-min` | **`48px`** | inherits | Storybook child tap-target floor |
| `--ring-card` | `2px` | inherits | Slightly bolder storybook card rim |

> **Deprecated Alias Map (Temporary during Wave 4 Storytime PR only — delete before Wave 6 sign-off):**
> `--sq-cream → var(--surface-card)`, `--st-ink → var(--text-primary)`, `--st-ink-soft → var(--text-secondary)`, `--st-brown → var(--brand-solid)`, `--st-amber → var(--brand-soft)`, `--sq-display → var(--font-display)`, `--sq-chip-text → var(--st-section-pill-fg)`.

### 4.3 `tutor-pwa` (`dist/tutor.css`)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `--surface-bg` | `#f8f5ef` | `#0f1918` | Tutor warm paper / night-green |
| `--surface-card` | `#ffffff` | `#172422` | Card surface |
| `--surface-muted` | `#f3eee5` | `#13201e` | Wells, table headers |
| `--surface-elevated` | `#ffffff` | `#1d2c2a` | Popovers, dialogs |
| `--surface-nav` | `#ffffff` | `#172422` | App bar & TabBar |
| `--surface-sidebar` | `#ffffff` | `#122019` | Desktop side nav |
| `--surface-white` | `#ffffff` | `#ffffff` | QR quiet zone (constant both themes) |
| `--surface-border` | `rgba(80, 60, 30, 0.10)` | `rgba(220, 240, 230, 0.09)` | Subtle border |
| `--clay-rim` | `#ece3d5` | `#283a37` | Mandatory `1px` card rim |
| `--clay-ledge` | `#e6dac8` | `#0a1312` | `2px` ledge (primary & tappable cards only) |
| `--hairline` / `--hairline-strong` | `rgba(80,60,30,0.12)` / `rgba(80,60,30,0.22)` | `rgba(220,240,230,0.11)` / `rgba(220,240,230,0.20)` | Dividers |
| `--field-border` | `#8a7f70` | `#74857e` | `1px` input border (≥ 3.40:1) |
| `--text-primary` / `-secondary` / `-tertiary` | `#13211f` / `#45524f` / `#5b6763` | `#f3efe7` / `#d6dcd7` / `#a7b2ad` | ≥ 5.10:1 |
| `--neutral-fg` / `--neutral-bg` / `--neutral-border` | `#33403f` / `#efeae1` / `#ddd4c6` | `#d6dcd7` / `#24322f` / `#33433f` | Neutral status chips |
| `--hero-bg-base` | `#ecfbf4` | `#13342a` | Soft hero surface |
| `--hero-fg` / `--hero-fg-muted` | `#062a21` / `#005a41` | `#f0fbf5` / `#a9e9cf` | Hero text |
| `--ink-bg` / `--ink-rim` | `#062a21` / `rgba(255,255,255,0)` | `#13342a` / `rgba(255,255,255,0.10)` | **The one dark wallet hero per screen** |
| `--ink-fg` / `--ink-fg-muted` / `--ink-accent-fg` | `#ffffff` / `#a9e9cf` / `#ffd65a` | `#f0fbf5` / `#a9e9cf` / `#ffd65a` | Ink hero copy & goal shortfall |
| `--ink-chip` / `--ink-track` | `rgba(255,255,255,0.12)` / `rgba(255,255,255,0.18)` | `rgba(255,255,255,0.10)` / `rgba(255,255,255,0.16)` | Rate chip & earnings goal ring/bar track |
| `--row-hover` / `--row-selected` | `#faf7f1` / `#e9f7f0` | `#1b2a28` / `#15302a` | List & table rows |
| `--table-edge-shadow` | `rgb(80 55 20 / 0.16)` | `rgb(0 0 0 / 0.75)` | Scroll edge hint |
| `--track` | `#ece4d7` | `#2b3d3a` | Progress bar track |
| `--skeleton-base` / `--skeleton-shine` | `#f3e7d6` / `rgba(255,255,255,0.65)` | `#22322f` / `rgba(255,255,255,0.06)` | Skeleton shimmer |
| `--scrim` | `rgba(19, 33, 31, 0.45)` | `rgba(0, 0, 0, 0.60)` | Sheet/dialog backdrop |
| `--shadow-card` | `0 1px 2px rgb(80 55 20 / 0.05)` | `0 1px 2px rgb(0 0 0 / 0.35)` | Containers |
| `--shadow-tap` | `0 var(--ledge) 0 var(--clay-ledge), 0 10px 24px -18px rgb(80 55 20 / 0.35)` | `0 var(--ledge) 0 rgb(0 0 0 / 0.35), 0 10px 24px -18px rgb(0 0 0 / 0.80)` | Primary & tappable cards |
| `--shadow-raised` | `0 18px 36px -20px rgb(6 42 33 / 0.55), 0 2px 6px rgb(40 30 15 / 0.06)` | `inset 0 1px 0 rgb(255 255 255 / 0.05), 0 18px 36px -18px rgb(0 0 0 / 0.80)` | Ink wallet hero |
| `--shadow-popover` | `0 16px 40px -12px rgb(60 40 10 / 0.28), 0 2px 6px rgb(60 40 10 / 0.08)` | `0 16px 40px -12px rgb(0 0 0 / 0.70), 0 0 0 1px rgb(255 255 255 / 0.06)` | Menus, popovers |

### 4.4 `admin-console` (`dist/admin.css`)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `--surface-bg` | `#f6f5f1` | `#0f1413` | Quietest warm neutral paper / charcoal-green |
| `--surface-card` | `#ffffff` | `#161c1b` | Card & DataTable surface |
| `--surface-muted` | `#f1efea` | `#1b2221` | Table header, wells |
| `--surface-elevated` | `#ffffff` | `#1f2726` | CommandPalette, side sheet, popover |
| `--surface-nav` | `#ffffff` | `#161c1b` | Mobile app bar |
| `--surface-sidebar` | `#fbfaf7` | `#121817` | Fixed desktop side nav |
| `--surface-border` | `rgba(40, 35, 25, 0.09)` | `rgba(230, 240, 235, 0.08)` | Subtle border |
| `--clay-rim` | `#e7e3db` | `#29312f` | Mandatory `1px` card rim |
| `--clay-ledge` | `#e6dac8` | `#0a1312` | Unused visually (`--ledge: 0px`) |
| `--hairline` / `--hairline-strong` | `rgba(40,35,25,0.11)` / `rgba(40,35,25,0.20)` | `rgba(230,240,235,0.10)` / `rgba(230,240,235,0.18)` | Table/layout rules |
| `--field-border` | `#878074` | `#76817d` | `1px` input border (≥ 3.40:1) |
| `--text-primary` / `-secondary` / `-tertiary` | `#13211f` / `#464f4d` / `#5a6461` | `#eef0ec` / `#cdd3d0` / `#a3ada9` | ≥ 5.33:1 |
| `--neutral-fg` / `--neutral-bg` / `--neutral-border` | `#33403f` / `#eeece6` / `#dcd8cf` | `#d3d9d6` / `#232b29` / `#333d3b` | Neutral badge |
| `--hero-bg-base` / `--hero-fg` / `--hero-fg-muted` | `#ecfbf4` / `#062a21` / `#005a41` | `#13342a` / `#f0fbf5` / `#a9e9cf` | Rarely used (status callout only) |
| `--row-hover` / `--row-selected` | `#f7f5f0` / `#e9f7f0` | `#1b2221` / `#15302a` | DataTable rows |
| `--chart-grid` | `rgba(40, 35, 25, 0.10)` | `rgba(230, 240, 235, 0.10)` | Chart axes |
| `--track` | `#ece4d7` | `#2b3d3a` | KPI micro-bar track |
| `--skeleton-base` / `--skeleton-shine` | `#f3e7d6` / `rgba(255,255,255,0.65)` | `#22322f` / `rgba(255,255,255,0.06)` | Skeleton shimmer |
| `--scrim` | `rgba(19, 33, 31, 0.45)` | `rgba(0, 0, 0, 0.60)` | Drawer / CommandPalette scrim |
| `--shadow-card` / `--shadow-tap` | `0 1px 2px rgb(40 30 15 / 0.05)` / `var(--shadow-card)` | `0 1px 2px rgb(0 0 0 / 0.40)` / `var(--shadow-card)` | Strictly flat |
| `--shadow-popover` | `0 16px 40px -12px rgb(60 40 10 / 0.24), 0 2px 6px rgb(60 40 10 / 0.08)` | `0 16px 40px -12px rgb(0 0 0 / 0.70), 0 0 0 1px rgb(255 255 255 / 0.06)` | CommandPalette, menus |

---

## 5. Typography Tokens & Scale

### Font Family Variables
| App | `--font-body` (`--font-sans`) | `--font-display` (`--font-heading`) |
|---|---|---|
| `student` | `var(--font-noto-thai-looped), "Noto Sans Thai", "Sukhumvit Set", Thonburi, "Leelawadee UI", Tahoma, var(--font-system)` | `var(--font-kodchasan), var(--font-body)` |
| `storytime` | `var(--font-noto-thai-looped), "Noto Sans Thai", "Sukhumvit Set", Thonburi, "Leelawadee UI", Tahoma, var(--font-system)` | `var(--font-kodchasan), var(--font-body)` |
| `tutor` | `var(--font-noto-thai), "Sukhumvit Set", Thonburi, "Leelawadee UI", Tahoma, var(--font-system)` | `var(--font-kodchasan), var(--font-body)` |
| `admin` | `var(--font-noto-thai), "Sukhumvit Set", Thonburi, "Leelawadee UI", Tahoma, var(--font-system)` | `var(--font-body)` |

### Tailwind v4 Thai-Safe Line Heights (`@theme`)
| Token | `student` / `storytime` / `tutor` | `admin` | Reason |
|---|---|---|---|
| `--text-xs--line-height` | `1.5` | `1.5` | One-line `12px` captions/chips (wrapping 12px adds `leading-[1.6]`) |
| `--text-sm--line-height` | `1.55` | **`1.6`** | Admin desktop body is `14px` (`text-sm`) — hits ≥ 1.6 floor |
| `--text-base--line-height` | `1.6` | `1.6` | Thai body floor |
| `--text-lg--line-height` | `1.5` | `1.5` | Subtitles / card headings |
| `--text-xl--line-height` | `1.45` | `1.45` | Section titles |
| `--text-2xl--line-height` | `1.35` | `1.35` | Headings |
| `--text-3xl--line-height` | `1.3` | `1.3` | Large display (Kodchasan tone-mark clearance) |
| `--text-4xl--line-height` | `1.3` | `1.3` | Prevents clipping on stacked marks (e.g. "ปุณณ์") |

### Role Scale Highlights (Hard Floor: `12px` Everywhere; Kodchasan ≥ `14px` Static Only)
- **Student:** Display XL `32/1.3` (`40/1.25` ≥640) · Home display `28/1.3` · Section `20/1.35` · Card hero `22/1.35` · Title `18/1.4` · Title-s `16/1.45` · **List row / leaderboard `t-row` (reading face!) `16/1.5`** · Button `17/1.3` (lg `18`, sm `15`) · Label `14/1.4` · Body-l `17/1.7` · Body `16/1.65` · Body-s `14/1.6` · Caption / Tab label `12/1.5`–`1.4` (reading face).
- **Storytime:** Hero plaque `clamp(24px, fitted, 72px)` cover / `clamp(20px, fitted, 44px)` band (Kodchasan 700, `line-height: 1.3`) · Section pill `20–22/1.35` · Tile label `22–26/1.35` · Body/parent panel `18/1.75` (Looped) · Read-along sentence `25/1.7` (Looped) · Decodable sound glyph `64/1.2` (Kodchasan 700) · Decodable word button `34/1.25` (`min-height: 48px`, `word-spacing: 0.25em`) · Lyric primary `21/1.45` (Looped 600) · Gesture chip `16/1.6` · Level/week pill `14/1.4` (Kodchasan 600) · Minimum floor `12px`.
- **Tutor:** Page title `19` appbar / `28/1.3` desktop (Kodchasan 600) · Greeting `21/1.4` phone / `28/1.3` desktop · Wallet hero amount `36/1.2` (Kodchasan 600 static) · Next-class time `32/1.2` (Kodchasan 600 static) · Section `18/1.45` (Noto 600) · Body `16/1.6` phone / `15/1.6` desktop · Stat strip `22` (Noto 600 tabular) · Presenter: Question `44/1.3` (min `36`), Options `30/1.4` (min `26`), Letters `40` (Kodchasan 600), stage floor `24px` at 1080p.
- **Admin:** h1 `24/1.35` desktop (`20/1.4` phone) · Section `16/1.5` · Body `14/1.6` desktop (`16/1.6` phone) · Body small `13/1.55` · Table head `13/1.4` · Table cell `14/1.5` tabular · Badge `12.5/1.3` (chip radius `6px`) · KPI `24/1.3` tabular · Caption `12/1.5`.

---

## 6. Shape, Spacing, Layout, Z-Index & Motion Tokens

| Token | `student` | `storytime` | `tutor` | `admin` |
|---|---|---|---|---|
| `--radius` | `1rem` (`16px`) | `1rem` (`16px`) | `0.75rem` (`12px`) | `0.5rem` (`8px`) |
| `--radius-card` | `24px` | `24px` | `16px` | `12px` |
| `--radius-ctl` / `-ctl-sm` | `18px` / `14px` | `18px` / `14px` | `12px` / `10px` | `8px` / `6px` |
| `--radius-field` | `16px` | `16px` | `12px` | `8px` |
| `--radius-tile` | `16px` | `20px` | `12px` | `8px` |
| `--radius-chip` | `999px` | `999px` | `999px` | `6px` |
| `--radius-sheet` / `-dialog` | `32px` / `28px` | `32px` / `28px` | `20px` / `16px` | `16px` / `12px` |
| `--radius-answer` / `-hero` | `24px` / `32px` | — / `28px` | `16px` / `20px` | — / `12px` |
| `--ledge` / `--ledge-sm` | `4px` / `3px` | `4px` / `3px` | `2px` / `2px` | `0px` / `0px` |
| `--ring-card` | `1.5px` | `2px` | `1px` | `1px` |
| `--gutter` / `--card-pad` / `-sm` | `16px` / `20px` / `16px` | `16px` / `20px` / `16px` | `16px` / `20px` / `16px` | `16px` / `16px` / `12px` |
| `--stack-gap` / `--section-gap` | `12px` / `24px` | `14px` / `20px` | `12px` / `24px` | `12px` / `20px` |
| `--touch-min` / `--ctl-h` | `44px` / `52px` | **`48px`** / `52px` | `44px` / `44px` (`48px` phone) | `44px` coarse / `36px` fine |
| `--row-h` / `-compact` / `-touch` | `64px` / — / `64px` | `72px` / — / `92px` tile | `64px` / `48px` / `64px` | `52px` / `40px` / `56px` |
| `--appbar-h` / `--tabbar-h` | `56px` / `76px` | `56px` / — | `60px` / `68px` | `56px` (`topbar-h: 56px`) / `68px` |
| `--sidebar-w-full` / `-rail` | — | — | `256px` / `5.5rem` | `248px` / `72px` |
| `--content-max` | `768px` (`--max-mobile`) | `768px` (`58rem` tutor land.) | `1280px` | `1440px` |
| `--duration-press` / `-fast` | `120ms` / `160ms` | `120ms` / `160ms` | `120ms` / `160ms` | `120ms` / `160ms` |
| `--duration-normal` / `-slow` / `-sheet` | `240ms` / `380ms` / `320ms` | `240ms` / `360ms` / `320ms` | `220ms` / `320ms` / `320ms` | `200ms` / `300ms` / `320ms` |

**Shared Easing Tokens:**
- `--ease-out`: `cubic-bezier(0.2, 0.8, 0.2, 1)`
- `--ease-in`: `cubic-bezier(0.4, 0, 1, 1)`
- `--ease-smooth`: `cubic-bezier(0.4, 0, 0.2, 1)`
- `--ease-spring`: `cubic-bezier(0.34, 1.56, 0.64, 1)` (rewards, `pop-in`, `score-bump` only)
- `--ease-sheet`: `cubic-bezier(0.32, 0.72, 0, 1)`

**Shared Z-Index Scale:**
`--z-sticky: 20` · `--z-sidebar: 30` · `--z-appbar: 40` · `--z-tabbar: 50` · `--z-sheet: 60` · `--z-overlay: 60` · `--z-popover: 70` · `--z-consent: 80` · `--z-toast: 90` · (`tutor` presenter only: `--z-presenter: 100`, `--z-presenter-dock: 110`, `--z-presenter-toast: 120`, `--z-presenter-guide: 130`, `--z-presenter-modal: 140`).

**Safe Areas:** `--safe-top`, `--safe-bottom`, `--safe-left`, `--safe-right` from `env(safe-area-inset-*, 0px)`.

**iOS Input Zoom Floor (Unlayered):**
```css
@media (pointer: coarse) {
  :where(input:not([type="checkbox"], [type="radio"], [type="range"]), select, textarea) {
    font-size: max(16px, 1rem);
  }
}
```
(`student-liff` and `storytime` apply `max(16px, 1rem)` unconditionally.)

---

## 7. Contrast Verification Matrix (`verify-contrast.mjs`)

`packages/design-tokens/scripts/verify-contrast.mjs` MUST assert **0 failures** across all **4 apps × 2 themes** (`student`, `storytime`, `tutor`, `admin` × `light`, `dark`), plus alpha-composited surfaces (`hero-chip` over `hero-bg-base`, `ink-chip` over `ink-bg`, `answer-rim` over `answer-*` in dark), and CIEDE2000 CVD safety.

### Required Pair Checks per App & Theme
1. **Text pairs (`≥ 4.5:1`):**
   - `text-primary`, `text-secondary`, `text-tertiary` on `surface-bg`, `surface-card`, `surface-muted`, `surface-elevated` (plus `surface-sidebar`, `row-hover`, `row-selected` on `tutor`/`admin`).
   - `brand-fg` on `surface-bg`, `surface-card`, `surface-muted`, `brand-soft`.
   - `brand-soft-fg` on `brand-soft`; `text-primary` on `brand-soft`.
   - `on-brand` on `brand-solid` & `brand-solid-pressed` (**critical dark gate:** `#062a21` on `#3ccf98` = `7.77:1`).
   - `on-accent` on `accent-solid` (`8.88:1`); `accent-fg` on `surface-card` & `surface-bg`; `accent-soft-fg` on `accent-soft`.
   - `hero-fg`, `hero-fg-muted` on `hero-bg-base`, `hero-blob-a`, `hero-blob-b`; `hero-fg` on composited `hero-chip`.
   - All 4 semantic tones: `{success,warning,danger,info}-fg` on `*-bg` and `surface-card`; `on-{success,warning,danger}` on `*-solid`.
   - All 9 tile pairs: `icon-*` on `tile-*` (all `≥ 4.61:1`).
   - `logo-fg` on `logo-bg` (`5.88:1`); `on-medal` on `medal-{gold,silver,bronze}` (`≥ 9.23:1`); `highlight-text` on `highlight-bg` (`≥ 7.07:1`).
   - `student` / `storytime` **Adventure Path**: `node-locked-fg` on `node-locked-bg` (`7.69` / `7.21`), `node-done-fg` on `node-done-bg` (`7.09` / `8.78`), `node-current-fg` on `node-current-bg` (`5.88` / `7.77`), `node-live-fg` on `node-live-bg` (`5.54`), `node-reward-fg` on `node-reward-bg` (`8.88`).
   - `storytime` **Harmonized Chrome**: `st-plaque-fg` on `st-plaque-bg` (`15.43` / `13.06`), `st-level-pill-fg` on `st-level-pill-bg` (`5.88` / `7.77`), `st-section-pill-fg` on `st-section-pill-bg` (`14.57` / `11.83`), `st-lyric-active-fg` on `st-lyric-active-bg` (`13.23` / `11.37`), `st-gesture-fg` on `st-gesture-bg` (`7.75` / `10.44`), `st-done-fg` on `st-done-bg` (`8.88`).
   - `tutor` **Ink Wallet Hero**: `ink-fg`, `ink-fg-muted`, `ink-accent-fg` on `ink-bg`; `ink-fg` on composited `ink-chip`.
   - `student` / `tutor` **Answer Tiles**: `on-answer-{a,b,c,d}` on `answer-{a,b,c,d}` (`5.54`, `5.11`, `8.88`, `9.69`).
2. **Non-text UI / Boundary pairs (`≥ 3.0:1`):**
   - `field-border` on `surface-bg`, `surface-card`, `surface-muted` (≥ `3.40:1`).
   - `focus-ring` on `surface-bg`, `surface-card`, `surface-muted`, `brand-soft` (≥ `4.67:1`); `focus-ring-ink` on `ink-bg` (≥ `6.71:1`).
   - `brand-vivid` on `track` (≥ `3.38:1`) and `surface-card` (≥ `4.26:1`).
   - `brand-solid`, `danger-solid`, `chart-1..5` on `surface-card` (and `brand-solid` on `surface-bg`).
   - `accent-edge` on `surface-card` / `surface-bg` (≥ `3.53:1` — bounds sunshine pills/buttons).
   - `path-stroke` & `path-done` on `surface-bg` (≥ `3.77:1` light / `≥ 4.60:1` dark).
   - Light mode answer tiles A/B/D and `answer-c-edge` on `surface-bg` (≥ `3.03:1`); Dark mode composited `answer-rim` over A/B/D and `answer-c-edge` on `surface-bg` (≥ `3.59:1`).
   - `tutor` `accent-solid` on composited `ink-track` (`5.62:1` light / `5.26:1` dark).
3. **Color-Vision Safety (CIEDE2000, Machado 2009 severity 1.0):**
   - Normal vision smallest pair (B vs D) ≥ `24.0` (`24.9` measured).
   - Deuteranope smallest pair (B vs D) ≥ `12.0` (`13.2` measured).
   - Protanope smallest pair (B vs D) ≥ `15.0` (`16.3` measured).
   - Tritanope smallest pair (B vs D) ≥ `20.0` (`22.4` measured).
   - `answer-a` vs `danger-solid` ≥ `15.0` normal (`17.8`) / ≥ `11.0` deutan (`12.7`).
   - `answer-d` vs `success-solid` ≥ `40.0` (`52.0`).
4. **Explicit Allowlisted Brand Exception:**
   - `on-line` (`#ffffff`) on `line-green` (`#06c755` = `2.26:1`), `line-green-hover` (`#05b34d` = `2.78:1`), `line-green-pressed` (`#048b3c` = `4.41:1`). Print as `EXCEPTION (LINE brand rule)` and exit `0`; any *other* pair below threshold MUST exit non-zero.

### Verified Reference Ratios Computed for New Storytime & Adventure Path Tokens (Wave 0)
| Pair | Light | Dark | Threshold | Status |
|---|---|---|---|---|
| `text-primary` on `surface-bg` (`student`/`storytime`) | `15.98` | `15.21` | `4.5:1` | PASS |
| `st-plaque-fg` on `st-plaque-bg` (Jade-ringed paper plaque) | `15.43` | `13.06` | `4.5:1` | PASS |
| `st-level-pill-fg` on `st-level-pill-bg` | `5.88` | `7.77` | `4.5:1` | PASS |
| `st-section-pill-fg` on `st-section-pill-bg` | `14.57` | `11.83` | `4.5:1` | PASS |
| `st-lyric-active-fg` on `st-lyric-active-bg` | `13.23` | `11.37` | `4.5:1` | PASS |
| `st-gesture-fg` on `st-gesture-bg` | `7.75` | `10.44` | `4.5:1` | PASS |
| `st-done-fg` on `st-done-bg` (Sunshine reward) | `8.88` | `8.88` | `4.5:1` | PASS |
| `accent-edge` on `surface-bg` (`student`/`storytime`) | `3.53` | `—` (`10.26` fill) | `3.0:1` | PASS |
| `node-current-fg` on `node-current-bg` | `5.88` | `7.77` | `4.5:1` | PASS |
| `node-done-fg` on `node-done-bg` | `7.09` | `8.78` | `4.5:1` | PASS |
| `node-locked-fg` on `node-locked-bg` | `7.69` | `7.21` | `4.5:1` | PASS |
| `node-live-fg` on `node-live-bg` | `5.54` | `5.54` | `4.5:1` | PASS |
| `node-reward-fg` on `node-reward-bg` | `8.88` | `8.88` | `4.5:1` | PASS |
| `path-stroke` on `surface-bg` | `3.77` | `4.60` | `3.0:1` | PASS |
| `path-done` on `surface-bg` | `4.10` | `7.82` | `3.0:1` | PASS |

---

## 8. Implementation Wiring Summary (for Wave 1 `cto` / Engineers)

1. `apps/*/src/app/globals.css`: import `@tutor-advantage/design-tokens/dist/<app>.css`, plus `@source "../../../packages/ui/src";` (critical for `apps/storytime/app/globals.css`, which uses `@import "tailwindcss" source(none);`).
2. `student-liff`: wrap ONLY the 6 mini-game entry boundaries in `legacy-games-compat.css` (do NOT leak frozen ramps into the app root).
3. `apps/storytime/app/[locale]/layout.tsx`: replace `sarabun`/`fredoka`/`mitr` `localFont` imports with `kodchasan` (600, 700) + `notoLooped` (400–600) pointing to vendored files (subsetted to hit ≤ 110 KB preload target). Add `suppressHydrationWarning` and `.dark` theme support.
4. Keep `DESIGN.md` invariants enforced in `/dev/ui-kit` galleries (both Light and Dark side-by-side with real fixtures + stress strings: longest class name, stacked Thai marks like "ปุณณ์ชนิดา", 60-char email).
