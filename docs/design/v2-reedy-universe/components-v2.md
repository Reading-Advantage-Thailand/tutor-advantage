# Components v2 — `@tutor-advantage/ui` Shared Library Spec

> **Status:** Authoritative Wave 0 Component & Hook Contract
> **Package:** `packages/ui` (`@tutor-advantage/ui`), React 19 + TypeScript + Tailwind v4 + Lucide React
> **Source Tokens:** [`tokens-v2.md`](tokens-v2.md) · **Design Principles:** [`DESIGN.md`](../../../DESIGN.md)
> **Volume Context:** `<ThemeVolumeProvider volume="student" | "storytime" | "tutor" | "admin">` propagates the app's volume dial via CSS token scope (and optional `data-volume` attribute) so every primitive auto-scales radius, ledge, font, and touch floor cleanly.

---

## 0. Universal Component Contract

Every component in `@tutor-advantage/ui` MUST satisfy:
- **Semantic tokens only** (zero raw hex, zero Tailwind color ramps like `bg-emerald-600`, zero `text-white` on brand fills — always `text-on-brand`).
- **Touch target floor:** `student` ≥ `44×44px` (`48px` primary CTAs), `storytime` ≥ **`48×48px`**, `tutor` ≥ `44px` phone / `40–44px` desktop, `admin` `36px` fine-pointer / **`44×44px`** under `pointer: coarse`. Adjacent gaps ≥ `8px`.
- **Focus:** `:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px }` (use `--focus-ring-ink` inside tutor dark ink hero; `outline-offset: -3px` inside `overflow: hidden` clips).
- **Hover:** `@media (hover: hover)` only; hover never carries sole meaning.
- **Reduced motion:** All transitions and animations obey `useReducedMotion()` / `@media (prefers-reduced-motion: reduce)`; motion uses `transform` and `opacity` ONLY; zero `backdrop-filter`.
- **Thai typography:** `font-synthesis: none`; reading face `tabular-nums` for dynamic/aligned numbers; Kodchasan ≥ `14px` static display only; nothing `< 12px`; zero uppercase/italics/letter-spacing on Thai.
- **Icons:** Lucide outline only (`aria-hidden="true"` when decorative); icon-only buttons require a Thai `aria-label`.

---

## 1. Core Primitives

### 1.1 `Button` (Clay & Flat + LINE Exception)
- **Props:** `variant`: `"primary" | "tonal" | "outline" | "ghost" | "reward" | "warning" | "danger" | "onInk" | "line"` · `surface`: `"auto" | "clay" | "flat"` (default `clay` on student/storytime, `clay` only on `primary` in tutor, `flat` on admin) · `size`: `"sm" | "md" | "lg" | "icon"` · `loading?: boolean` · `leftIcon?` · `rightIcon?` · `fullWidth?: boolean` · `asChild?: boolean` (Radix Slot).
- **Volume matrix:**
  - `student` / `storytime`: `primary` (`--brand-solid`/`--on-brand`, ledge `4px` `--brand-solid-edge`, `inset 0 2px 0 rgb(255 255 255 / .16)`), `tonal` (`--brand-soft`/`--brand-soft-fg`, `3px` `--brand-soft-border`), `outline` (`--surface-card`/`--text-primary`, `2px --field-border`, `3px --clay-ledge`), `reward` (`--accent-solid`/`--on-accent`, `4px --accent-edge` — **counts as view's 1 sunshine group, never for payments!**), `warning` (pending payment CTA only), `danger` (inside confirm sheets only). Sizes: `sm` `44px` (`48px` storytime), `md` `52px`, `lg` `56px`, `icon` `44px` (`48px` storytime). Font: Kodchasan 600 (`15–18px`).
  - `tutor`: `primary` `2px` `--brand-solid-edge` ledge; `secondary`/`outline`/`tonal`/`ghost`/`destructive`/`onInk` (`rgb(255 255 255 / .12)` + `1px rgb(255 255 255 / .28)` inside wallet hero) flat. `44–48px` phone, `40–44px` desktop. Font: Noto 600 (`15–16px`).
  - `admin`: ALL variants strictly flat (`0px` ledge), `--ctl-h: 36px` desktop (`44px` coarse), `8px` radius, Noto 600 `14px`.
- **`line` variant (Accepted Brand Exception):** Fill `#06C755`, `#ffffff` label, `LineIcon` mono inside `44px` left cell separated by `1px rgb(0 0 0 / .08)`, `56px` height, `20px` radius, **no ledge**, hover `#05b34d`, pressed `#048b3c`, `16px` minimum clear space. Never accepts custom color overrides.
- **States:** Pressed (clay): `translateY(calc(var(--ledge) - 1px))` + ledge shrinks to `1px` (`120ms --ease-out`). Pressed (flat): background → `*-pressed` / `--press-tint`. Disabled: `opacity: .45`, ledge removed, `cursor: not-allowed`. Loading: label stays, `Spinner` replaces leading icon, `aria-busy="true"`, retains focus.
- **Migrates from:** `components/ui/button.tsx` across S/T/A + Storytime `<button>` rules in `look.css`.

### 1.2 `SurfaceCard`
- **Props:** `tone`: `"default" | "muted" | "brand" | "hero" | "ink" | "success" | "warning" | "danger" | "info"` · `interactive?: boolean` · `stitched?: boolean` (Storytime storybook inner dashed ring) · `padding`: `"none" | "sm" | "md" | "lg"` · `as?: "div" | "section" | "article" | "a" | "button"`.
- **Styling:** Mandatory rim (`1.5px` S, `2px` ST, `1px` T/A). Default container uses `--shadow-card` (NO ledge!). When `interactive={true}` on S/ST/T, applies `--shadow-tap` + press `translateY(2px)`; A stays flat with `--row-hover`. `muted` well has no rim. `ink` (Tutor wallet hero only) uses `--ink-bg`, `--ink-rim`, `--shadow-raised`. Never nest cards inside cards.
- **Accessibility:** Whole-card links get ONE accessible name; never nest buttons/links inside an interactive `SurfaceCard`.
- **Migrates from:** `components/mobile/Surface.tsx`, `components/app/Surface.tsx`, `components/ui/card.tsx`, Storytime panels.

### 1.3 `StatusBadge`
- **Props:** `tone`: `"brand" | "success" | "warning" | "danger" | "info" | "neutral"` · `label: string` (Thai word required!) · `icon?: LucideIcon` (defaults to status icon or `6px` `currentColor` dot) · `size?: "sm" | "md"`.
- **Rule:** **Status is NEVER color alone.** Every badge renders `color + (dot | Lucide icon) + Thai word`. Class status unified: open = `success` ("เปิดรับสมัคร" / "รับสมัครอยู่"), full = `warning` ("เต็มแล้ว"), resolved ticket = `success`. "Not applicable" values ("ไม่ต้องยืนยัน") render as plain `--text-tertiary` text, NOT a badge.
- **Volume:** Pill radius on S/ST/T (`24–28px`, reading/Noto 500–600 `12–13px`); `6px` `--radius-chip` on A (`24px`, `12.5px`).
- **Migrates from:** `StatusChip`, `AdminStatusChip`, `components/ui/badge.tsx`.

### 1.4 `Chip`
- **Props:** `variant`: `"static" | "filter" | "level" | "paper" | "sun"` · `tone?` · `size?: "sm" | "md"` · `selected?: boolean` (`aria-pressed`) · `icon?` · `onPress?`.
- **Special variants:**
  - `sun`: Sunshine reward pill (`--accent-solid`/`--on-accent` + `1.5px inset --accent-edge`) — streaks & points only; counts as view's 1 reward group.
  - `paper`: Hero overlay chip (`--hero-chip`/`--hero-fg`, `1.5px --hero-ring`).
  - `level`: Fixed CEFR mapping (`A0` teal, `A1` plum, `A2` sky, `B1` orange, `B2` berry).
  - `filter`: Interactive, `36px` visual / `44px` (`48px` ST) hit area, `1.5px --field-border` rest, `--brand-soft` + check icon when selected.
- **Font:** `md` (`32px`) Kodchasan 600 `14px` on S/ST (Noto 500 `13px` on T/A); `sm` (`24px`) **reading face `12px`** (Kodchasan never `< 14px`).
- **Migrates from:** `components/mobile/Chip.tsx`, `FilterChip`, `LevelChip`.

### 1.5 `StatStrip`
- **Props:** `items: Array<{ label: string; value: string | number; hint?: string; icon?: LucideIcon; tone?: Tone; risk?: boolean; href?: string; microBar?: { segments: Array<{ pct: number; colorVar: string }>; ariaLabel: string } }>` · `columns?: 2 | 3 | 4`.
- **Design:** Replaces cluttered 2×2 card grids with **one** bordered `SurfaceCard` subdivided by `1px --hairline` dividers (no ledges — stats are read-only unless `href` supplies a link cell with "→" text action in `--brand-fg`).
- **Admin enhancements:** Optional `4px` micro-bar (`--track` bg) with descriptive `aria-label`; `risk` cells show numeral in `--danger-fg` + leading warning icon + danger micro-bar (no side-stripe on rounded box!).
- **Numbers:** S/T static hero stats on landing use Kodchasan 700 `28px`; dynamic/aligned KPI strips use reading face `22–24px` `tabular-nums`.
- **Migrates from:** `StatTile`, `StatCard`, joined KPI strips.

### 1.6 `Notice`
- **Props:** `tone`: `"info" | "success" | "warning" | "danger"` · `title: string` · `description?: string` · `icon?: LucideIcon` · `action?` · `href?` · `dismissible?`.
- **Design:** Full `1px *-border` + `*-bg` tint + `20px` leading icon + `title` (600 `15px`) + `description` (`14px`) in `*-fg`. Card radius. Optional trailing chevron when clickable. **No one-sided left border bar.**
- **Accessibility:** `role="status"` (`info`/`success`) or `role="alert"` (`warning`/`danger`).
- **Migrates from:** `Notice` (S/T/A), `ui/alert.tsx`.

### 1.7 `EmptyState` & 1.8 `ErrorState`
- **`EmptyState` Props:** `title`, `description`, `action?`, `mood?: "calm" | "sleepy"` (S/ST/T only), `icon?: LucideIcon` (A default; T option).
  - Plain `SurfaceCard` (NO dashed borders). S/ST: `ReedyMascot` `88px` (`calm`/`sleepy`); T: `ReedyMascot` `72px` (`calm`); A: `40px` tone `IconTile`. One factual help line + one primary or tonal CTA.
- **`ErrorState` Props:** `title`, `cause`, `recoveryLabel`, `onRetry`, `errorCode?` (A/T only).
  - S/ST: `ReedyMascot` `88px` (`oops` mood — allowed here, never for child wrong answers!). T: `56px` danger/warning `IconTile` (never Reedy for ops errors). A: `40px` `IconTile`. Copy MUST state cause + recovery action (`"เช็กอินเทอร์เน็ตแล้วลองอีกครั้งนะ"` + `"ลองอีกครั้ง"`).
- **Migrates from:** `Feedback.tsx` (S/T/A), `ErrorState.tsx`.

### 1.9 `Skeleton`
- **Props:** `shape`: `"line" | "circle" | "card" | "row" | "node" | "table"` · `width?` · `height?` · `count?`.
- **Design:** `--skeleton-base` with compositor-only `transform: translateX()` `--skeleton-shine` sweep (`1.4s`, static under reduced motion). Matches exact final layout height (CLS = `0`). Export paired `LoadingAnnouncement` (`role="status"` sr-only polite Thai text).
- **Migrates from:** `Skeletons.tsx`, `ui/skeleton.tsx`.

### 1.10 `BottomSheet`
- **Props:** `open`, `onOpenChange`, `title`, `description?`, `children`, `footer?`, `snapHeight?`, `showClose?: boolean` (default `true`).
- **Design:** `--surface-elevated`, top radius `32px` (S/ST) / `20px` (T) / `16px` (A), `1.5px` top `--clay-rim`, drag handle `40×5px` `--clay-rim`, Kodchasan/Noto title, `20px` body padding, full-width footer (`primary` then `outline` cancel), `--scrim` backdrop. No `backdrop-filter`.
- **Motion:** Slide `transform: translateY` `320ms --ease-sheet`, exit `220ms --ease-in`; instant snap under reduced motion.
- **Accessibility:** Focus trap, Escape closes, restores focus to trigger, swipe-down **plus** visible `44px` (`48px` ST) close button.
- **Migrates from:** `BottomSheet.tsx` / `BottomSheetImpl.tsx` (S), `Sheet.tsx` (T/A).

### 1.11 `Dialog` & 1.12 `ConfirmDialog`
- **`Dialog` Props:** `open`, `onOpenChange`, `title`, `description?`, `size?: "sm" | "md" | "lg"`, `children`, `footer?`. On `< 768px` phones, T/A dialogs gracefully adapt to `BottomSheet` or centered card (`max-w-[400px]` confirm, `max-w-[520px]` form).
- **`ConfirmDialog` Props:** `open`, `onOpenChange`, `title`, `consequence: string`, `confirmLabel`, `cancelLabel`, `tone?: "primary" | "danger"`, `reasonRequired?: boolean`, `typeToConfirm?: string`, `loading?`, `onConfirm`.
  - One clear sentence of consequence. Focus starts on the **safe/cancel** option. Anything moving money in Tutor/Admin supports mandatory reason or typed confirmation. Destructive action (`danger`) visually separated from cancel.
- **Migrates from:** `ui/dialog.tsx`, `ui/confirm-dialog.tsx`, `ConfirmDialogImpl.tsx`, `ConfirmSheet`.

### 1.13 `CommandPalette` (Admin `Cmd+K` / `Ctrl+K` Quick Jump)
- **Scope:** Primarily `admin-console` (optional keyboard shortcut in `tutor-pwa` desktop). **Not** rendered on `student`/`storytime`.
- **Props:** `open`, `onOpenChange`, `groups: Array<{ heading: string; items: Array<{ id: string; label: string; subtitle?: string; icon?: LucideIcon; keywords?: string[]; shortcut?: string; onSelect: () => void }> }>`, `placeholder?`, `searchValue?`, `onSearchChange?`, `loading?`, `emptyText?`.
- **Design:** Centered elevated surface (`max-w-[560px]`, `12px` radius, `1px --clay-rim`, `--shadow-popover`, `--scrim`), `48px` search input (`>= 16px` touch), grouped flat rows (`44px` height, leading `18px` icon, right keyboard hint `<kbd>` only on fine-pointer desktop), selected item highlighted with `--brand-soft` + `--brand-soft-fg`. Instant fuzzy client filtering over routes/commands + optional async debounced server search hook (`250ms`) when endpoint is available.
- **Accessibility:** `role="dialog"`, combobox + `role="listbox"`, `aria-activedescendant`, ArrowUp/Down, Enter, Escape, `Cmd+K`/`Ctrl+K` listener ignoring active text inputs only when appropriate (actually `Cmd+K` works globally).

### 1.14 `DataTable`
- **Scope:** `admin-console` everywhere; `tutor-pwa` desktop earnings/students.
- **Props:** `columns`, `rows`, `rowKey`, `sort?`, `onSortChange?`, `selectedRowId?`, `onRowClick?`, `density?: "default" | "compact"`, `visibleColumns?`, `pagination?`, `emptyState?`, `loading?`, `stickyFirstColumn?: boolean`.
- **Design:** Inside one `SurfaceCard` (`padding="none"`, `overflow: hidden`). Header `40px` `--surface-muted`, Noto 600 `13px` `--text-secondary`, sticky, `chevrons-up-down` / `arrow-up` / `arrow-down` + `aria-sort`. Rows: `52px` default / `40px` compact / `56px` `pointer: coarse`; `1px --hairline` dividers; hover `--row-hover`; open-in-drawer row `--row-selected` (`data-selected`). Numbers right-aligned `tabular-nums`; dates `"2 พ.ย. 2569"`; money uses `฿` + 2 decimals in finance tables. First column supports avatar `32px` + truncated email (`title` + full text in detail sheet). Wide finance tables scroll horizontally inside the card with `--table-edge-shadow`; below `768px`, collapses cleanly to stacked mobile list rows (identity, 1 `StatusBadge`, chevron) with **zero horizontal page scroll**.
- **Built-in Footer Pagination:** `52px`, top hairline, `"1–10 จาก 41 รายการ"` (`13px` tabular), rows-per-page select (`72px`), `32px` (`44px` coarse) page buttons, current page `--brand-soft`/`--brand-soft-fg` + `aria-current="page"`.
- **Migrates from:** `apps/admin-console/src/components/app/DataTable.tsx`, `Pagination.tsx`, `TableScrollFrame.tsx`.

### 1.15 `FilterBar`
- **Props:** `search?: { value; onChange; placeholder }`, `selects?: Array<SelectConfig>` (max 2 visible inline!), `extraFilters?` (auto-collapses into `"ตัวกรอง"` `BottomSheet`/`Sheet` with active count badge), `columnToggle?` (`ColumnToggle` dropdown hiding non-identity columns), `onReset?`.
- **Volume:** `--ctl-h: 36px` desktop A (`44px` coarse), `44px` T. Mobile collapses extra selects cleanly into `"ตัวกรอง"` sheet so phones never wrap awkwardly.
- **Migrates from:** `FilterBar.tsx`, `PhoneFilters.tsx`.

### 1.16 `CountTabs`
- **Props:** `tabs: Array<{ id: string; label: string; count?: number; href?: string; disabled?: boolean }>`, `activeId`, `onChange`, `variant?: "underline" | "segmented"`.
- **Design:** Horizontal scroll container on narrow phones (without escaping viewport via `overflow-x: clip` on `.app-main`!). Active tab shows bold `600` weight + `--brand-solid` `3px` bottom bar (`underline`) or `--surface-card` lift (`segmented`). Optional count badge in `tabular-nums` (`--text-tertiary`; active `--brand-fg`). `role="tablist"` with roving arrow-key navigation. Never wrap `"บัตรประชาชนไทย"` awkwardly at `320px` (`10px` side padding below `360px`).
- **Migrates from:** `Segmented.tsx` (`SegmentedControl`, `TabNav`), Admin count-tab toolbars.

### 1.17 `PageHeader`
- **Props:** `title`, `subtitle?`, `breadcrumbs?` (A desktop top bar), `backHref?`, `actions?`, `dateCaption?` (T only — data, not decorative kicker!), `meta?`.
- **Rules:** Heading carries its own weight (**no decorative uppercase eyebrow/kicker**). Student tab-root uses Kodchasan 700 `28px` on paper; Tutor desktop Kodchasan 600 `28px`; Admin desktop Noto 600 `24px` (`20px` phone). Dynamic Thai titles apply `text-wrap: balance`.

### 1.18 `AppBar`
- **Props:** `variant?: "solid" | "hero" | "transparent"`, `title?`, `leading?` (back/close/menu/logo), `trailing?` (actions/bell/theme), `scrolled?`.
- **Design:** Sticky top, `56px` (S/ST/A) / `60px` (T) + `--safe-top`. Solid opaque `--surface-nav` (NO `backdrop-filter`!). Bottom `1px` `--hairline` (`1.5px --clay-rim` when scrolled). Storytime in-app return bar renders `48px` back button returning cleanly to `/practice` or `/dashboard` + level/week locator + Storytime mark.

### 1.19 `TabBar`
- **Props:** `items: Array<{ id: string; label: string; href: string; icon: LucideIcon; badgeCount?: number; active: boolean }>`.
- **Design:** Flat fixed bottom bar (NO ledge, NO `backdrop-filter`), `--surface-nav`, `1.5px` top `--clay-rim` (S) / `1px --hairline` (T/A), top radius `24px` (S), `--shadow-float` (S), height `76px` + `--safe-bottom` (S) / `68px` (T/A). **Renders an in-flow spacer `[data-tabbar-spacer]`** so short pages don't scroll unnecessarily. Active item: `60×32px` (S) / `56×30px` (T) `--brand-soft` pill + `--brand-fg` icon (stroke `2.4`) + reading face `600` `12px` label + `aria-current="page"`. Hidden while virtual keyboard / text field is focused.
- **v2 Nav Slot Limits:**
  - **Student (4 tabs):** `เรียน` (`/dashboard`), `ฝึกฝน` (`/practice`), `คลาส & แชท` (`/classes`), `ฉัน` (`/profile`).
  - **Tutor (4 tabs phone + Profile/Settings drawer):** `วันนี้` (`/dashboard`), `คลาสเรียน`, `รายได้`, `ข้อความ`.
  - **Admin:** Side nav (`248px` full / `72px` rail) desktop; drawer `< 1024px`.

---

## 2. EdTech & Gamification Kit

### 2.1 `AdventurePathMap`
- **Purpose:** Winding vertical Duolingo-inspired learning journey on Student `เรียน` (`/dashboard`) unifying **regular class lessons (`Article` cycles)** AND **Storytime 8-week activities (`StorytimeCompletion`)** on one low-stress trail.
- **Props:** `units: Array<{ id: string; title: string; subtitle?: string; biomeTint?: "meadow" | "grove" | "trail" | "oak" | "jade"; nodes: PathNodeData[] }>`, `activeNodeId?`, `onNodeSelect: (node: PathNodeData) => void`, `mascotSlot?: ReactNode` (max 1 `ReedyMascot` anchored beside the active node — NEVER overlapping a tap target!).
- **Geometry:** Pure crisp SVG cubic-bezier centerline (`aria-hidden="true"`), width `4px`, `stroke-linecap="round"`. Upcoming path uses `--path-stroke` dashed (`8 10`); completed segments use `--path-done` solid. Alternating sine-wave horizontal offsets (capped within `±56px` at `320px` and `±76px` at `390px+` so nodes and labels never clip!).
- **Performance:** Zero canvas/WebGL/parallax blur; pure CSS layout + lightweight inline SVG path. Scroll stays 60fps in LINE WebView.
- **Accessibility:** Renders semantic `<ol>` list of `<button>` nodes inside; keyboard tab order follows exact lesson order top-to-bottom. Each unit header uses a flat jade/paper section divider (never sunshine).

### 2.2 `PathNode`
- **Props:** `id`, `title`, `unitLabel?`, `kind: "lesson" | "storytime" | "voice" | "review" | "live" | "milestone"`, `state: "locked" | "available" | "current" | "live" | "done"`, `starsEarned?: 0 | 1 | 2 | 3`, `metaLabel?: string`, `onPress`.
- **Visual Spec:**
  - Circular tactile clay button: **`64×64px`** (`72×72px` for `current` / `live` / `milestone`; strictly ≥ `48px` tap floor!).
  - `locked`: `--node-locked-bg`, `--node-locked-fg` (`Lock` icon), `4px --node-locked-edge`, still tappable to explain *how* to unlock gently (never silent dead tap!).
  - `available` / `current`: `--node-current-bg` (`#007352` / `#3ccf98`), `--node-current-fg`, `5px --node-current-edge`, crisp white/paper outer gap + `3px --brand-vivid` halo ring on `current` (static under reduced motion; subtle `opacity` pulse allowed when active).
  - `live`: `--node-live-bg` (`#c81e5a`), `--node-live-fg`, `5px --answer-a-edge`, paired with visible `"สดตอนนี้"` pill + dot (`StatusBadge` logic).
  - `done`: `--node-done-bg`, `--node-done-fg` (`Check` icon), `4px --node-done-edge`. Small `1–3` filled stars beneath node (ONLY counts toward sunshine budget when grouped cleanly inside the active milestone/unit header, or rendered subtly in `--icon-brand` for completed history so view stays ≤ 1 sunshine reward group!).
  - `milestone`: Trophy/chest icon; uses `--node-reward-bg`/`--node-reward-edge` **only if no other sunshine group sits in the viewport**.
- **Labels:** Node title underneath in reading face (`600` `14px`, `max-w-[140px]`, centered, `text-wrap: balance`, pill backing in `--surface-bg` for contrast over SVG line).
- **Pressed:** `translateY(4px)` + ledge shrinks to `1px` (`120ms`). Triggers `useSoundEffects().play('tap')` + `useHaptics().impact('light')`.

### 2.3 `StreakPill`
- **Props:** `weeks: number`, `label?: string` (default `"{n} สัปดาห์ต่อเนื่อง"`), `variant?: "sun" | "neutral"`, `active?: boolean`.
- **Rule:** Shown on Student `เรียน` (`/dashboard`) **only when `weeks > 0`**. Uses the **`sun` reward style** (`--accent-solid`/`--on-accent` + `1.5px inset --accent-edge`, filled Lucide `Flame` `16px`, **reading face `600` `14px` `tabular-nums`** — NEVER Kodchasan!). Counts as the view's **one sunshine reward group**. Zero guilt copy when `weeks === 0` (component hides or shows quiet neutral encouragement on `/practice`).

### 2.4 `StarProgressBar`
- **Props:** `value: number`, `max: number`, `label: string` (e.g., `"สัปดาห์นี้ฝึกไปแล้ว 2 จาก 3 ครั้ง"`), `tone?: "brand" | "reward" | "onBrand" | "ink"`, `size?: "sm" | "md"`, `showMilestones?: boolean`.
- **Design:** Track `--track` (`--ink-track` on Tutor wallet hero), height `8px` (`sm`) / `12px` (`md`, S/ST), pill radius. Default `tone="brand"` uses `--brand-vivid` (`≥ 3.38:1` vs track). `tone="reward"` (Sunshine `#ffc72c`) reserved strictly for the view's single reward/goal bar (e.g., Tutor Wallet Earnings Goal Ring/Bar or Student Practice Weekly Goal — never both with another sunshine pill on the same screen!).
- **Animation:** Compositor-only `transform: scaleX(ratio)` from `origin-left` (`600ms --ease-out`); **never** animates CSS `width`. Instant final state under reduced motion.
- **Accessibility:** `role="progressbar"`, `aria-valuemin={0}`, `aria-valuemax={max}`, `aria-valuenow={value}`, `aria-label={label}`. Always paired with visible Thai progress text.

### 2.5 `CelebrationOverlay`
- **Props:** `open: boolean`, `title: string`, `subtitle?: string` (factual data only!), `rewardChip?: string` (e.g., `"+1 ดาว"` / `"+120 คะแนน"`), `mood?: "cheer" | "happy"`, `primaryAction: { label: string; onClick: () => void }`, `secondaryAction?`, `variant?: "banner" | "fullscreen"`.
- **Design:**
  - `banner` (Live Lesson reveal / Storytime part complete): Success card (`--success-bg`, `1.5px --success-border`, `24px` radius), `circle-check` `28px`, Kodchasan 700 `24px` title with authored break, single `sun` chip (`rewardChip`), `ReedyMascot mood="cheer" size="xl"`. Enters with `pop-in` (`.92 → 1.04 → 1`, `380ms --ease-spring`).
  - `fullscreen` (Lesson wrap-up / Checkout complete / Week complete): `--surface-bg` overlay (`--z-overlay`), `ReedyMascot mood="cheer" size="lg"`, factual headline, reward summary, **6–10 flat rounded confetti shapes** in the 4 answer colors (`transform: translateY` + `opacity`, runs **once** `1.1s`, strictly disabled under `prefers-reduced-motion`). Primary clay CTA + optional `reward` CTA (`"ฝึกพูดกับรีดี้"`).
- **Side Effects:** Fires `useSoundEffects().play('celebration')` + `useHaptics().notify('success')` once on open (honors mute flags!).
- **Accessibility:** `role="status" aria-live="polite"` (`banner`) or `role="dialog" aria-modal="true"` (`fullscreen`); Escape / visible button always dismisses.
- **Migrates from:** `components/celebrate/Confetti.tsx`, `components/lesson/ResultBanner.tsx`, `StatusScreen`.

### 2.6 `ReedyMascot`
- **Props:**
  - Discriminated union: `{ variant?: "mini"; mood?: "happy" | "oops" | "calm" | "sleepy" | "cheer"; size?: "xs" | "sm" | "smd" | "md" | "xl" | "lg" | "hero" | number; narrowSize?; narrowBelow?: 360 | 375; float?: boolean; badge?: ReactNode; badgeClassName?: string }` OR `{ variant: "voice"; state: ReedyState; level: number }`.
  - Common: `decorative?: boolean`, `bubble?: string` (factual data only!), `className?`.
- **Enforced Guardrails:** Single canonical SVG definition shared across `student`, `storytime`, and `tutor` (`Reedy` never recolored; `useId()` sanitized gradient IDs prevent SVG collisions). `float` automatically turns off under `prefers-reduced-motion`. **Runtime dev warning** if mounted inside `data-volume="admin"`.
- **Migrates from:** `apps/student-liff/src/components/mascot/ReedyMini.tsx`, `apps/tutor-pwa/src/components/mascot/ReedyMini.tsx`, `apps/student-liff/src/app/voice-practice/Reedy.tsx`.

### 2.7 `ThaiText`
- **Props:** `role: "display" | "heading" | "body" | "reading" | "caption" | "numeric" | "phraseBreak"`, `lang?: "th" | "en"`, `as?: ElementType`, `balance?: boolean`, `nowrapPhrases?: string[]`, `children`.
- **Behavior:**
  - Guarantees `line-height >= 1.6` on `body`/`reading`, `>= 1.3` on `display`/`heading`, `font-synthesis: none`, `>= 12px` floor, zero `letter-spacing`/`uppercase`/`italic` for `lang="th"`.
  - `numeric` ALWAYS picks `var(--font-body)` + `font-variant-numeric: tabular-nums` (preventing accidental Kodchasan width jitter!).
  - `nowrapPhrases` renders authored `<span className="inline-block whitespace-nowrap">` chunks separated by spaces so Thai headlines break cleanly at semantic phrase boundaries at `320px–390px` (never cutting mid-word!).
  - `balance` applies `text-wrap: balance`.

---

## 3. Shared Hooks (`@tutor-advantage/ui/hooks`)

### 3.1 `useSoundEffects()`
- **Returns:** `{ play: (name: SoundEffectName) => void; muted: boolean; setMuted: (v: boolean) => void; notifMuted: boolean; setNotifMuted: (v: boolean) => void; unlock: () => void }`.
- **SoundEffectName:** `"tap" | "select" | "submit" | "correct" | "incorrect" | "star" | "celebration" | "phaseChange" | "nudged" | "notification"`.
- **Specs:**
  - Pure Web Audio API synthesis (zero audio files), singleton `AudioContext`, soft `sine`/`triangle` envelopes (no square/sawtooth waves!), `REPEAT_GAP_MS = 90`, `STALE_AFTER_MS = 250`, safe `try/catch` SSR/WebView guards.
  - Persists `app-sfx-muted` (default `false` on S/ST, `true` on T/A) and preserves existing `app-notif-muted` key!
  - `play("notification")` checks `notifMuted`; all other cues check `muted`.
  - Consolidates `apps/student-liff/src/lib/sounds.ts` (non-game callers) and `useNotificationSound.ts`. Does **NOT** replace mini-game audio hooks.

### 3.2 `useHaptics()`
- **Returns:** `{ impact: (style?: "light" | "medium") => void; notify: (type?: "success" | "warning") => void; enabled: boolean; setEnabled: (v: boolean) => void; supported: boolean }`.
- **Specs:**
  - Uses `navigator.vibrate(...)` with patterns `light: [8]`, `medium: [14]`, `success: [12, 45, 20]`, `warning: [18, 60, 18]`.
  - Auto-no-ops on unsupported browsers (iOS Safari), `pointer: fine` desktops, when `prefers-reduced-motion: reduce`, or when `localStorage["app-haptics-muted"] === "true"`.

### 3.3 `useReducedMotion()`
- **Returns:** `boolean` (`true` when `(prefers-reduced-motion: reduce)` matches).
- **Specs:** SSR-safe (`false` initial server snapshot matching hydration cleanly, subscribing via `matchMedia.addEventListener("change")` with legacy `addListener` fallback for older LINE/iOS WebViews). Used by `CelebrationOverlay`, `AdventurePathMap`, `StarProgressBar`, `ReedyMascot`, and `useHaptics`.

---

## 4. Migration Map (Existing Repo → `@tutor-advantage/ui`)

| Existing App Components | Target `@tutor-advantage/ui` Export | Notes |
|---|---|---|
| `ui/button.tsx` (S/T/A) + Storytime `look.css` buttons | `Button` | Keep legacy shadcn defaults in thin app re-export for untouched mini-games |
| `mobile/Surface.tsx`, `app/Surface.tsx`, `ui/card.tsx` | `SurfaceCard` | Enforce rim + selective clay ledge |
| `StatusChip`, `AdminStatusChip`, `ui/badge.tsx` | `StatusBadge` | Unify dot+word & class status tones |
| `mobile/Chip.tsx`, `FilterChip`, `LevelChip` | `Chip` | Keep Kodchasan ≥ 14px guard |
| `StatTile`, `StatCard` | `StatStrip` | One joined card with dividers |
| `Notice`, `ui/alert.tsx` | `Notice` | Strip any left-border bars |
| `Feedback.tsx`, `ErrorState.tsx` | `EmptyState`, `ErrorState` | Reedy on S/ST/T-empty only; never A |
| `Skeletons.tsx`, `ui/skeleton.tsx` | `Skeleton` | Compositor-only sweep |
| `BottomSheet*`, `Sheet*` | `BottomSheet` | Unified drag handle + close btn |
| `ui/dialog.tsx`, `ConfirmDialog*`, `ConfirmSheet` | `Dialog`, `ConfirmDialog` | Safe initial focus on cancel |
| *(new)* | `CommandPalette` | Admin `Cmd+K` Quick Jump |
| `admin/DataTable.tsx`, `Pagination.tsx`, `TableScrollFrame.tsx` | `DataTable` | Mobile row collapse + sticky col |
| `admin/FilterBar.tsx`, `PhoneFilters.tsx` | `FilterBar` | Max 2 inline selects + sheet |
| `Segmented.tsx` (S/T/A) | `CountTabs` | Roving keyboard nav + 320px safe |
| `Page.tsx`, `AppBar`, `MobileNav`, `TabBar` | `PageHeader`, `AppBar`, `TabBar` | In-flow `[data-tabbar-spacer]` |
| *(new)* | `AdventurePathMap`, `PathNode`, `StreakPill`, `StarProgressBar` | Safe-V1 gamification kit |
| `Confetti.tsx`, `ResultBanner.tsx`, `StatusScreen` | `CelebrationOverlay` | Single sunshine reward chip |
| `ReedyMini.tsx` (S/T), `voice-practice/Reedy.tsx` | `ReedyMascot` | Single SVG source, dev guard on A |
| `lib/thaiText.tsx` | `ThaiText` | Line-height & phrase breaks |
| `lib/sounds.ts`, `useNotificationSound.ts` | `useSoundEffects`, `useHaptics`, `useReducedMotion` | Games keep own `hooks/useSound.ts` |

---

## 5. Package Verification Checklist (`/dev/ui-kit` Acceptance)

Every `@tutor-advantage/ui` component must pass in **all 4 apps' `/dev/ui-kit` routes** (Light AND Dark side-by-side) before page migration:
- [ ] Real seed fixtures + stress strings (`"ปุณณ์ชนิดา"`, longest class title, 60-char email).
- [ ] Zero raw hex or Tailwind palette classes; zero `text-white` on brand fills.
- [ ] `320px`, `375px`, `390px`, `1440px` checks: zero horizontal scroll, zero clipped Thai marks, zero text `< 12px`, touch floor `44px` (`48px` Storytime).
- [ ] Keyboard tab ring (`3px` blue, `2px` offset) visible on every interactive element.
- [ ] `prefers-reduced-motion: reduce` freezes float/confetti/shimmer/scale transitions.
