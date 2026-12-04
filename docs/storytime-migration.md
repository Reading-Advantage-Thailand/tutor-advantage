# Storytime courses in Tutor Advantage

## Course and release

Tutor sells one class package per printed workbook. The first Storytime book is **Storytime Advantage, Level 2, Unit 1, Student Book**. A student enrolls in the class or purchases the corresponding later book cycle. Use the existing class package price (default ฿3,000), coupons, referrals, payments and attendance. That amount is the default used by the pilot. Commercial approval and physical stock determine when the book can go on sale. [Tutor package model](https://github.com/Reading-Advantage-Thailand/reading-advantage-monorepo/blob/9e863f4f785e290d1c5d94590e8689513c3d0693/apps/www-reading-advantage/src/locales/pages/products/tutor-advantage.ts#L108-L112) · [Workbooks print specification](https://github.com/bodangren/advantage-workbooks/blob/b7dd26b350bfbb3834fa91d030607b6ac05db479/measure/tracks/storytime_print_r1_20261025/spec.md#L7-L15)

The book covers eight weeks and 40 half-hour teaching periods. Weeks 1–7 have 21 distinct home activities across read-along, phonics and song. Week 8 revisits those activities. Its native draft week contains no new books. The Tutor review page links to published weeks and records each practice against the original week. The print-order record defers sending Unit 1 to print until after New Year 2027 and gives no delivery date. [Pinned week content](https://github.com/Reading-Advantage-Thailand/reading-advantage-monorepo/tree/9e863f4f785e290d1c5d94590e8689513c3d0693/apps/storytime/content/l2) · [Printer decision](https://github.com/bodangren/advantage-workbooks/blob/b7dd26b350bfbb3834fa91d030607b6ac05db479/measure/tracks/storytime_print_r1_20261025/plan.md#L1458-L1464)

On 29 November 2026, Storytime received Level 2 Unit 2 (weeks 9–16). All eight weeks were still marked `draft` on 1 December. The Tutor pilot covers Unit 1 only. Revisit Unit 2 when Storytime publishes its lessons and the workbook is ready for sale. [Unit 2 handoff](https://github.com/Reading-Advantage-Thailand/reading-advantage-monorepo/blob/9e863f4f785e290d1c5d94590e8689513c3d0693/measure/archive/storytime_l2u2_packages_20261129/plan.md#L3-L8) · [Week files at the reviewed revision](https://github.com/Reading-Advantage-Thailand/reading-advantage-monorepo/tree/9e863f4f785e290d1c5d94590e8689513c3d0693/apps/storytime/content/l2)

Tutor Advantage owns the student reader, phonics, songs, activities and tutor lesson plans for this pilot in [apps/storytime](../apps/storytime). The workspace bundles the Unit 1 curriculum and the Thai and English interface. The original school app continues to handle printed QR codes and school accounts. Curriculum provenance is recorded in [content/source.json](../apps/storytime/content/source.json). Tutor sets the class price and sale date.

## Student and tutor experience

- The tutor chooses Storytime and the printed book in the class setup, then uses the class's lessons tab to select the week and teaching day. Storytime opens its own teaching view. For week 8 the tutor can open the review materials. Recording a taught day counts it once towards the 40 periods.
- The student opens their class in LINE and sees the story for the current course week, counted from this book's first class date in Bangkok. When dates are unavailable, Tutor uses the latest week the tutor marked as taught, then the learner's activity history. Students can revisit a different week from the class or tap the story title in the reader to switch directly. The back arrow returns to their enrolled book. Storytime checks enrollment before signing its private media. Students can practice on different devices and their tutor sees each learner's completions for the selected week.
- Attendance remains attached to scheduled meetings. Teaching-day records and home activity completions have separate totals. Legacy Storytime families and classrooms can continue using their printed QR links and existing sign-in. [Upstream app boundary](https://github.com/Reading-Advantage-Thailand/reading-advantage-monorepo/blob/9e863f4f785e290d1c5d94590e8689513c3d0693/AGENTS.md#L108-L115)

## Integration and configuration

Apply Tutor's normal migration chain in the target environment. The catalogue migration creates the book and its series. The access migration stores hashed credentials, student completions and taught days. The [learning API contract](../packages/contracts/openapi/learning.v1.yaml) defines the cycle overview, launch, taught-day and internal grant endpoints. The apps exchange a single-use 60-second code using a browser form POST to Storytime. The Storytime host sets an HTTP-only scoped session and rechecks the learner or tutor against the cycle before serving its pages or signing media.

Apply the session-binding migration before rolling out the updated Learning service. Existing readers with a grant from the earlier release must reopen their class. New grants expire with the originating Tutor session or after four hours, whichever comes first. Logging out revokes that session's Storytime access. A cancelled or pending book entitlement blocks access even when the class enrollment is still active. A private media URL issued before revocation remains usable until its signature expires, for up to 15 minutes.

| Service | Configuration for an isolated pilot |
| --- | --- |
| Tutor Learning | Set `STORYTIME_INTEGRATION_ENABLED=true` for authorized course access. Configure `STORYTIME_SERVICE_SECRET` through the environment's secret store. |
| Tutor Learning and Finance | Set `STORYTIME_CATALOG_ENABLED=true` in the isolated environment to enable new class selection, enrollment and purchase. Keep this independent of existing learners' access. |
| Tutor PWA and Student LIFF | Set `STORYTIME_APP_ORIGIN` to the origin serving this repo's `apps/storytime` (locally `http://localhost:3010`). Each web app posts to its own `/api/storytime/enter` and then hands off to that origin. |
| Tutor Storytime workspace | Set `STORYTIME_TUTOR_ENABLED=1`, `STORYTIME_TUTOR_API_ORIGIN` to Tutor Learning, `STORYTIME_TUTOR_LAUNCH_ORIGINS` to the comma-separated Tutor and Student web origins, and the same service secret. Set `STORYTIME_TUTOR_STUDENT_ORIGIN` and `STORYTIME_TUTOR_TEACHER_ORIGIN` to return to the respective class pages. |
| Private workbook media | Set `STORYTIME_MEDIA_BASE=gs://storytime-app-media`. Supply `STORYTIME_STORAGE_ACCESS_KEY` and `STORYTIME_STORAGE_SECRET_KEY` as server-side HMAC credentials. The signer uses Google Cloud Storage by default. Set `STORYTIME_STORAGE_ENDPOINT` for a compatible local media fixture. |

From the Tutor Advantage repo root, run `npm ci`, then `npm run dev -w storytime` to start the reader on port 3010. Supply the workspace configuration through the process environment or `apps/storytime/.env.local`. Open Storytime from an enrolled student or tutor class so that Tutor Learning can issue a grant. The workbook JSON, fonts and UI artwork are included in the workspace. The original book images, audio and video are requested from private storage after authorization.

Run `npm run test -w storytime` for the workspace tests and `npm run build -w storytime` for its standalone server. To package it with static assets for serving, run `docker build -f apps/storytime/Dockerfile -t tutor-storytime .` from the repo root. The container listens on port 8080.

## Local pilot verification

The Tutor-owned standalone build was also exercised separately in Edge at 390 × 844. With a local grant service, in-memory completion records and signature-checked test media, a learner opened the Thai reader, played the slow recording on page 2, completed the book and saw the saved result after reopening the week. A tutor opened the English Day 1 lesson and returned to the correct class. The checks also covered a reused launch code, an unauthorized week, a learner requesting a tutor plan, and an unsigned media request.

The student and tutor browsers used separate accounts, the real Tutor and Storytime apps on different loopback hosts, and a disposable PostgreSQL database. A learner opened all eight pages of the Week 1 book, returned to their class and saw one of 21 activities complete. The tutor saw that learner's completion, recorded Day 1 and saw one of 40 periods taught after reloading. Both return links selected the original book even when the class had since opened a different book. The English Week 8 review showed seven published weeks. A learner opening a teacher plan directly was denied.

The checkout test created a class with 40 half-hour periods and paid through a simulated PromptPay provider. A delayed confirmation activated the purchased book once, even after the seat reservation expired and new sales were disabled. A separate unpaid book stayed locked.

Route tests cover the seven published weeks in Thai and English for students and tutors. Database integration tests cover one-time code redemption, expired or revoked grants, concurrent writes, cycle isolation and distinct teaching-day records.

On 1 December 2026, a learner opened Week 1 from Tutor in a 390 × 844 Edge viewport using the original workbook images and audio served by a local media signer. Slow narration on page 2 began at 2.992 seconds. After page 8, Tutor saved the completion, the learner returned to the same book cycle with 1 of 21 activities complete, and a separate tutor account saw the same result. Staging acceptance still includes a physical phone inside LINE, the deployed private media signer and the payment provider's sandbox.

The Student LIFF production build uses Next.js with Webpack. The previous Turbopack build failed while resolving the Noto Sans Thai Looped font. The existing typeface and development command are preserved.

## Rollout and acceptance

The 1 December 2026 security review exercised book revocation and device-specific signout on isolated PostgreSQL. In a local HTTPS browser run, the student and tutor each returned to their own portal after signing out and could no longer open the prior lesson. Before enabling sales, repeat that shared-device flow inside LINE on staging and verify the deployed bucket's public access prevention and the signer's read-only access. Treat signed media links as private until they expire.

The Tutor services' dependency audit also reported the UUID buffer advisory through Google Cloud Storage, `retry-request`, and `teeny-request`. The installed request library uses `uuid.v4()` to generate multipart boundaries. The advisory covers other UUID methods with caller-supplied buffers. Track the storage SDK upgrade with the Identity and Finance deployments. [UUID advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq)

1. In an isolated environment, open a test class for Unit 1, schedule a 30-minute period, and complete enrollment using the payment provider's test mode. Verify that the tutor can open the correct daily plan and the learner can complete Week 1 from LINE. Confirm both Thai and English Storytime routes, the return link and the private media responses.
2. Verify all seven published weeks and the Week 8 review links. Check that reopening a finished activity or submitting a taught day twice produces one record. Try a different class owner, pending payment, a revoked enrollment, a different cycle and a second student on the same device. Confirm reporting and attendance remain separate.
3. For a public launch, verify a physical copy's printed QR codes, available stock, shipping readiness and the class price. Enable the integrations on both hosts before exposing new sales. To stop sales, disable the catalogue flag in Learning and Finance while leaving the integration enabled for existing learners. Monitor failed handoffs, media failures and progress-write errors by status and request ID.
