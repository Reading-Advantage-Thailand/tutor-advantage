# DESIGN.md — Tutor Advantage 2.0 ("Reedy Universe")

> **Status:** Authoritative Design System 2.0 Specification (Wave 0)
> **Scope:** All 4 apps — `student-liff`, `storytime`, `tutor-pwa`, `admin-console`
> **Branch:** `overhaul/tutor-advantage-2.0`
> **Companion Specs:**
> - [`docs/design/v2-reedy-universe/tokens-v2.md`](docs/design/v2-reedy-universe/tokens-v2.md) — Exact Light/Dark token tables, Storytime harmonization tokens, typography/motion scales, and `verify-contrast.mjs` matrix.
> - [`docs/design/v2-reedy-universe/components-v2.md`](docs/design/v2-reedy-universe/components-v2.md) — Shared `@tutor-advantage/ui` component & hook contracts.
> - Predecessor baseline: [`docs/design/redesign-2026-11/README.md`](docs/design/redesign-2026-11/README.md) (3-app foundation preserved and expanded to 4 apps).

---

## 1. Visual World & Brand Thesis

**Reedy Universe** builds one coherent product family outward from **Reedy**, the orange cat with jade headphones and a jade `#007352` hoodie:

- **Jade (`#007352` light / `#3ccf98` dark fill with `#062a21` ink)** means **"go / learn / select / active."**
- **Warm Paper** (`#fffaf3` student & storytime, `#f8f5ef` tutor, `#f6f5f1` admin) is the daylight reading ground—never peach (`#fff4e6` is retired as a page background), never sterile hospital white.
- **Night-Green Dark Mode** (`#101c1b` student & storytime, `#0f1918` tutor, `#0f1413` admin) gives OLED-friendly, warm-eyed evening reading without neon or glowing edges.
- **Sunshine Yellow (`#ffc72c`, ink `#3d2900`)** is **REWARDS ONLY** — stars, streaks, earned points, trophies, medals, celebration badges, and the tutor earnings-goal fill. **Maximum 1 sunshine reward group per view.** Never use sunshine for decorative blobs, ambient chrome, headers, or non-reward UI.
- **Tangerine (`#ad4a0b` light / `#ffb072` dark text)** echoes Reedy's fur for subtle warmth and icon accents—never competing with sunshine as a reward signal.
- **Mandated Clay Rims + Selective Ledges:** Every card has a visible clay rim so white surfaces separate cleanly from Warm Paper on inexpensive classroom tablets and budget Android displays. **Ledges belong ONLY on tactile interactive elements** (buttons, answer tiles, tappable cards, adventure path nodes, quick-menu tiles). Containers, list rows, inputs, tab bars, and data tables stay flat.

### Physical Scene Anchor (Why Light & Dark Both Exist)
- **Light mode (default for daytime & projectors):** A Thai child aged 7–15 reading on a sunlit living-room sofa or classroom table with a printed workbook; a tutor projecting a lesson onto a whiteboard in a bright room.
- **Dark mode (supported across ALL 4 apps):** Evening storytime reading before bed, late-night lesson prep, and ops monitoring in low ambient light. Both themes ship at full WCAG 2.1 AA parity—neither is a second-class afterthought.

---

## 2. The 4 Volume Dials

One brand family, four calibrated volumes ("quieter with age and task density"):

| Dial | `student` (`student-liff`) | `storytime` (`apps/storytime`) | `tutor` (`tutor-pwa`) | `admin` (`admin-console`) |
|---|---|---|---|---|
| **Primary Mode (Impeccable)** | Operate + Playful Companion | Experience + Read (Storybook) | Operate (Fast Cockpit) | Operate (High-Density Precision) |
| **Audience** | Kids 7–15 & paying parents in LINE WebView | Kids 5–12, parents & teachers (print QR + in-app) | Tutors teaching live / mobile prep | Admin, ops & finance staff |
| **Page Ground (Light / Dark)** | `#fffaf3` / `#101c1b` | `#fffaf3` / `#101c1b` (+ painted biome backdrops) | `#f8f5ef` / `#0f1918` | `#f6f5f1` / `#0f1413` |
| **Card Surface (Light / Dark)** | `#ffffff` / `#1b2b29` | `#ffffff` / `#1b2b29` | `#ffffff` / `#172422` | `#ffffff` / `#161c1b` |
| **Display Font** | **Kodchasan** 600, 700 (≥ 14px static) | **Kodchasan** 600, 700 (≥ 14px static) | **Kodchasan** 600 (titles, greeting, hero numbers, presenter only) | None (`BrandMark` SVG only) |
| **Reading Font** | **Noto Sans Thai Looped** 400–600 | **Noto Sans Thai Looped** 400–600 | **Noto Sans Thai** 400–600 | **Noto Sans Thai** 400–600 |
| **Card Radius / Rim** | `24px` / `1.5px` `--clay-rim` | `24px` / `2px` `--clay-rim` (+ stitched inner accent where storybook framing applies) | `16px` / `1px` `--clay-rim` | `12px` / `1px` `--clay-rim` |
| **Control Radius / Ledge** | `18px` / `4px` (`3px` sm) on tappables | `18px` / `4px` (`3px` sm) on tappables | `12px` / `2px` on primary & tappable cards only | `8px` / `0px` (strictly flat) |
| **Min Tap Target** | `44×44px` (`48px` primary CTAs, `56px` LINE) | **`48×48px`** (strict Storybook child floor) | `44×44px` phone (`48px` primary); `40–44px` desktop | `36px` desktop (`pointer: fine`), **`44×44px`** under `pointer: coarse` |
| **Body Font / Line Height** | `16px` / `1.65` (`17px` / `1.7` passages) | `18px` / `1.75` (`24–34px` read-along / decodable words) | `16px` phone / `15px` desktop / `1.6` | `16px` phone / `14px` desktop / `1.6` |
| **Reedy Presence** | Full: home hero, Adventure Path, empty/error, voice, celebration (max 1/screen) | Gentle: week completion celebration & empty/fallback states (max 1/screen) | Restrained: empty states & projected presenter screens only | **Never** |
| **Hero Surface** | Flat jade-soft `--hero-bg-base` with subtle non-sunshine geometric circles | Painted biome window (`meadow`/`grove`/`trail`/`oak`) framed by jade/paper plaque | One dark `--ink-bg` (`#062a21` light / `#13342a` dark) wallet hero per screen | Clean text header + joined 4-cell KPI strip |
| **Motion Register** | Playful tactile spring (`press`, `pop-in`, `bob` on hero only) | Calm storybook (`transform`/`opacity`, gentle lyric highlight glow) | Crisp & quick (`160–220ms`) | Instant precision (`120–200ms`, color-only press) |

---

## 3. Non-Negotiable System Invariants

1. **Brand Core:** Reedy stays orange-furred with `#007352`-family jade hoodie and headphones (never recolored by UI tokens). Brand primary is **Jade `#007352`** (light) / **`#3ccf98` with `#062a21` `--on-brand` ink** (dark). Never use `text-white` on a brand fill—always `text-on-brand`.
2. **Sunshine Budget:** `#ffc72c` (`--accent-solid`, ink `--on-accent: #3d2900`) is **REWARDS ONLY**. Maximum **1 sunshine reward group per view** (e.g., Student home = `StreakPill`; Live lesson = top score pill + feeding `+120` reveal chip; Storytime = week completion star pill/badge; Tutor = earnings-goal progress fill inside the ink wallet hero). Decoration is never sunshine.
3. **Answer Tiles A–D (Shared Across Student Phone & Tutor Presenter):**
   - **A:** Berry `#c81e5a` (`#ffffff` ink, 5.54:1) + **Triangle**
   - **B:** Ocean `#0f6fc6` (`#ffffff` ink, 5.11:1) + **Diamond**
   - **C:** Sunshine `#ffc72c` (`#3d2900` ink, 8.88:1; 2px `--answer-c-edge` rim for ≥ 3:1 boundary) + **Circle**
   - **D:** Deep Violet `#4b2ca0` (`#ffffff` ink, 9.69:1) + **Square**
   - Shipped from one token source. Minimum deuteranope separation ΔE2000 `13.2` (B vs D). Right/wrong is **never** communicated by tile color alone—always icon + Thai word (`circle-check` + "ถูกต้อง" / `circle-x` + "ยังไม่ถูก", and neutral—never red—for a child's wrong answer).
4. **6 Interactive Mini-Games Untouched:** All `/games/` modules retain their own art, sound controller, and `data-motion="full"`. They **MUST NOT** read `--answer-*` or presenter `OPTION_STYLES`. Legacy color variables needed by games live exclusively in `dist/legacy-games-compat.css`, isolated from app CSS.
5. **LINE Login Button Exception:** Official LINE `#06C755`, white `#ffffff` label (2.26:1 contrast accepted as a delegated brand exception), official LINE bubble SVG (`LineIcon`), `56px` height, `20px` radius, `16px` clear space, `1px rgb(0 0 0 / 0.08)` logo divider, **no clay ledge**, hover `#05b34d`, pressed `#048b3c`. Never recolor, relabel, or add an ink-label variant without LINE's written approval.
6. **LINE WebView Performance Budget:**
   - **NO `backdrop-filter`** on scrolling surfaces (or anywhere in Student / Storytime; use opaque/solid semantic surfaces with rims).
   - **Motion ONLY on `transform` and `opacity`** (never animate `width`, `height`, `top`, `left`, `margin`, `box-shadow` blur radius). Honor `prefers-reduced-motion: reduce` globally.
   - **Self-hosted vendored fonts via `next/font/local`** — **zero Google Fonts network requests** at build or runtime. First-load preload budget: **≤ 110 KB** per app (see §7 font sizing note on subsetting raw vendored WOFF2 files).
7. **Thai Typography & Accessibility:**
   - **Kodchasan** ≥ `14px`, static display/labels/hero numbers ONLY. **Never** in tables, list-row titles, leaderboard names, or ticking/aligning numbers (no `tnum` support: `"1111"` = 60.5px vs `"0000"` = 113.8px at 40px).
   - **Noto Sans Thai Looped** (looped / มีหัว) for `student` & `storytime`; **Noto Sans Thai** (loopless) for `tutor` & `admin`. Both include matching Noto Sans Latin and tabular numerals (`font-variant-numeric: tabular-nums`).
   - `font-synthesis: none` on `body` (no faux bold or italic Thai).
   - Thai body `line-height >= 1.6`; display `line-height >= 1.3` (prevents stacked tone-mark clipping on words like "ปุณณ์").
   - Minimum text size **`12px`** everywhere—no `10px` or `11px` micro-badges or captions.
   - **No letter-spacing, uppercase, or italics on Thai text.**
   - **WCAG 2.1 AA** in BOTH Light & Dark: text ≥ `4.5:1`, large text & UI controls/boundaries/focus indicators ≥ `3.0:1`.
   - **Status = color + dot/icon + Thai word.** Never color alone.
   - **Single global focus ring:** `3px solid var(--focus-ring)` (`#1d66cf` light / `#8cb8ff` dark) with `2px` offset (`--focus-ring-ink` inside tutor dark ink hero).
   - **Icons:** Lucide outline only (stroke `2–2.4`, round caps). Zero emoji standing in for UI icons. Filled glyphs reserved solely for reward tokens (`star`, `trophy`, `crown`, `flame`).
8. **Zero Legacy Frozen Ramps in App CSS:** `--neutral-50..900`, `--accent-amber*`, `--accent-red*`, `--accent-blue*`, `--accent-purple*`, `--accent-emerald*` are banned from app CSS and new components. Any compatibility needed by the 6 mini-games is quarantined in `@tutor-advantage/design-tokens/dist/legacy-games-compat.css`.

---

## 4. Storytime Biome Harmonization Rules

Storytime (`apps/storytime`) currently uses a warm-brown/amber look ("Storybook Quest") with Sarabun + Fredoka + Mitr fonts and `data-place` / `data-hero` / `data-part` DOM hooks. In Tutor Advantage 2.0, Storytime joins **Reedy Universe** without losing its painted storybook magic or print-QR compatibility:

### What We KEEP
- **All painted Biome artwork** in `apps/storytime/app/look/places/` (`meadow`, `grove`, `trail`, `oak` portraits & landscapes, plus `ground-*` low-res plates).
- **Existing layout hooks & test contracts:** `main[data-place]`, `header[data-hero="cover"|"band"]`, `[data-level-week]`, `[data-part="book"|"decodable"|"song"]`, `ul[data-week-tiles]`, `[data-done-badge]`, `[data-sentence]`, `[data-word]`, `[data-play-mark]`, `[data-action-chip]`, and the `48px` tap-target floor on every control, arrow, and word button.
- **Standalone print-QR flows & tutor launch routes** (`/st/[level]/[week]`, `/teacher/[level]/[week]`, `/tutor/[...path]`), including existing `next-intl` Thai/English localization and `song-stage` 16:9 / 9:16 aspect rules.
- **Painted hero framing:** `cover` (`280px` phone / `340px` ≥ 640px), `band` (`96px` phone / `120px` ≥ 640px), landscape-phone compact band (`64px` below `500px` height) so controls remain above the fold.

### What CHANGES (Harmonization into Reedy Universe)
| Aspect | Legacy Storytime (`look.css`) | Reedy Universe 2.0 (`storytime`) |
|---|---|---|
| **Fonts** | `Sarabun` + `Fredoka` + `Mitr` (3 families, mixed `.ttf`/`.woff2`) | Vendored **`Kodchasan`** (600, 700 display) + **`Noto Sans Thai Looped`** (400–600 reading) via `next/font/local` |
| **Page Ground & Dark Mode** | Fixed brown `#6b3a14` / cream `#fffaf0` (no dark mode) | Warm Paper **`#fffaf3`** (light) + Night-Green **`#101c1b`** (dark) on `html` & `body` |
| **Backdrop Scrim** | Brown vignette (`--st-brown` 0%–60%) + `filter: blur(6px)` | Soft **Jade-Night Scrim** (`--st-biome-scrim`, `rgba(6,42,33,0.22..0.52)` light / `rgba(10,19,18,0.58..0.82)` dark). Use the pre-softened `ground-*.webp` assets **without runtime CSS `filter: blur()`** where low-end WebView profiling flags GPU cost; zero `backdrop-filter`. |
| **Hero Frame Border & Plaque** | `border-bottom: 5px solid #fcd34d` + amber plaque `#fcd34d` with `#92400e` ring | `border-bottom: 4px solid var(--brand-solid)` (`#007352` / `#3ccf98`). Title plaque = **Warm Paper `#ffffff` / `--surface-card`** with `3px var(--brand-solid)` ring & `--clay-ledge` shadow (or Jade fill + `--on-brand` ink)—**NEVER Sunshine**, keeping Sunshine free for rewards! |
| **Level/Week Pill** | Brown `#92400e` pill | Jade `--brand-solid` pill (`--on-brand` text, 5.88:1 light / 7.77:1 dark) |
| **Panels & Cards** | Cream `#fffaf0`, `4px` brown border, `3px` amber outer ring | `--surface-card` (`#ffffff` / `#1b2b29`), `2px --clay-rim`, `24px` radius, optional inner subtle `1.5px dashed var(--brand-soft-border)` storybook stitch ring inside reading/decodable cards only |
| **Entry Tiles (`[data-week-tiles]`)** | Brown plaques with amber circle rings | Warm Paper clay tappable cards (`--surface-card`, `2px --clay-rim`, `4px --clay-ledge`), `72px` circular biome thumbnail with `3px --brand-soft-border` ring, jade chevron circle (`--brand-soft` / `--brand-fg`), `92px` min-height |
| **Done Badge (`[data-done-badge]`)** | Amber disc + brown check | **Reward Sunshine disc** (`--accent-solid` `#ffc72c`, `--on-accent` `#3d2900` check icon + `2px --accent-edge` ring) — the view's earned reward signal |
| **Primary Buttons** | Brown plaque + amber border | **Jade tactile clay button** (`--brand-solid` / `--on-brand`, `4px --brand-solid-edge` ledge, `18px` radius, `min-height: 52px`, `min-width: 52px`). Song play button: `60px` jade clay button (or circular `--brand-solid` `[data-play-mark]` with white rim over poster). |
| **Reader Mode Buttons** | Cream + brown inset + `#fde68a` active | Flat/low-ledge `SegmentedControl` / tonal chips: idle `--surface-muted`, pressed/active `--brand-soft` + `--brand-soft-fg` + `2px --brand-solid` border + check cue (never blue, never brown) |
| **Active Lyric Line (`aria-current="true"`)** | `#fde68a` + brown left bar + yellow glow | `--brand-soft` fill + `4px` full inset focus frame or leading jade pill dot + `--hero-fg` text (light 13.23:1 / dark 11.37:1); **avoid** `inset 8px 0 0` single-side border bar on rounded box (use full `2px --brand-solid` border + soft `--brand-soft` tint + leading Lucide `Music` icon!). Gesture chip: `--brand-50` / `--brand-soft-fg` (7.75:1 light / 10.44:1 dark) |
| **Focus Ring** | White + brown 6px box-shadow | Unified Reedy Universe **`3px solid var(--focus-ring)`**, `offset: 2px` (`#1d66cf` light / `#8cb8ff` dark) |
| **Return Bar (In-App Storytime)** | Minimal back button | Unified Warm Paper `AppBar` (`56px` + safe-top, `--surface-nav`, bottom `1.5px --clay-rim`), `48px` back button returning to Student `ฝึกฝน` (`/practice`) or `เรียน` (`/dashboard`) seamlessly |
| **Read-Along Word Spacing** | Preserved (`[data-word]` `min-height: 48px`, dotted underline only on clickable audio words) | Preserved 100% — word gaps (`word-spacing: 0.25em`), zero layout-width inflation (`AC-1.9`) |

---

## 5. Reedy Mascot Mood Catalogue

Reedy's SVG art is **brand-locked** (fur `#ffd078 → #ff9c43 → #ee702d`, hoodie `#21d597 → #04ac78 → #007e60`, headphones `#0c5847` / `#73ebbf`). Never apply CSS hue filters, recolor his hoodie in dark mode, crop him, use him as a loading spinner, place him in `admin-console`, or overlap him on any tap target or the LINE button. **Strict cap: 1 Reedy per screen.**

### 5.1 Static / Companion Moods (`ReedyMini` → unified `ReedyMascot variant="mini"`)
Used across `student-liff`, `storytime`, and restrained `tutor-pwa` (empty states & projected presenter only).

| Mood | Thai `aria-label` | Visual Cue | Approved Use Cases | Dialogue Rule (Factual Only) |
|---|---|---|---|---|
| `happy` | รีดี้ยิ้มและโบกมือทักทาย | Open eyes, waving right hand, big smile | Student home hero, rank strip, welcome/onboarding | Must pull live data: e.g., `ไปเรียน {class} ต่อกันนะ` / `ครูกำลังสอนอยู่` |
| `cheer` | รีดี้ดีใจชูมือ | Closed happy arcs, both arms raised, 6 confetti marks | Lesson reveal (correct), wrap-up podium, Storytime week complete, checkout complete | Tied to result: e.g., `จบสัปดาห์ที่ {week} แล้ว ได้ {n} ดาว` |
| `calm` | รีดี้ยิ้มอย่างสบายใจ | Soft closed smile, paw tucked, small pink heart | Empty states, wrong-answer reassurance (NEVER oops/red!), waiting for teacher | Neutral & kind: e.g., `ยังไม่ถูก ไม่เป็นไรนะ ลองดูเฉลยกัน` |
| `sleepy` | รีดี้กำลังงีบหลับ | Resting eyes, tiny "z z" marks | No upcoming classes, quiet night/off-hours empty states | Honest empty guidance + 1 CTA: e.g., `ยังไม่มีคาบถัดไป ลองฝึกพูดกับรีดี้ไหม` |
| `oops` | รีดี้ทำหน้ากังวลนิดหน่อย | Wide eyes, wavy mouth, sweat drop | Network/API `ErrorState` or payment/upload failures **only** (never child wrong answers!) | Names cause + recovery: e.g., `โหลดข้อมูลไม่ได้ เช็กเน็ตแล้วลองอีกครั้งนะ` |

**Standard Sizes (`ReedyMascot variant="mini"`):** `xs` (`48px`, rank strip), `sm` (`56px`), `smd` (`72px`, tutor empty state), `md` (`88px`, default empty/error), `xl` (`96px`, result banner/podium), `lg` (`120px`, `StatusScreen`/presenter empty), `hero` (`124px`, student home hero). Optional `narrowSize` (`"hidden"` or smaller key below `360`/`375px`) prevents squeezing Thai copy on 320px phones. `float` (gentle `3.2s` `translateY(-5px)` bob) allowed on the **home hero only**, disabled under `prefers-reduced-motion`.

### 5.2 Live Voice Practice States (`Reedy` → `ReedyMascot variant="voice"`)
Preserved from `apps/student-liff/src/app/voice-practice/Reedy.tsx` (`level` 0–1 mic reactivity on `transform`/`opacity` only):

| State | Thai `aria-label` | Bubble Copy | Posture |
|---|---|---|---|
| `idle` | ยิ้มและโบกมือทักทาย | `Hello! สวัสดี ♡` | Waving arm, open eyes |
| `connecting` | กำลังรอเชื่อมต่อ | `กำลังมาหานะ…` | Resting arm, 3 jade pulse dots |
| `listening` | ตั้งใจฟัง | `ฟังอยู่ เล่าต่อได้เลย ♡` | Cupped ear paw, wide attentive eyes, soft acoustic arcs |
| `thinking` | กำลังคิด | `ขอคิดนิดนึง…` | Chin paw, raised brow, gentle `?` |
| `speaking` | กำลังพูด | `มาลองด้วยกันนะ!` | Explaining arm, 3 speech dots |
| `muted` | พักฟัง | `พักได้เลย ♡` | Soft resting eyes, tucked paw |
| `celebrating` | ดีใจกับการฝึกของคุณ | `เก่งมากเลย! ♥` | Victory arms raised, 6 confetti marks |
| `reassuring` | ให้กำลังใจ | `ทำได้แน่นอน! ♥` | Supportive thumb/paw up behind head, pink heart |

---

## 6. Anti-Slop Craft Checklist (Taste Skill 2.6 + Impeccable 4.10.0)

Synthesized from `.agents/skills/design-taste-frontend/SKILL.md` and `.agents/skills/impeccable/reference/craft-floor.md`. Every Wave 1–6 review must clear these checks:

### Structural & Visual Bans (Zero Tolerance)
- [ ] **No eyebrows / kickers above headings.** Let headings carry their own weight (delete micro uppercase category labels sitting above `h1`/`h2`). Note: date/week pills inside Storytime's `[data-level-week]` route locator or functional progress counts (`ขั้นที่ 7/18`) carry live data, never ornamental English kickers.
- [ ] **No decorative `01 / 02 / 03` section numbers** unless the sequence itself is required curriculum metadata (e.g., Step 1/2/3 checkout or Week 1–8 Adventure Path).
- [ ] **No nested cards & no "card trio" icon-heading-text SaaS wallpaper.** Put grouped stats into a single divided `StatStrip` card; put list rows flat inside one `SurfaceCard`; use open spacing instead of boxes inside boxes.
- [ ] **No side-stripe accent bars** (`border-left: 4px` / `inset 8px 0 0`) on rounded boxes, alerts, notices, or active lyric rows. Use full border + subtle tinted fill + leading icon or dot. (Exception: strictly rectilinear flat table/nav row selection indicator at `3px` if flush edge inside non-rounded row; rounded cards stay stripe-free.)
- [ ] **No hard zero-blur neobrutalist offset shadows** (`4px 4px 0 #000`). Tactile clay ledges use **same-hue darkened material edges** (`--brand-solid-edge`, `--clay-ledge`, `--answer-*-edge`), paired with soft ambient depth where appropriate—never raw black comic blocks.
- [ ] **No gradient text, neon glows, zero-offset colored halos, glassmorphism, or `backdrop-filter`** on scrolling surfaces.
- [ ] **No emoji as UI icons.** Lucide outline icons only (`aria-hidden="true"` when decorative).
- [ ] **No invented metrics, fake claims, or placeholder copy.** Use real seed fixtures or clearly labeled dev samples.
- [ ] **No arbitrary inline CSS `clip-path` polygons** or hand-drawn SVG "doodle" scenes substituting for real assets. Use crisp vector geometry (Adventure Path bezier curve, TA logo, answer shapes) or real artwork (Reedy, Storytime painted biomes).
- [ ] **No uppercase monospace labels, no italic Thai, no letter-spaced Thai, no serif defaults.**

### Craft Floor Checks (Verify on Every Built Screen)
- [ ] **Three-second clarity:** Opening viewport immediately shows what this screen is, why it matters, and the single primary action.
- [ ] **One primary CTA per screen** (`brand` solid), **one sunshine reward group per view**, **one Reedy per screen**, **one dark ink hero per tutor screen**.
- [ ] **Browser surfaces themed:** `::selection`, `caret-color`, thin desktop scrollbars, `focus-visible` ring, `text-underline-offset`, and `tabular-nums` on every aligning/changing figure.
- [ ] **Every state authored:** Resting, hover (`@media (hover: hover)` only), pressed (`120ms` tactile sink or flat tint), `focus-visible`, disabled (`opacity: 0.45`, no ledge), loading (exact-layout Skeleton, CLS 0), empty (`EmptyState`), error (`ErrorState` stating cause + recovery), and overlong Thai/English text.
- [ ] **Spacing rhythm:** Tight inside groups (`4–8px`), generous between sections (`20–24px`), **more space above a heading than below it**.
- [ ] **Line length & breaks:** Reading measure `≤ 65–75ch`; static Thai display headings get authored line breaks (`<br>` or `whitespace-nowrap` phrase spans); dynamic Thai titles use `text-wrap: balance` and pass `320px`, `375px`, `390px` viewport checks with zero horizontal scroll.
- [ ] **Modals earned:** Never open a modal for inline browsing or tasks needing no protected focus. Prefer inline disclosure or `BottomSheet` (mobile) / detail drawer (desktop admin).
- [ ] **Copy clarity:** Action verbs on buttons; factual Reedy messages; errors name cause + recovery; zero punitive copy toward children.

> **Brief-Pinned Exceptions (Explicitly Approved):**
> 1. Warm Paper cream ground + Jade `#007352` + selective clay ledges (replaces generic cream+serif+terracotta; explicitly pinned for kids 7–15 / Reedy Universe).
> 2. Storytime painted biomes (`meadow`/`grove`/`trail`/`oak`) retained as real authored illustration assets.
> 3. LINE login button `#06C755` white text (2.26:1 brand compliance exception).
> 4. 6 interactive mini-games (`data-motion="full"`, isolated legacy compat CSS).

---

## 7. Fonts, Assets & Performance Budget

### Self-Hosted Vendored Fonts (`next/font/local`, Zero Google Fonts Requests)

| App | Families & Weights | Existing Repo Files | Raw File Size on Disk | First-Load Preload Target |
|---|---|---|---|---|
| `student-liff` | Kodchasan 600, 700 + Noto Sans Thai Looped 400–600 | `Kodchasan-SemiBold.woff2` (39 KB), `Kodchasan-Bold.woff2` (36 KB), `NotoSansThaiLooped-Variable.woff2` (105 KB) | **180 KB** unsubsetted | **≤ 110 KB** (see note below) |
| `storytime` | Kodchasan 600, 700 + Noto Sans Thai Looped 400–600 | To be vendored from `student-liff/public/fonts/` + `OFL-*.txt` (replace Sarabun/Fredoka/Mitr) | **180 KB** unsubsetted | **≤ 110 KB** (see note below) |
| `tutor-pwa` | Kodchasan 600 + Noto Sans Thai 400–600 | `Kodchasan-SemiBold.woff2` (39 KB), `NotoSansThai-Variable.woff2` (108 KB) | **147 KB** unsubsetted | **≤ 110 KB** (see note below) |
| `admin-console` | Noto Sans Thai 400–600 only | `NotoSansThai-Variable.woff2` (108 KB) | **108 KB** unsubsetted | **≤ 110 KB** (passes even unsubsetted!) |

> **Engineering Flag (Preload Budget Reconciliation):** Earlier `next/font/google` thai+latin subsetting measured `103 KB` (student), `82 KB` (tutor), `56 KB` (admin). Because the vendored `.woff2` files currently in `apps/*/public/fonts/` preserve full Google Fonts character coverage (`180 KB` student / `147 KB` tutor on disk), **CTO/Wave 1 must either** (a) generate lossless `thai`+`latin` WOFF2 subsets (`pyftsubset` / `fonttools`, retaining GSUB/GPOS/OFL notices) to stay **≤ 110 KB preloaded**, **or** (b) set `preload: false` on secondary display weight (`Kodchasan-Bold`) while keeping `NotoSansThaiLooped` preloaded and verify exact first-paint font bytes in LINE WebView DevTools. Never silently ship > 110 KB preload without recording the measurement.

### Brand Mark & Icons
- **TA Mark (`BrandMark`):** Outlined SVG rounded square (`rx="30"`), `--logo-bg: #007352`, `--logo-fg: #ffffff`, identical in both themes (`1px rgb(255 255 255 / 0.14)` outer ring in dark mode). No gradient, no glow. Constant across `student`, `tutor`, `admin` (and Storytime return bar / launcher badge).
- **Storytime Logo:** Keep `storytime-advantage.svg` inside Storytime's biome hero alongside the TA mark in the in-app return bar so print-QR parents immediately recognize their workbook brand.
- **Keep `OFL-*.txt` licenses** bundled in `public/fonts/` (and `outputFileTracingIncludes` for Storytime standalone builds).

---

## 8. Gentle Web Audio API Sound & Haptics Rules

Replaces fragmented audio utilities (`apps/student-liff/src/lib/sounds.ts` and `apps/student-liff/src/hooks/useSound.ts`) with calm, shared `@tutor-advantage/ui` hooks (`useSoundEffects`, `useHaptics`, `useReducedMotion`). Note: the 6 mini-games keep their existing `PotionRushSoundController` / game sound code untouched.

### Core Sound Principles
1. **Zero network audio downloads:** Synthesize soft cues procedurally via Web Audio API oscillators + gain envelopes (never `.mp3` files blocking first load).
2. **Gentle Kid-Safe Synthesis:**
   - Preferred waveforms: **`sine`** and **`triangle`** only for UI feedback (retire harsh `square` wave from `nudged` — replace with soft filtered dual-sine chime!).
   - **Click-free envelopes:** Ramp gain `0.0001 → peak (≤ 0.18 UI / ≤ 0.25 celebration)` over `6–15ms`, then `exponentialRampToValueAtTime(0.0001)` so cheap phone speakers never pop or clip.
   - Optional gentle low-pass filter (`≤ 2800 Hz`) on triangle/bell overtones to prevent ear fatigue.
   - **Non-punitive wrong cue:** Soft descending warm interval (e.g., `E4 → C4` triangle, `peak 0.12`, `~220ms`), never a harsh buzzer or low sawtooth.
3. **LINE WebView & Safari Unlock Safety:**
   - Lazy-create singleton `AudioContext` on first user gesture (`pointerdown` / `touchend` / `keydown`, `{ capture: true, passive: true }`).
   - Drop stale queued sounds older than `250ms` after unlock so taps don't burst simultaneously.
   - Deduplicate repeated identical sound calls within `90ms` (`REPEAT_GAP_MS`).
   - Fail silently if Web Audio is unsupported or blocked (`try/catch`, zero unhandled rejections).
4. **User Controls & Respect:**
   - Two independent persistent `localStorage` mute flags:
     - `app-sfx-muted` — UI taps, Adventure Path unlocks, stars, lesson feedback (default: **unmuted** on `student`/`storytime`, **muted** on `tutor`/`admin` unless enabled).
     - `app-notif-muted` — chat/notification chimes (existing key preserved for backward compatibility!).
   - Profile (`ฉัน`) exposes clear Switch controls for sound effects and haptics; Storytime exposes a single `48px` mute toggle inside its top bar when relevant.
   - **Never autoplay sound on page load or during `admin` workflows.**

### Sound Palette (`SoundEffectName`)
| Cue | Waveform & Notes | Duration | Peak Gain | Trigger |
|---|---|---|---|---|
| `tap` / `select` | Sine `660 Hz` soft pluck | `55ms` | `0.09` | Clay button press, node select, answer tile tap |
| `submit` | Sine `784 → 988 Hz` (G5→B5) | `140ms` | `0.12` | Answer submitted, form confirmed |
| `correct` | Triangle `523 → 659 → 784 Hz` (C5-E5-G5) | `320ms` | `0.16` | Correct answer reveal |
| `incorrect` | Triangle `392 → 330 Hz` (G4→E4 soft glide) | `240ms` | `0.11` | Wrong answer (reassuring, non-punitive) |
| `star` | Sine `1047 + 1568 Hz` sparkle ping | `220ms` | `0.13` | Earning a star / streak tick |
| `celebration` | Sine arpeggio `C5-E5-G5-C6` | `520ms` | `0.18` | Lesson / Storytime week / trophy complete |
| `phaseChange` | Sine `523 → 659 Hz` warm lift | `220ms` | `0.11` | Live lesson phase transition |
| `nudged` | Dual sine `880 → 1047 Hz` (no square wave!) | `200ms` | `0.14` | Tutor gently nudges student |
| `notification` | Dual sine `880 → 1109 Hz` soft bell | `420ms` | `0.15` | New chat message (respects `app-notif-muted`) |

### Gentle Haptics Rules (`useHaptics`)
- Feature-detect `typeof navigator !== "undefined" && typeof navigator.vibrate === "function"`.
- **Disabled** automatically when user opts out (`app-haptics-muted === "true"`), when `prefers-reduced-motion: reduce` is active, or on desktop fine-pointer devices (`matchMedia("(pointer: fine)")`).
- Patterns kept brief and calm:
  - `light`: `[8]` ms — clay tap, tab switch, chip toggle, path node select
  - `medium`: `[14]` ms — answer submit, check-in confirmed
  - `success`: `[12, 45, 20]` ms — correct answer / star earned / week complete
  - `warning`: `[18, 60, 18]` ms — gentle validation/error notice (never buzz longer than `100ms` total)
- Never vibrate repeatedly in loops or on scroll.

---

## 9. Governance & Verification Workflow

1. **Single Token Source:** All CSS variables in all 4 apps compile from `@tutor-advantage/design-tokens` (`packages/design-tokens`). Engineers never hand-edit hex values in app `globals.css`.
2. **Automated Contrast Gate:** Every token change must run `verify-contrast.mjs` across all 4 apps × Light & Dark (0 failing pairs; LINE `#06C755` explicitly allowlisted as brand exception).
3. **Browser Audit Viewports:** Capture and verify at `320px` (Thai line-break stress), `375px`, `390×844` (LINE mobile), `844×390` (Storytime landscape phone), `1024×768` (tablet/laptop), and `1440×900` (desktop tutor/admin), in **both Light and Dark themes**, plus `prefers-reduced-motion: reduce`.
4. **Hardware Checks Before Release:**
   - LINE WebView on a low-end Android phone (font preload bytes ≤ 110 KB, zero scroll jank, no `backdrop-filter`).
   - Real classroom projector & TV for Tutor Presenter (light theme for projector, berry A / ocean B / sunshine C / violet D clarity from back row).
   - Print-QR workbook scan smoke test into Storytime (`meadow`/`grove`/`trail`/`oak`).
