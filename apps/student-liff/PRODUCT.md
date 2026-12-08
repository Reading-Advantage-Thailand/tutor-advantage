# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Thai students aged 7–15 enrolled in tutor-led English reading classes tied to physical workbooks (Origins through Legend, CEFR A0–C1), accessing the app on mobile phones inside LINE (LIFF).
- **Secondary beneficiaries:** Parents/guardians who pay for book packages upfront in LINE LIFF and expect visible learning value between weekly live sessions, and tutors who teach live sessions and track student progress.
- **Usage situation:** Between live classes during the week — short 3–10 minute mobile practice bursts on mid- to low-end Android and iOS devices inside the LINE in-app browser.

## Product Purpose

Tutor Advantage combines tutor-led interactive reading classes with structured independent study between classes. The student LIFF app gives learners one place to join live 18-phase lessons, review learned articles, practice speaking with Reedy AI Voice, track book progress, and practice vocabulary and sentences independently through Smart Review and Solo Arcade games.

Success means a student opens the app between live classes, completes a quick review of vocabulary or mistakes from their class, or plays solo rounds of the lesson arcade games to beat their personal best and build a consistent weekly habit.

## Positioning

Unlike generic standalone language apps, every review card, sentence, audio clip, and solo arcade round comes directly from the exact workbook articles, live-class answers, and sentences the student studied with their real tutor — closing the loop between classroom teaching and self-paced practice inside LINE with zero app-store install friction.

## Operating Context

- Delivered as a Next.js 15 mobile web app inside LINE LIFF (`apps/student-liff`), backed by `identity-service`, `learning-service`, and `finance-mlm-service` on PostgreSQL (`packages/database`).
- Students log in with LINE Login; payments occur inside LIFF (Omise PromptPay/cards).
- Each class progresses through book cycles (`ClassBookCycle`), each tied to 1 workbook (~14 articles per book) with class hours and independent study hours.
- Existing live lessons already feature 18 structured phases, synchronized reading with sentence flagging, Pre/Post assessments, AI-evaluated writing, and 6 playable arcade games (4 vocabulary, 2 sentence).

## Capabilities and Constraints

- **Incumbent visual design system:** Strictly governed by `docs/design/redesign-2026-11/` (`README.md`, `tokens.md`, `components.md`, `patterns.md`) and `apps/student-liff/src/app/globals.css`.
- **Performance on low-end Android in LINE WebView:** No `backdrop-filter`, no surface gradients, no heavy glows; CSS transitions on `transform`/`opacity` only; font preload stays within budget (Kodchasan + Noto Sans Thai Looped).
- **Thai-first localization:** All UI copy is in Thai (`apps/student-liff/src/locales/th/`), English learning content uses `lang="en"`, Thai body line-height >= 1.6, no letter-spacing/uppercase/italics on Thai, `tabular-nums` on dynamic counters and scores.
- **Games isolation:** The 6 arcade games (`Dragon Flight`, `Wizard vs Zombie`, `Enchanted Library`, `Rune Match`, `Castle Defense`, `Potion Rush`) keep their own art and `data-motion="full"`, loaded lazily via `gameRegistry.tsx`.
- **OpenAPI & database discipline:** New backend routes are validated against `packages/contracts/openapi/` (`npm run contract:check`); schema changes use Prisma migrations (`prisma migrate dev`), never `db push`.

## Brand Commitments

- **Reedy** (orange cat with headphones in a jade hoodie): at most one Reedy per screen, never cropped or recoloured, always speaking a short factual line derived from real student data.
- **Colour grammar:** Jade (`#007352`) = primary action, progress, selection; Sunshine (`#ffc72c`) = rewards only (max one sunshine reward group per view); Warm paper (`#fffaf3`) = page background; 1.5px clay-rim on every card; 4px clay ledge only on tappable controls.
- **Status clarity:** Never communicate status by colour alone — always pair colour with an icon/dot and Thai label.

## Evidence on Hand

- Existing Design System spec and Playwright mocks: `docs/design/redesign-2026-11/`
- Playable arcade game catalog & lazy runtime: `apps/student-liff/src/lib/liveLessonGames.ts`, `apps/student-liff/src/components/lesson/gameRegistry.tsx`, `apps/student-liff/src/components/lesson/AdvantageArcadeRuntime.tsx`
- Existing article reader & audio playback: `apps/student-liff/src/app/student/read/[articleId]/`
- Existing live lesson history & answers: `learning.interactive_sessions`, `learning.session_participants`, `learning.session_answers`, `learning.assessment_attempts`
- Existing study route placeholder: `apps/student-liff/src/app/study/[id]/page.tsx`

## Product Principles

1. **Classroom-connected practice:** Solo practice and review always reflect the student's actual enrolled class, current book cycle, and studied articles.
2. **One clear first tap:** A child opening the hub on a phone immediately sees what to review or play next without configuring complex menus.
3. **Reward progress honestly:** Show real personal bests, mastered word counts, and streaks derived from persisted attempts — never fabricated praise or empty badges.
4. **Fast and forgiving on mobile:** Every session fits in 1–3 minutes, handles flaky mobile connections gracefully, and keeps touch targets >= 44×44 px.
5. **Respect the established design system:** Extend `student-liff` using its shared mobile primitives (`Screen`, `AppBar`, `Surface`, `Chip`, `ListGroup`, `StatStrip`, `Button`) and semantic tokens.

## Accessibility & Inclusion

- WCAG AA contrast (text >= 4.5:1, UI >= 3:1) in both light and dark themes using semantic tokens (`text-on-brand`, never hard-coded `text-white` on brand fills).
- Minimum 44×44 px touch targets with >= 8 px spacing; 3 px blue focus ring (`--focus-ring`); `prefers-reduced-motion` honoured outside game canvases.
- Thai reading face uses looped letterforms (Noto Sans Thai Looped) for primary school readability; no text below 12 px.
