# Assumptions log

Append-only. Each entry: date · area · assumption · why. Blocking questions go to `OPEN_QUESTIONS.md`.

## 2026-11-15 — Stage 1

1. **Outbox capture is a PostgreSQL trigger, not a Prisma middleware.** §5.2 asks for a "Prisma middleware/extension hook". A trigger gives the same guarantee (same transaction, rolled back together) and additionally cannot be bypassed by raw SQL, seeds or `createMany`, which a Prisma extension can. `apps/api/prisma/migrations/*_constraints_and_outbox` defines `sync_outbox_capture()`; acceptance test 8 is in `apps/api/test/outbox.spec.ts`.
2. **Bookkeeping-only updates are not replicated.** An UPDATE that changes only `updated_at`/`last_login_at` writes no outbox row (logins would otherwise flood the sync).
3. **`user_tags` outbox rows use `user_id` as `entity_id`**; the full composite key is in the payload.
4. **Phone is required for candidates, optional for staff.** Admin accounts may not have a phone on file.
5. **`must_change_password` default:** `true` for admin-created staff accounts and password resets of staff; `false` for candidates (credentials are sent to them on Telegram and forcing a change would create support load). The checkbox on the user form overrides it per user. Bulk-imported candidates: `false`.
6. **Login lockout:** 5 consecutive failures → 5-minute lockout (Redis, per normalized username). Failures are counted within a 15-minute window. Rate limits (5/min per username, 20/min per IP, 100/min per session) are env-configurable; CI raises the per-IP limit because all tests come from one IP.
7. **Disabled-user login message** is shown only after the correct password (otherwise the generic "Invalid username or password").
8. **Session cookie `sid` is host-only.** In local dev both SPAs run on `localhost` (different ports) and therefore share the cookie jar — signing into one app signs the other out. Production uses separate hosts, so this only affects dev.
9. **Login response may include a bearer token** when `issueBearerToken: true` is sent (future Telegram/Bale Mini App). Browsers never request it.
10. **CSRF:** `X-Requested-With` is required on every cookie-authenticated mutating request (incl. login); bearer-authenticated requests are exempt.
11. **Bulk import:** max 5,000 rows / 5 MB; missing tags are created automatically (listed in the preview); duplicate usernames within the file flag the 2nd+ occurrence; rows are re-validated when the job runs (race with manual creation). Uploaded files may contain plaintext passwords, so they are deleted from storage when the import finishes or is cancelled. The credentials XLSX contains only auto-generated passwords, is downloadable once (Redis `GETDEL`) and expires after 24 h.
12. **Time-zone label:** CLDR has no "IRST" abbreviation for `en-GB`; `formatDateTime` shows `GMT+3:30` for Asia/Tehran (explicit and unambiguous).
13. **Mascot:** no placeholder art is shipped; slots render nothing until the client drops `login.svg`, `empty.svg`, … into `apps/*/public/assets/mascot/`.
14. **Brand colors:** placeholder indigo + amber ("potato") palette in `packages/ui/src/theme.css` until the client supplies its identity.
15. **"Client 5-subject" template section sizes** (Logic & GK 9, Bio 23, Chem 15, Phys 7, Math 6 = 60) are a guess mirroring the official IMAT; see OPEN_QUESTIONS.
16. **Typography check page** `/typography` exists in both apps (public, no data) to host the fixed strings used by the bidi/digit acceptance tests.
17. **Prisma drift:** the GIN index on `question_versions.plain_text` is created in raw SQL; Prisma cannot model it. When generating future migrations with `prisma migrate diff`, delete the generated `DROP INDEX "question_versions_plain_text_gin"` line.
18. **Integration tests use a dedicated `imat_test` database** and only run `prisma migrate deploy` (non-destructive) + table truncation; they refuse to run if the URL does not look like a test DB.
19. **Production image** ships the whole built workspace (simpler than `pnpm deploy`; ~500 MB). Optimise later if image size matters.
20. **Users are never hard-deleted in the UI** (deactivate instead); `deleted_at` exists for a future GDPR-style removal.

## 2026-11-15 — Stage 2 (question bank)

21. **Metadata is not versioned.** Subject, source exam, status, difficulty and tags are edited in place; only content (stem, options, correct option, explanation) creates a new immutable `question_versions` row. A DB trigger rejects any UPDATE of version content.
22. **Optimistic locking:** saving sends `baseVersion`; if someone else saved a newer version, the API returns 409 and the editor asks to reload.
23. **Content model** is the whitelist in `packages/content/src/schema.ts` (paragraphs, bold/italic/sub/sup, inline/block formulas, uploaded images). Unknown nodes are dropped on the server; unknown blocks with text keep their text. Bidi override characters (U+202A–U+202E) are stripped so pasted text cannot re-order punctuation.
24. **Images:** the real format is sniffed (JPEG/PNG/WebP/GIF accepted; SVG rejected), auto-rotated, metadata stripped, fit inside 2000 px, stored as WebP (q 85); dedupe by SHA-256 of the uploaded bytes. Pasting `<img>` from other sites is ignored — images must be uploaded (no hot-linking). Stage 2 serves images to staff only; candidate access via signed URLs arrives with the exam engine (Stage 4).
25. **Chemistry** (`\ce`, `\pu` via KaTeX mhchem) is edited in the LaTeX tab; MathLive's visual editor does not support mhchem, so formulas containing it open in the LaTeX tab. The KaTeX preview is authoritative.
26. **Full-text search** uses PostgreSQL `simple` configuration (no stemming — content mixes English and LaTeX) with prefix matching on every word.
27. **MathLive fonts** are copied from `node_modules` into `apps/admin/public/mathlive/fonts` at dev/build time; sounds are disabled. Verified by the e2e network audit (zero foreign requests while the formula editor is open).
28. **Date inputs** (`<input type="date">`) show the browser's own date format; filters still send ISO dates. Displayed dates always use `formatDateTime` (G1).

## 2026-11-15 — One domain for both panels (client request)

29. **Supersedes the separate `admin.<brand>.ir` host (§3.2) and assumption #8.** Each region has one domain; the admin section is served at `/admin/` on it and there is a single sign-in page at `/login` for everyone. After sign-in the role decides the section. `ADMIN_BASE_URL` becomes `<PUBLIC_BASE_URL>/admin`; nginx has one `server` (`SITE_HOST`). The two panels stay separate bundles with separate menus, and the API keeps enforcing roles per route. The optional `app` field of `POST /auth/login` still restricts a login to one section for API clients.
30. **Post-login `next`** is honoured only for same-site paths inside the user's own section (open-redirect safe).

## 2026-11-15 — Demo data

31. **Fake demo data replaces the old sample accounts** (client request). `SEED_DEMO=true` creates 5 staff (2 Super Admins, 3 Designers), 34 candidates (3 abroad, 1 disabled, 1 with a Persian-script name for the bidi tests) and 6 tags, all invented (`apps/api/src/seed-demo.ts`). The previous `demo.admin` / `designer` / `cand1–5` accounts are soft-deleted by the seed so their audit trail and authored questions stay intact.

## 2026-11-16 — Stage 3 (exams)

32. **Who does what:** Question Designers can create exams and edit their questions, schedule and scoring. Access rules (they involve candidate data), publish / back to draft / archive / delete and make-ups are Super Admin only.
33. **Status is derived from the clock** (`effectiveExamStatus`): stored `DRAFT`/`SCHEDULED`/`ARCHIVED`, shown `SCHEDULED → OPEN → CLOSED` by time. A BullMQ job materializes OPEN/CLOSED every minute for reporting, but no decision depends on it having run.
34. **Edit locks:** once the window opens, questions, access rules, start time, duration, scoring, time zone and grace are locked; the window end can only be extended while open; title, description, results release time, make-up settings and ranking policy stay editable. Questions also lock as soon as any attempt exists (Stage 4).
35. **New exam defaults:** tomorrow 08:00–22:00 in `TZ_DEFAULT`, results at the window end, 100 min, +1.5 / −0.4 / 0, grace 10 s, opt-out with no rules (= every active candidate).
36. **Copy** keeps the exact question versions (immutable), sections, order, settings and access rules; the schedule is reset to the defaults and the make-up end date cleared. Newer bank versions are flagged in the editor with "Use latest". **Compose** copies whole sections in the chosen order; a question that appears in two picked sections is kept once.
37. **Make-ups:** the automatic make-up is created when the main exam is published (window = main end → `makeup_until`, same questions and rules, published together; only one per main exam). A manual make-up is a draft copy with a chosen window. Anyone with an attempt on the main exam is excluded.
38. **My Exams** lists upcoming and open exams plus those closed in the last 7 days (results and archive come in Stage 5). An exam that is not enabled for the candidate answers 404, the same as a missing one. The Start button is disabled until the exam room (Stage 4).
39. Access rules may list tags and **candidates only**; the "who can take it" preview counts active candidates by home region.

## CR-01 and Stage 4

40. **Migration style for CR-01:** additive, data-preserving migrations on top of the existing four (the dev database holds demo data). Existing question versions were converted in place: new option ids, `correct_option_id`.
41. **Option ids:** the client may omit ids for new options (server assigns a UUID v7) and give `correctIndex` instead of `correctOptionId`. Editing a question keeps ids stable, so answers and past versions stay meaningful.
42. **Subjects → topics:** topics were created with the same ids as the old subjects, so nothing was copied or lost. Since Stage 2B the topic tree is the only thing the code reads and writes; the `subjects` table survives only so exam templates can name a topic by code (a new subject row still creates a topic with the same id, never the other way round or on update). The old `subject_id` columns are nullable and unused.
43. **`exams.kind` and `parent_exam_id` stay** as the legacy make-up link and are backfilled into `results_release`, `ranking_enabled` and `exclude_parent_participants`. They are removed when the settings UI (Stage 3B) replaces them.
44. **`max_attempts` is 1** (`UNIQUE(exam_id, user_id)` stays). `attempt_no` exists for a later change.
45. **Shuffle flags** (`shuffle_questions`, `shuffle_options`) are stored but not enforced yet; they default off. `attempts.option_orders` is reserved for per-attempt option order.
46. **Forward-only navigation** (`navigation = FORWARD_ONLY`) is enforced in the exam room UI (no Previous, navigator locked behind the current question). The server does not forbid a late edit of an earlier answer; the exam room never offers one.
47. **Exam content is loaded once per attempt** (all questions + options, no answer key, no explanation) and cached in Redis for 15 minutes per exam; each API process also keeps it in memory for 60 s. Questions lock when the window opens, so the cache cannot go stale in a way that matters.
48. **Time is the server's.** Deadline = min(start + duration, window end) + any `extra_minutes`; saves are accepted until deadline + grace (10 s default). The client clock offset is the median of the last 5 `serverNow` samples.
49. **Auto-submit:** a delayed BullMQ job at deadline + grace, a 30 s sweep that catches missed jobs, and lazy finalization on any read. A time-up submit records `submitted_at` = the personal deadline (not "now") and reason `TIMEOUT` (or `WINDOW_CLOSED` when the window end was the limit). The exam room itself submits at 0:00 (inside the grace period); in that case the reason is `MANUAL`.
50. **Answers made while offline past the deadline + grace are rejected** by the server (409 with the final state). The candidate sees the finished screen; this is inherent to a server-side clock.
51. **Image access during an exam:** signed link `?a=<attempt>&e=<expiry>&s=<HMAC>`, bound to the signed-in user, valid until the attempt's deadline + grace + 10 minutes, and only for images that belong to that exam. Staff keep reading images with their session. Signing key: `SIGNING_SECRET`.
52. **Rate limits:** the generic 100 requests/min per session is switched off for the exam-room endpoints only (they are idempotent, bound to one attempt and debounced on the client). Login limits stay.
53. **Argon2** stays at 19 MiB / t=2 / p=1 (OWASP); a per-process gate (`ARGON2_CONCURRENCY`, default 4) queues bursts instead of exhausting memory.
54. **Load-test data** (`lt.0001…`, "LOADTEST exam") is fake and created only by `node dist/loadtest.js seed`; it is never part of the normal seed.

## Stage 5

55. **Scoring is lazy and idempotent.** An attempt is scored the first time anyone needs it (candidate report card, admin table, release job). Scores are a pure function of immutable question versions and saved answers, so scoring early or late gives the same numbers, and nothing is scored on the busy submit path.
56. **Ranking** is _standard competition ranking_ (1-2-2-4): equal scores share a rank and the next rank skips. Scores compare in hundredths. Percentile = share of participants with a strictly lower score. Ranks are computed once when results are released (scheduled: by a 30-second worker tick or by the first candidate who opens a report card; manual: when a Super Admin publishes) and are always `FINAL` until Stage 6 adds provisional rankings for the INTL merge.
57. **Instant exams never get a rank** (make-ups, "instant report card"), whatever `ranking_enabled` says: the group is still changing, so a rank would keep moving. Their average/highest shown on the report card is over everyone who finished so far (cached 60 s).
58. **Release rules** come from the exam settings added in CR-01 (`results_release`, `answer_key_release`, `ranking_enabled`). Make-ups created by the system use `INSTANT_AFTER_SUBMIT`, no ranking, exclude main-exam takers. The settings UI and presets arrive in Stage 3B; until then they are set in the database.
59. **Answer key vs results** are separate: the review page needs the results to be released **and** the answer-key rule to allow it (`WITH_RESULTS`, `AFTER_WINDOW_END`, `NEVER`). Until then the API answers 403 with a code and no score or answer leaves the server.
60. **Manual release** of a ranked exam is refused until the window has ended (otherwise the ranking would be incomplete).
61. **Admin results and exports are Super Admin only** (A8). Designers never see candidate results. The Excel file contains names, usernames, region, times and scores, **no phone numbers**. The admin table shows live ranks even before release (candidates cannot).
62. **PDFs** are printed by headless Chromium in the worker (`PDF_CHROMIUM_PATH`; the Docker image installs Chromium). KaTeX styles and fonts are read from local files and images are embedded, so nothing is fetched from the internet. Excel uses `exceljs`. Export files are kept under `storage/exports/<job id>/`; there is no automatic clean-up yet.
63. **Trend chart** plots score ÷ maximum score (never below 0). The maximum includes section weights.
64. **Section weights** (`exam_sections.weight`, default 1) multiply a section's score before summing; the editor for them arrives with Stage 3B.
65. Candidates get **no PDF** and no practice bank (C5); exports are admin-only.

## Stage 3B (exam modes) and Stage 1B (registration)

66. **Exam types are presets**: a preset only fills in settings (release mode, answer-key rule, ranking, navigation, shuffling, scoring). Every setting stays editable afterwards. "Main exam" = scheduled release without negative marking; "MCQ with negative marking" is the default for a new exam; "MCQ with weighted sections" is the same plus section weights; "Instant report card" and "Make-up" release at once with no rank. The sixth preset of the change request ("practice-style quiz, no window limit") is not built because the reference platform has not confirmed it (see `REFERENCE-EAZM-MODES.md`).
67. **Shuffling** is per attempt and seeded by the attempt id (the same candidate always sees the same order, even after a reload or on another device). It happens in the exam room only; answers are keyed by ids, review and results keep the original order.
68. **Edit locks**: once the window opens, the release mode, navigation, shuffling, scoring and weights are locked; the answer-key rule and the ranking switch stay editable until results are released.
69. **Registration happens on the IR site only.** On INTL the page points to the IR site. Orders and payments are never synced.
70. **A pending account** (`PENDING_PAYMENT`) can sign in, but every route except `/auth/*` and its own registration/payment pages answers 403 `REGISTRATION_PENDING`. The candidate app shows only the payment page.
71. **Quote rules**: price in EUR × stored rate (IRR per EUR), rounded **up** to the rounding step (default 10,000 IRR = 1,000 Toman), valid 30 minutes. An expired quote must be replaced by a new one (new rate), **but a payment made before the quote expired is still accepted** when the proof is sent late. A rejected payment can be resubmitted on the same order.
72. **Exchange rate**: a fresh automatic (Bonbast) rate wins; if it is older than `RATE_MAX_AGE_HOURS` (6) the latest manual rate is used; the admin can pin the manual rate; with no rate at all, card payment is refused ("temporarily unavailable") while the foreign-payment method keeps working. A user request never calls the internet: the rate is read from the database and refreshed by a worker job.
73. **Bonbast API** details (exact URL, request and response layout) are unconfirmed until the key arrives. The provider is configurable (`BONBAST_API_URL`, `BONBAST_UNIT` Toman/IRR) and parses tolerant shapes (`eur1`/`eur2` or nested sell/buy). It never scrapes pages. Until verified with the real key, use the manual rate.
74. **Captcha** is a self-hosted proof of work in the ALTCHA style (signed challenge, expiry, one use, up to 50,000 SHA-256 attempts in the browser). No reCAPTCHA / hCaptcha / Turnstile. Limits: 5 sign-ups per IP and 3 per phone per hour, 30 captcha challenges and 60 availability lookups per minute per IP (all configurable).
75. **National ID** is stored AES-256-GCM encrypted with a separate HMAC for uniqueness; lists show `******1234`; a Super Admin can reveal it (audited, the ID is never written to the audit log). Designers never get it (and the response filter removes any national-ID field). `NATIONAL_ID_KEY` and `NATIONAL_ID_HMAC_KEY` must be backed up separately from the database.
76. **No FINANCE permission flag yet**: payments are Super Admin only. A separate finance role can be added without changes to the data model.
77. **Receipts** are re-encoded images (≤ 5 MB, EXIF stripped) stored as private media: only staff can open them.
78. **Admin-created accounts** keep working as before (`registration_source = ADMIN`, status ACTIVE). They do not yet have fields for national ID/university in the admin form; self-registered users show them (masked) on the user page.

## Stage 6

79. **Sync direction**: IR initiates every call; INTL only answers (works when only IR→abroad is open). Master data flows IR → INTL; attempts/answers INTL → IR; ranks and statistics IR → INTL after each ranking run.
80. **Attempts are pulled by an `updated_at` change feed**, not through the outbox (they are written on every answer); the feed uses a keyset cursor so replays and restarts are safe.
81. **INTL never computes ranks.** It scores its own candidates locally (same pure function, same result) and receives ranks and exam statistics from IR; until then the report card says the rank is pending.
82. **Provisional ranking**: a ranking is final only when a complete pull _started_ at least a minute after the latest end of the exam in any region. With no peer configured (single region) it is always final.
83. **Edit freeze**: while the link is down, any exam that has left DRAFT is read-only on IR (settings, structure, access). This replaces the two-phase "confirmed by INTL" commit of the change request by a simpler rule with the same effect: both sides never differ.
84. **Extensions are per region** and audited; they can only lengthen the window. The results release is moved to the latest end for scheduled-release exams. On INTL a signed ops command applies an extension offline; the operator repeats it on IR afterwards.
85. **Extra time for a candidate** works only where the attempt lives (IR attempts in the panel; INTL attempts through the ops command).
86. **Backups** are AES-256 encrypted dumps (openssl, passphrase outside the server) rather than age/GPG, to need no extra tool on the server. WAL archiving is a later option.
87. **TLS** is terminated by the provider's load balancer or certificates mounted into nginx; the compose file does not enforce it.
88. **Video (Stage 7)** is built; see 98–104.
89. **Topic tree (Stage 2B):** adjacency list `parent_id` plus a materialised `path` of ids ("root/child/…", always ending with the topic's own id, checked by a constraint). Depth is limited to 12 levels (a guard, not a business rule). Sibling names are unique case-insensitively; the same name may exist under different parents.
90. **Moving a topic** rewrites the paths of its whole subtree in one statement and renumbers the new siblings. Questions follow automatically (they point at the topic id). A topic cannot be moved into itself or its own descendants.
91. **Archive vs delete:** a topic can be deleted only when it has no sub-topics, no questions (deleted ones count, history is kept) and no exam sections; otherwise the API answers 409 and the UI offers archive. Archiving hides the topic and everything below it from pickers; existing questions and exam sections keep it, and a question in an archived topic can still be edited. New questions, new sections and new sub-topics cannot target an archived topic. Restoring a topic also restores its ancestors.
92. **Topic filter in the bank** includes the whole subtree; the count next to each node is "this topic and everything below it", questions in the trash are not counted.
93. **Exam sections** link to a topic (`topic_id`, optional) and keep a free title, so a section may belong to no topic. Exam templates may do the same (`subjectCode: null`); the built-in "Mathematics & Physics" section is free-titled.
94. **Report card by topic:** sections are grouped by the top-level topic of their topic; free-titled sections are left out of that view. Scores and counts are sums of the section results, the percentage is correct / answered-or-blank questions.
95. **Default topics** on a fresh database: Reading skills & general knowledge, Logical reasoning, Biology, Chemistry, Mathematics, Physics. They are normal topics (rename, move, archive). Databases that already had the earlier eight subjects keep them; the two combined ones (Logic & General Knowledge, Mathematics & Physics) can simply be archived.
96. **Designers** can read the tree and use it everywhere but cannot change it (Super Admin only), as they could not manage subjects before.
97. **"Remember last topic"** is a per-browser convenience in local storage; it is never sent to the server.
98. **Video access:** a candidate may watch a video only if it is published, ready, and either one of its tags matches the candidate or its exam is enabled for them. A video with neither rule is shown to nobody. Super Admins can preview anything that is ready.
99. **Video storage:** videos stay on the IR server's storage volume only (not synced to INTL, not in the sync outbox); the source file is deleted after a successful conversion, so a re-conversion needs a new upload.
100.  **Renditions:** 720p and 480p, H.264 + AAC, 6 s segments; a smaller source gets only the renditions it can fill (never upscaled). One AES-128 key per video, stored beside the files on the server.
101.  **Tokens:** the playlist token lasts 5 minutes and is bound to video and user; the key endpoint checks the live session on every request. Revoking access takes effect within 5 minutes for segments and at once for new key requests.
102.  **Watermark:** default text `{full_name} · {national_id} · {username}` with the full national ID (client request); masking and template are Super Admin settings; a user without a stored national ID shows "–" instead.
103.  **Upload limit** is 2 GB (`VIDEO_MAX_MB`); nginx accepts 2.2 GB on the one upload route only.
104.  **iPhone:** no custom full screen (the container cannot go full screen on iOS); inline playback keeps the watermark.
105.  **CR-02 landing:** the animated landing lives in the candidate app at `/` (public); a signed-in candidate sees My Exams on the same address. Hero copy is placeholder English that the client may replace.
106.  **Mascot art:** the hero scene, logo and easter eggs use the client's potato photo (`/assets/mascot/potato.webp`, transparent); the vector drawing is only the fallback when the image is missing.
107.  **Easter eggs** are on by default, off in the exam room, the sign-up and payment pages, the forced password change and the whole admin app. Super Admin → Settings has a switch (`ui.easter_eggs_enabled`, shown to the site through `/public/config`).
108.  **Theme:** light = warm paper + yellow→gold, dark = warm near-black + gold (CR-02 §5, supersedes the earlier cool-grey prototype). The choice is saved as `ea-theme` and follows the OS until the user picks one. All colours live in `packages/ui/src/theme.css`.
109.  **Pricing section** shows the live active plans (title and euro price, and, under it, the live Toman amount "≈ N Toman" computed like a real quote); `€ —` until the admin creates plans (or when the API cannot be reached). No invented statistics, testimonials or user counts anywhere.
110.  **Demo deployment (Render):** the showcase accounts share one demo password set in `render.yaml` (demo only, private repository); the four showcase candidates carry obviously fake national IDs so the video watermark shows a full identity.
111.  **Hero (CR-02 v3):** the default hero is the 2.5D island (`components/ui/hero-island.tsx`, layers in `src/assets/hero/island/`): sky plate, far/mid clouds behind the island, the cut-out island with glows, steam and fireflies, near clouds in front, pointer and scroll parallax, cross-fade on theme change. The hero shows only the wordmark, the register button and the nav (no description text, no footnote) — client request. The cinemagraph and single-still options of the kit were not imported; the code-drawn "Study island" remains as a fallback.
112.  **Live EUR rate:** the automatic rate comes from navasan.tech's public rates feed (`RATE_PROVIDER=NAVASAN`, default; no key, the free-market euro price in Toman, stored as Rial). The worker reads it every `RATE_REFRESH_MINUTES`; a request from a user never calls out. If the feed fails or answers nonsense (outside 1,000 to 10,000,000 Toman) the previous reading, then the manual rate, is used. Bonbast stays available (`RATE_PROVIDER=BONBAST` plus its key) and `NONE` means manual only. The feed is an unofficial widget endpoint: if the owner asks for a key or changes the format, only `NavasanProvider` changes.
113.  **Demo plan:** the showcase has one plan, "IMAT Mock Plan", at EUR 30 (client request), and uses the live rate instead of a pinned manual one.

## CR-03 (client feedback, 25–29 November 2026)

114.  **Registration is manual, on Telegram.** The team creates every account. The online sign-up and card payment code stays in place behind the "registration open" switch (off by default). While it is off, `/register` leads to the pricing section. This replaces item 109: no price, euro or Toman amount is shown on the public site unless "Show plan prices" is switched on.
115.  **"See the password" means set a new one.** Passwords are stored only as hashes and cannot be read back. An admin sets a new password and sees it once.
116.  **Negative ratio** for the percentage defaults to the IMAT ratio 0.4 ÷ 1.5 ≈ 0.2667 and can be changed (Site content → Report card rules; the old site used 0.25). It changes the percentage, score out of 20, ranks per subject and tarāz, not the IMAT score.
117.  **Percentage** = (correct − wrong × ratio) ÷ questions × 100; it may be negative. The score out of 20 is that percentage ÷ 5.
118.  **Tarāz** = 5000 + 1000 × z, z being the standard score of the percentage among everybody ranked in the exam (population standard deviation; 5000 when everybody has the same result), rounded.
119.  **Ranks** per subject are by percentage, the total rank by IMAT score; equal results share a rank (1, 2, 2, 4). The total percentage is the average of the subjects weighted by their weight and number of questions.
120.  **Status words:** below 25 % Weak, 25–50 Fair, 50–75 Good, 75 % and above Excellent (editable).
121.  **Persian is the interface only.** Exam questions, answers and numbers stay English, left-to-right, with Latin digits. The admin panel stays English. The Persian font (Vazirmatn) is served by the site itself.
122.  **University tags** are ordinary admin-managed tags; five are created by the migration (Bologna, Milan (Statale), Federico II, Pavia, Turin) until the client sends the final list.
123.  **Live correction** reaches an open exam room within about 15 seconds (the room asks the server; no push channel). An answer whose option was removed is cleared and the candidate is told which question it was.
124.  **Problem reports** can be sent only about an exam the candidate has submitted, at most 20 per hour; Super Admins answer them.
125.  **Preview of site texts** shows unsaved texts at `/preview/site` in the same browser only; nothing is published until "Save".
