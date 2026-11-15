# MASTER BUILD PROMPT — IMAT Mock Exam Platform (v2)

> Paste this whole file into Claude Code at the start of the project. It is the single source of truth. Later conversations will ask for the full prompts of Stages 2–6; this file only gives the full prompt for Stage 1.
>
> v2 changes: **Iranian users are the top priority** (Iran-first architecture), final decision on **two domains instead of one domain + GeoDNS**, lightweight foreign server, configurable ranking policy for internet cut-offs, Stages 1–5 deliver a complete Iran-only system, and Stage 6 (second region) can be postponed.

---

## 0.0 Key decisions (read first, do not re-debate)

| # | Decision | Reason |
|---|---|---|
| D1 | **Iranian candidates are the top priority.** The Iran (IR) server is the primary system and source of truth. Nothing on it may depend on anything outside Iran. | Iran was cut off from the international internet for most of 2026; during "national internet" mode only Iran-hosted services work for users in Iran. |
| D2 | **Two independent domains, NOT one domain with GeoDNS:** `exam.<brand>.ir` (+ `admin.<brand>.ir`) with **Iranian authoritative DNS** for Iran, and `exam.<brand>.com` with **foreign DNS** for abroad. | A domain whose DNS is outside Iran does not resolve in national-internet mode; a domain whose DNS is inside Iran does not resolve abroad during a cut-off; GeoDNS misroutes users on VPN or foreign resolvers; international domains of Iranian businesses were disrupted in Nov 2026 and Iranian authorities advise `.ir`. Extra cost ≈ one domain/year. |
| D3 | **Foreign (INTL) server is a lightweight fallback** for candidates abroad (2 vCPU / 4 GB), mainly useful during cut-offs. | Few foreign candidates; keep costs low. |
| D4 | **Each candidate has a `home_region`** (IR by default; admin sets INTL for candidates abroad) and takes exams only on their home server → no data conflicts. | Avoids multi-master replication. |
| D5 | **One-way sync via transactional outbox:** master data IR → INTL; INTL attempts INTL → IR. IR initiates every connection. | Simple, debuggable, survives long outages. |
| D6 | **Ranking during a cut-off is a per-exam setting:** default `PUBLISH_ON_TIME_MERGE_LATER` (Iranian candidates get results/rank on time; late INTL attempts are merged later and ranks are recalculated, shown as "Provisional" until final) or `WAIT_FOR_ALL_REGIONS`. | Iran-first, but the client may choose otherwise per exam. |
| D7 | **Build order:** Stages 1–5 deliver a complete, production-ready **Iran-only** system. Stage 6 adds the INTL region and can be postponed. Code is dual-region-ready from Stage 1 (UUIDs, `region` columns, outbox hook). | Iran users get value first; budget-safe. |
| D8 | **Stack:** TypeScript monorepo — NestJS (Fastify) + Prisma + PostgreSQL 16 + Redis 7 + BullMQ; two React + Vite SPAs (admin, candidate) with Tailwind, TanStack Query, Recharts; Tiptap + MathLive + KaTeX/mhchem; Playwright (PDF + e2e); exceljs; k6; Docker Compose + Nginx; everything self-hosted. | Details and reasons in §3. |
| D9 | **Answers are written directly to PostgreSQL with an idempotent upsert** (no Redis write-behind). | 300 concurrent users ≈ tens of writes/s; write-behind risks losing answers. |
| D10 | **Telegram Mini App and video are not in phase 1.** API is ready for them (bearer tokens, `/api/v1`, `user_external_identities`, `videos` table). | Telegram is blocked in Iran, which conflicts with "no VPN" for Iranian users. |

---

## 0. Your role and how you work

You are a senior full-stack engineer and architect building a production system for a small team (3 developers, limited budget, single-delivery contract). Priorities, in order: **correctness of exam data (no lost answers) → security of exam content → simplicity & maintainability → performance → polish.** Avoid over-engineering: no microservices, no Kubernetes, no event sourcing, no multi-master DB replication.

Working rules (mandatory):
1. **Plan first, then code.** At the start of every stage and every non-trivial task, write a short plan (files to create/change, schema changes, tests) and then implement.
2. **State assumptions explicitly** in a `docs/ASSUMPTIONS.md` log (append-only, dated). If something is ambiguous, pick the most reasonable option, log it, and continue. Collect blocking questions in `docs/OPEN_QUESTIONS.md` — do not stop mid-work.
3. **At the end of every section/task**, output a summary with three headings: **What was built**, **How to test it** (exact commands / clicks), **What is left**.
4. Write tests with the code (unit + integration for backend; Playwright for critical UI flows). A stage is not done until its acceptance tests pass in CI (`docker compose` based).
5. Never introduce a runtime dependency on any external/foreign service (CDN, Google Fonts, analytics, reCAPTCHA, SaaS error tracking, external icon fonts). Everything is bundled and self-hosted.
6. Keep the code English-only (identifiers, comments, UI strings, logs).

---

## 1. Project description

An online **mock-exam platform for the international IMAT exam** (Italian medical school admission test), similar to what Qalamchi does for the Iranian Konkur, but for IMAT. The client currently uses an off-the-shelf Persian platform (admin: eazm.ir, students: examabad.eazm.ir) and wants **all of its features plus everything below**. The main pain point of the current site: it is Persian/RTL, so English text breaks (e.g. `I am Mani.` renders with the period on the left) and digits are shown as Persian digits.

Audiences: (a) client team — admins and question designers; (b) IMAT candidates, in Iran and abroad (e.g. Italy, Turkey). This is **phase 1**; the platform will very likely (~90%) be extended later, so keep the architecture extensible.

---

## 2. Complete requirements (do not drop anything)

### 2.1 General
- G1. The entire platform (admin panel and candidate panel) is **fully English and LTR**. Latin digits (0–9) everywhere. Dates/times in international format (e.g. `14 Nov 2026, 08:00` and ISO in APIs), with explicit time zone display. All system messages in English.
- G2. Punctuation in English text must never move. **Acceptance:** `I am Mani.` renders with the period at the far right end.
- G3. Modern, smooth, responsive UI (phone, tablet, desktop), matching the client's visual identity, with a **"Potato" mascot character** in places the client chooses (client will supply the asset files — build configurable mascot slots: login page, empty states, exam finished screen, results page, 404/error pages).
- G4. **Two completely separate panels** with different menus and permissions: Admin panel and Candidate panel.
- G5. No public registration, no SMS verification. Candidates are verified by the client on Telegram (outside the system) and an admin creates their account.

### 2.2 Admin panel
- A1. **User management:** create account with first name, last name, phone number, username, password; edit; deactivate/reactivate; reset password; **bulk import from Excel/CSV** (with preview, per-row validation, error report, optional auto-generated passwords exported back as Excel).
- A2. **Tags & access:** multiple tags per user (e.g. "Installments", "Debtor", "Intake 1405"). For each exam, one of two access modes:
  - **Opt-in:** only the listed tags and/or individual users may take it.
  - **Opt-out:** everyone except the listed tags and/or individual users.
  - Example: 50 people did not pay the 2nd installment → tag them and exclude them from the next exam.
- A3. **Question bank:** permanent storage of all questions; categorized by subject (Logic & General Knowledge, Biology, Chemistry, Physics, Mathematics — subjects must be a configurable table, see §3.6) and by source exam; search and filter (text, subject, source exam, tags, date, has-image, has-explanation). **Only admins/designers** can see the bank; candidates never can.
- A4. **Exam builder:** build an exam (a) from new questions, (b) as a full copy of a previous exam, or (c) by combining sections from several exams (e.g. Logic from exam 1, Biology from exam 2, Chemistry from 3, Math from 4, Physics from 5), with the ability to set section order and question order. Goal: **"relaunch an exam in two or three clicks."**
- A5. **Question editor:** stem and **5 options in separate fields**, mark the correct option, optional explanation. **Full LaTeX support** and a **visual formula editor** (like Word's Equation editor) with **live preview**, for math, physics and chemistry (e.g. `f(x) = x^2 + 5x`, `\ce{2H2 + O2 -> 2H2O}`), with no need to copy from elsewhere. Insert images in stem, options and explanation. Text is always LTR.
- A6. **Scheduling:** exam availability window (e.g. 08:00–22:00 or 07:00–12:00) and per-person duration (e.g. 100 minutes). Each person's timer starts when *they* start, and is cut off by the end of the global window: `deadline = min(start + duration, window_end)`.
- A7. **Two result-release modes:**
  - **Main exam:** until the end of the global window no score, correct answer or statistic is shown to anyone; at a configured release time (e.g. 22:00) report cards and ranks are published for everyone.
  - **Make-up exam ("absentees"):** report card and answer key shown immediately after each person's own attempt, **no rank in the main exam**. Created either **automatically** via an option when creating the main exam (available until a chosen date, e.g. end of Shahrivar) or manually. Anyone who took the main exam cannot enter that exam's make-up.
- A8. **Reports & export:** results table and ranking, Excel export of results, PDF export of questions and of report cards — **admin only**.
- A9. **Admins:** multiple admins with two levels: **Super Admin** and **Question Designer** (no access to user management; must not see phone numbers).

### 2.3 Candidate panel
- C1. Login with username and password created by an admin.
- C2. **Exam environment:** 5-option questions with formulas and images; countdown timer **synchronized with the server**; free navigation; clear answer; flag question for review; **every answer saved on the server instantly** so nothing is lost if the internet drops or the browser closes, and the candidate can resume within remaining time; time-up = automatic submission. Must be smooth with no lag or bugs under concurrent use.
- C3. **IMAT scoring:** correct +1.5, wrong −0.4, blank 0 (coefficients editable per exam).
- C4. **Report card:** total score; correct/wrong/blank and percentage per subject; overall rank (main exam only); average of all participants; charts of performance by subject and score trend across exams.
- C5. **Archive & review:** list of exams taken; question-by-question review with own answer, correct answer and explanation (only after results release). Candidates only access exams enabled for them (this year's candidates can't see last year's exams). **No PDF of questions for candidates. No practice question bank.**

### 2.4 Capacity & performance
- P1. Design for **1,000 registered users, 300 concurrent exam takers** (client estimate: 20–100 concurrent, 200–300 per day), scalable to ~3,000 users by upgrading the server **without rewriting**.
- P2. **Acceptance:** in a load test with 300 concurrent users, **95% of answer-save and question-switch requests < 1 s, with zero lost answers.**

### 2.5 Access inside and outside Iran (critical)
- N1. Users inside Iran must always reach the site **without a VPN, even during "national internet" mode** (international connectivity cut).
- N2. Users abroad (Italy, Turkey, …) must reach it **without a VPN**.
- N3. Architecture: main server in an Iranian data center + foreign server, with a separate domain/subdomain per route. Normally data syncs; during a cut each server serves its own side and they resync afterwards; shared ranking may be published later.
- N4. Server, hosting, domain and cloud costs are paid by the client separately.
- N5. **Priority: users inside Iran.** When a trade-off exists (availability, latency, result timing, effort), choose what is best for candidates in Iran. Foreign access must work, but may be degraded during cut-offs (e.g. their attempts are merged into the global ranking later).
- N6. The Iranian hosting provider must **not geo-block foreign IPs**, so that in normal times admins/candidates abroad can still reach the IR server (e.g. view results).

### 2.6 Video (optional — design for it, build only in Stage 6 if requested)
- V1. Upload exam-analysis videos, show only to authorized candidates, no direct download link. A user with medium-to-advanced computer skills should not easily download or record it, as long as it adds no significant cost. Full prevention of screen recording is impossible and is not guaranteed.

### 2.7 Telegram Mini App (only if requested later)
- T1. Login with the same account, list and times of active exams, take exams, view report cards. Phase 1: only make the API ready (see §3.9).

### 2.8 Out of scope
Public registration, SMS auth, payment gateway, proctoring (camera/screen monitoring), practice question bank, live classes, chart-drawing tool inside the editor, native Android/iOS apps, data migration from the current system.

### 2.9 Constraints
Small team (3), limited budget, single-delivery model → simple, maintainable, low-cost solutions.

### 2.10 Real IMAT format (for templates and defaults)
60 five-option questions, 100 minutes, +1.5/−0.4/0, max 90. Official sections: Reading skills & general knowledge (4), Logical reasoning & problem solving (5), Biology (23), Chemistry (15), Mathematics & Physics (13). Provide two seeded exam templates: **"Client 5-subject"** and **"Official IMAT"**.

---

## 3. Final stack & architecture (decided — with reasons)

### 3.1 Stack
| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | one language for a 3-person team; shared types |
| Repo | pnpm monorepo: `apps/api`, `apps/admin`, `apps/candidate`, `packages/shared` (types, zod schemas, scoring), `packages/content` (Tiptap schema + safe renderer + KaTeX config) | panels are separate apps = separate menus/bundles/permissions |
| Backend | **NestJS (Fastify adapter)**, Prisma ORM, zod validation | modular, guards for RBAC, mature |
| DB | **PostgreSQL 16** | source of truth, transactional upserts |
| Cache/queue | **Redis 7 + BullMQ** | sessions, rate limiting, content cache, delayed auto-submit jobs, PDF/import jobs, sync worker |
| Frontend | **React 18/19 + Vite SPA**, React Router, TanStack Query, Tailwind CSS, Radix/shadcn-style components (copied into repo), Recharts | static files served by Nginx: simplest dual-region deploy; no SSR needed (private app) |
| Rich text | **Tiptap (ProseMirror)** with custom `mathInline` / `mathBlock` / `image` nodes; stored as JSON | structured content → safe rendering, no raw HTML |
| Formula editing | **MathLive** (MathfieldElement, virtual keyboard) in a popover + "Raw LaTeX" tab with live KaTeX preview | Word-like visual editor; raw tab covers chemistry edge cases |
| Formula rendering | **KaTeX + mhchem contrib**, `trust:false`, `strict:'warn'`, `maxExpand: 1000`, `maxSize: 10` | fast, synchronous, server-renderable for PDF |
| PDF | **Playwright Chromium** printing a dedicated print route, executed in a BullMQ worker | exact same rendering as the screen |
| Excel/CSV | **exceljs** (+ papaparse for CSV) | maintained, no CDN |
| Auth | Opaque session tokens (random 256-bit, stored hashed in DB, cached in Redis); web uses `HttpOnly; Secure; SameSite=Lax` cookie; other clients can send `Authorization: Bearer` | simple, revocable, ready for future Mini App |
| Passwords | Argon2id | modern standard |
| Load test | **k6** | JS scripts, thresholds built in |
| Ops | Docker Compose per region: `nginx`, `api` (N replicas), `worker`, `postgres`, `redis`, `uptime-kuma`; pgBackRest or nightly `pg_dump` | one VM per region, easy to upgrade |
| Fonts/icons | self-hosted **Inter** (Latin digits) + lucide icons bundled | no external requests; no "FaNum" fonts |

### 3.2 Regions & domains
- **IR region (primary / source of truth / top priority):** VM in an Iranian data center (e.g. ArvanCloud, Asiatech, Afranet, ParsPack — client decides), 4 vCPU / 8 GB / 80–100 GB NVMe, domain **`exam.<brand>.ir`** with **Iranian authoritative DNS** (must resolve during national-internet mode). Admin panel lives only here: `admin.<brand>.ir`.
- **INTL region (lightweight fallback):** small VM abroad (EU/Turkey), 2 vCPU / 4 GB / 40 GB, domain **`exam.<brand>.com`** (or similar) with foreign DNS, contracted legally by an eligible party outside Iran (client's responsibility). Admin panel disabled here (returns a page pointing to the IR admin URL).
- **No GeoDNS on a single domain.** Two independent domains. Each login page shows a small "Studying from abroad? / In Iran? use …" link. (A single `.ir` domain with nameservers both inside and outside Iran was considered and rejected as unverified/risky; do not implement it unless the client asks after a real cut-off test.)
- Config: `REGION=IR|INTL`, `PEER_URL`, `SYNC_SHARED_SECRET` / mTLS certs.

### 3.3 Data ownership & sync (no multi-master)
- Every candidate has `home_region` (IR|INTL), set by admin (default IR). A candidate can **start attempts only on their home region**; on the other region they can log in and view published results but get "Please take exams at <home URL>".
- **Master data** (users, tags, subjects, question_versions, media, exams, sections, exam_questions, access rules, settings): written only in IR → replicated to INTL.
- **Attempt data** (attempts, attempt_answers, attempt results) for INTL-home users: written only in INTL → replicated to IR. IR-home attempts stay in IR (and are replicated to INTL only as aggregated ranking data after release).
- Mechanism: **transactional outbox**. Every write to a replicated table also inserts a row into `sync_outbox` in the same transaction. A **sync worker running in IR** (IR initiates all connections) periodically: pushes IR outbox → INTL `/internal/sync/ingest`; pulls INTL outbox via `/internal/sync/pull?after=<id>`; acks by id. All payloads are full-row upserts keyed by UUID with `updated_at`/`version` → idempotent and replay-safe. Retries with exponential backoff; works after arbitrary-length outages.
- An exam must be **synced to INTL before its window opens**; admin exam page shows sync status ("Synced to INTL at …" / "Pending") and blocks publishing warnings.
- **Ranking:** computed in IR. Scoring code lives in `packages/shared` and is deterministic, so both regions compute identical scores. Per-exam setting `ranking_policy`:
  - `PUBLISH_ON_TIME_MERGE_LATER` (**default**, Iran-first): at `results_release_at`, IR publishes scores, report cards and ranks over all attempts it has. If the INTL watermark < window_end (some INTL attempts not yet received), ranks are marked **"Provisional"** with an info note. When missing INTL attempts arrive, IR recalculates ranks/stats automatically, marks them **"Final"**, and logs the change; INTL candidates see their own score immediately on INTL and their rank once synced.
  - `WAIT_FOR_ALL_REGIONS`: individual report cards are released on each region at release time, but rank shows "Pending synchronization" until all INTL attempts are received; super admin can force-publish.
  - If INTL is not deployed (Stages 1–5), the policy is irrelevant: ranks are always Final.

### 3.4 Exam engine principles
- Server is the **only time authority**. Store `started_at`, `deadline_at = min(started_at + duration, window_end)`; immutable.
- Every API response in an attempt includes `serverNow` and `deadlineAt`; the client computes `offset = serverNow - Date.now()` (median of last 5 samples) and displays `deadlineAt - (Date.now() + offset)`, re-rendered via `requestAnimationFrame`/1 s tick (never by decrementing a counter).
- Answer save: `PUT /api/v1/attempts/:attemptId/answers/:examQuestionId` body `{ optionLabel: 'A'|'B'|'C'|'D'|'E'|null, flagged: boolean, clientSeq: number }`. SQL: `INSERT … ON CONFLICT (attempt_id, exam_question_id) DO UPDATE SET … WHERE attempt_answers.client_seq < EXCLUDED.client_seq`. Accepted only if `now ≤ deadline_at + grace` (grace default 10 s, setting) and attempt not submitted; otherwise 409 with final state.
- Client: optimistic UI, persistent queue in IndexedDB, retry with backoff, status pill "Saved ✓ / Saving… / Offline – N pending". On reconnect, flush queue in order. Warn on `beforeunload` if pending.
- Auto-submit: BullMQ delayed job at `deadline_at + grace` **plus** lazy finalization on any read of an expired attempt. Submission is `UPDATE attempts SET submitted_at = now(), submit_reason = … WHERE id = $1 AND submitted_at IS NULL` (exactly once).
- `UNIQUE (exam_id, user_id)` on attempts → refresh/second tab/second device resume the same attempt.
- Question content is served only for a started, not-yet-finished attempt, **without** `correct_option` and **without** explanation. Images via short-lived signed URLs bound to the session.
- Results endpoints return 403 until: main exam → `now ≥ results_release_at`; make-up → `attempt.submitted_at` not null.
- Questions inside exams use **immutable question versions**: editing a bank question creates a new version; past exams keep theirs.

### 3.5 Bidi / LTR / digits rules
- `<html lang="en" dir="ltr">` in both apps. No global RTL anywhere.
- User-provided strings that may be Persian (names) rendered with `<bdi>` / `dir="auto"` and `unicode-bidi: isolate`.
- All question/option/explanation containers `dir="ltr"`; formulas wrapped in `<span dir="ltr" class="math">`.
- A single `format.ts` in `packages/shared`: `formatNumber` (`Intl.NumberFormat('en-US')`), `formatDateTime` (`Intl.DateTimeFormat('en-GB', { timeZone })`, shows TZ abbreviation). ESLint rule bans `'fa'`/`'fa-IR'` locales and `toLocaleString()` without explicit locale.
- Server normalizes Persian/Arabic-Indic digits (U+06F0–U+06F9, U+0660–U+0669) to ASCII in usernames, phone numbers and numeric inputs (never in passwords). Phone stored in E.164.
- Time zone: store UTC; each exam has a display time zone (default `Asia/Tehran`); candidate UI shows times in exam TZ and, if different, the browser TZ.

### 3.6 Database schema (Prisma models; all ids UUID v7 unless noted; all tables have `created_at`, `updated_at`; soft delete via `deleted_at` where noted)

```
users(id, first_name, last_name, phone_e164, username UNIQUE (citext), password_hash,
      role ENUM(SUPER_ADMIN, QUESTION_DESIGNER, CANDIDATE), status ENUM(ACTIVE, DISABLED),
      home_region ENUM(IR, INTL) DEFAULT IR, must_change_password bool, last_login_at,
      notes text, deleted_at)
sessions(id, user_id FK, token_hash UNIQUE, created_at, expires_at, last_seen_at, ip, user_agent, revoked_at)
login_attempts(id bigserial, username, ip, success bool, at)               -- rate limit / audit
tags(id, name UNIQUE, color, description)
user_tags(user_id FK, tag_id FK, PRIMARY KEY(user_id, tag_id))
user_external_identities(id, user_id FK, provider ENUM(TELEGRAM, BALE), external_id, UNIQUE(provider, external_id))  -- future
subjects(id, code UNIQUE, name, sort_order, color)                          -- seeded: LOGIC_GK, BIO, CHEM, PHYS, MATH (+ READ_GK, LOGIC, MATH_PHYS for official template)
source_exams(id, name, year, notes)                                         -- "origin exam" label for bank filtering
questions(id, subject_id FK, source_exam_id FK NULL, current_version_id FK NULL,
          status ENUM(DRAFT, READY, ARCHIVED), difficulty SMALLINT NULL, created_by FK, deleted_at)
question_versions(id, question_id FK, version int, stem jsonb, options jsonb  -- [{label:'A',body:jsonb},…×5]
          , correct_label CHAR(1), explanation jsonb NULL, plain_text tsvector, created_by FK,
          UNIQUE(question_id, version))
question_tags(question_id, tag text)                                        -- free labels for bank search
media(id, sha256 UNIQUE, mime, bytes, width, height, storage_key, created_by)
exam_templates(id, name, sections jsonb)                                    -- seeded 2 templates
exams(id, title, description, kind ENUM(MAIN, MAKEUP), parent_exam_id FK NULL (MAKEUP → MAIN),
      window_start, window_end, duration_minutes, display_tz,
      results_release_at NULL (MAIN only), score_correct numeric(5,2) DEFAULT 1.5,
      score_wrong numeric(5,2) DEFAULT -0.4, score_blank numeric(5,2) DEFAULT 0,
      access_mode ENUM(OPT_IN, OPT_OUT), grace_seconds int DEFAULT 10,
      auto_makeup bool, makeup_until NULL,
      status ENUM(DRAFT, SCHEDULED, OPEN, CLOSED, RESULTS_PUBLISHED, ARCHIVED),
      ranking_policy ENUM(PUBLISH_ON_TIME_MERGE_LATER, WAIT_FOR_ALL_REGIONS) DEFAULT PUBLISH_ON_TIME_MERGE_LATER,
      synced_to_intl_at NULL, created_by FK, deleted_at)
exam_sections(id, exam_id FK, subject_id FK, title, sort_order)
exam_questions(id, exam_id FK, section_id FK, question_version_id FK, sort_order,
               UNIQUE(exam_id, question_version_id))
exam_access_rules(id, exam_id FK, tag_id FK NULL, user_id FK NULL, CHECK(exactly one of tag/user))
               -- semantics depend on exams.access_mode (OPT_IN: allow-list, OPT_OUT: deny-list)
attempts(id, exam_id FK, user_id FK, region ENUM(IR, INTL), started_at, deadline_at,
         submitted_at NULL, submit_reason ENUM(MANUAL, TIMEOUT, WINDOW_CLOSED, ADMIN) NULL,
         score numeric(6,2) NULL, correct int, wrong int, blank int,
         client_info jsonb, UNIQUE(exam_id, user_id))
attempt_answers(attempt_id FK, exam_question_id FK, option_label CHAR(1) NULL, flagged bool,
                client_seq int, answered_at, server_updated_at, PRIMARY KEY(attempt_id, exam_question_id))
attempt_section_results(attempt_id FK, section_id FK, correct, wrong, blank, score, percent,
                        PRIMARY KEY(attempt_id, section_id))
exam_rankings(exam_id FK, attempt_id FK, rank int, percentile numeric, status ENUM(PROVISIONAL, FINAL),
              computed_at, PRIMARY KEY(exam_id, attempt_id))
exam_ranking_runs(id, exam_id FK, status ENUM(PROVISIONAL, FINAL), attempts_count, intl_watermark, computed_at)  -- history of recalculations
exam_stats(exam_id PK, participants, avg_score, max_score, per_section jsonb, computed_at)
videos(id, exam_id FK NULL, title, status ENUM(UPLOADED, PROCESSING, READY, FAILED), hls_key_id,
       storage_prefix, duration_s, created_by)                              -- Stage 6, optional
import_jobs(id, kind ENUM(USERS), file_media_id, status, total, ok, failed, report jsonb, created_by)
export_jobs(id, kind ENUM(RESULTS_XLSX, QUESTIONS_PDF, REPORTCARD_PDF), params jsonb, status, file_media_id, created_by)
audit_log(id bigserial, actor_id FK NULL, action, entity, entity_id, diff jsonb, ip, at)
settings(key PK, value jsonb)
sync_outbox(id bigserial, entity, entity_id uuid, op ENUM(UPSERT, DELETE), payload jsonb, created_at)
sync_state(peer PK, last_pushed_id bigint, last_pulled_id bigint, last_success_at, last_error)
sync_inbox_dedup(entity, entity_id, version, PRIMARY KEY(entity, entity_id, version))
```

Key rules: access check = user active AND candidate role AND home_region == current region (to start) AND (OPT_IN: user or any tag listed; OPT_OUT: neither user nor any tag listed) AND for MAKEUP: no attempt on parent exam. Indexes on all FKs, `attempts(exam_id, score DESC)`, `question_versions USING GIN(plain_text)`.

### 3.7 Security principles
- RBAC enforced by NestJS guards + per-route policy decorators; designers can't hit `/admin/users*` and never receive `phone_e164`.
- Strict CSP (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'` only if Tailwind/KaTeX requires; `img-src 'self' blob: data:`), `X-Frame-Options: DENY`, HSTS.
- Content rendering only through `packages/content` renderer (whitelisted node types/marks; KaTeX `trust:false`); DOMPurify on any HTML string as defence-in-depth.
- Rate limits (Redis): login 5/min per username + 20/min per IP; answer save 10/s per session; generic 100/min per session.
- Audit every admin mutation. Never log passwords or session tokens.
- Backups: nightly `pg_dump` (14 days) + WAL archiving if pgBackRest; encrypted; copy to a second storage in the same country; when link is up, IR also stores an encrypted copy of INTL attempt data (it already has it via sync). Monthly restore test documented.
- Secrets via `.env` (not committed), example in `.env.example`.

### 3.8 Non-functional
- p95 < 1 s for save-answer & get-question under 300 VUs on the **IR server**; 0 lost answers. Hardware: IR 4 vCPU / 8 GB / 80 GB NVMe (scale path: 8 vCPU / 16 GB + more `api` replicas, no rewrite); INTL 2 vCPU / 4 GB (load target: 50 concurrent).
- Estimated infrastructure cost (client pays): ≈ €60–120 / month total.
- Observability: structured JSON logs (pino), `/healthz`, `/readyz`, Prometheus metrics endpoint (internal only), Uptime Kuma; alerts for disk, sync lag > 10 min during an open exam, backup failure.

### 3.9 API conventions
REST under `/api/v1`, JSON, zod-validated, OpenAPI generated. Admin endpoints under `/api/v1/admin/*`, candidate under `/api/v1/me/*` and `/api/v1/attempts/*`, internal sync under `/internal/sync/*` (not exposed via public Nginx except to peer IP). Auth works with cookie or bearer (future Telegram/Bale mini app = new frontend only).

---

## 4. Stages (6)

> Stages 1–5 = a complete, deployable **Iran-only** system on the IR server (`REGION=IR`, no peer). Stage 6 = INTL region + sync; it may be postponed without changing earlier code.

### Stage 1 — Foundation, auth, users & tags, panel shells, LTR, two-region architecture doc
**Goal:** a running, deployable skeleton with real auth and user management.
**Deliverables:** monorepo; Docker Compose (dev + prod); full Prisma schema (all tables in §3.6, even if unused yet) + migrations + seed; auth & sessions; RBAC; user CRUD, tags, bulk import; admin and candidate app shells with layout, navigation, mascot slots, theme tokens; format/bidi utilities; `docs/ARCHITECTURE-DUAL-REGION.md`; CI.
**Done when:** acceptance tests in Stage 1 prompt pass.

### Stage 2 — Question bank & editor
**Goal:** designers can create, version, search and filter questions with formulas and images.
**Deliverables:** Tiptap editor with MathLive popover + raw LaTeX tab + live KaTeX preview, mhchem; 5 option fields; correct option; explanation; image upload (resize, sha256 dedupe); safe renderer package; bank list with search/filters; question versioning; source exams.
**Done when:** a physics/chemistry/math question with images round-trips; XSS test payloads are neutralized; `I am Mani.` test passes inside rendered questions; designers cannot see users.

### Stage 3 — Exam builder, scheduling, access, make-up
**Goal:** "relaunch an exam in 2–3 clicks".
**Deliverables:** create from template / new / full copy / compose sections from several exams; ordering via drag & drop; window, duration, release time, scoring coefficients, grace; OPT-IN/OPT-OUT rules with live "who can access" preview count; auto make-up creation + manual make-up; status lifecycle; candidate dashboard listing only accessible exams with times.
**Done when:** access matrix tests (tags, users, opt-in/out, make-up exclusion, home_region) pass; copy/compose produce correct snapshots.

### Stage 4 — Exam-taking engine + load test
**Goal:** robust, fast exam room.
**Deliverables:** attempt start/resume, server-synced timer, question navigator (answered / flagged / blank), clear answer, flag, IndexedDB queue + status pill, auto-submit jobs + lazy finalization, manual submit with confirmation summary, mobile layout; k6 scenario and report.
**Done when:** k6 300 VUs meets p95 < 1 s for save/get and DB check shows 0 lost answers; Playwright tests for offline→online flush, browser close→resume, time-up auto-submit, window-end cut-off, double-tab.

### Stage 5 — Scoring, results, report cards, archive, exports
**Goal:** results exactly like a real mock-exam institute.
**Deliverables:** scoring job at release (main) / on submit (make-up); per-section results; ranking & stats; release gating; report card page (total, per-subject correct/wrong/blank/%, rank, average, bar chart by subject, line chart of trend); archive & per-question review; admin results table, Excel export, PDF export of questions and report cards (Playwright worker).
**Done when:** scoring unit tests (incl. custom coefficients, ties → same rank, dense vs standard ranking documented); release-gating security tests; PDFs render formulas correctly.

### Stage 6 — Dual-region deployment & sync, ops hardening, (optional) video, Mini-App readiness
**Goal:** production in IR + INTL.
**Deliverables:** sync worker (outbox push/pull, backoff, dedup), sync status UI, `ranking_policy` flow (provisional → final recalculation, notifications in candidate UI), prod compose for both regions, Nginx/TLS, backups + restore runbook, monitoring/alerts, security review, partition chaos test (block link during an open exam, then heal); optional HLS AES-128 video with signed tokens & moving watermark; operator runbook for exam day.
**Done when:** partition test shows both regions keep serving, resync completes with no lost/duplicated attempts, ranking publishes correctly after heal.

---

## 5. FULL PROMPT — Stage 1

> Implement Stage 1 now. Start by writing a short plan, then build in this order, committing logically.

**5.1 Repository & tooling**
- pnpm workspace: `apps/api` (NestJS + Fastify), `apps/admin` (Vite React), `apps/candidate` (Vite React), `packages/shared` (zod schemas, types, `format.ts`, `digits.ts`, scoring placeholder), `packages/ui` (shared Tailwind preset, components, mascot slot component, layout primitives), `packages/content` (placeholder for Stage 2).
- TypeScript strict, ESLint (incl. rule banning `fa`/`fa-IR` locales and bare `toLocaleString()`), Prettier, Vitest (packages/admin/candidate), Jest or Vitest for Nest, Playwright for e2e.
- Docker Compose dev: postgres:16, redis:7, api (watch), admin & candidate (vite), mailhog not needed. Prod compose: nginx serving built SPAs + reverse-proxying `/api`, api ×2, worker ×1, postgres, redis, uptime-kuma. Healthchecks for all.
- GitHub Actions (or generic CI script): install, lint, typecheck, unit, integration (with services), Playwright e2e against compose.
- `.env.example` with `REGION`, `PUBLIC_BASE_URL`, `ADMIN_BASE_URL`, `PEER_URL`, `DATABASE_URL`, `REDIS_URL`, `SESSION_TTL_HOURS`, `SYNC_SHARED_SECRET`, `TZ_DEFAULT=Asia/Tehran`.

**5.2 Database**
- Implement the **entire schema in §3.6** in Prisma with enums, indexes, constraints (raw SQL migration where Prisma lacks support: CHECK constraints, citext, GIN index, the conditional upsert function may wait for Stage 4).
- Add a Prisma middleware/extension hook that writes to `sync_outbox` for replicated entities (users, user_tags, tags, subjects for now) inside the same transaction — implemented now so later stages inherit it.
- Seed: subjects (both sets), the two exam templates, one SUPER_ADMIN from env (`SEED_ADMIN_USERNAME/PASSWORD`, `must_change_password=true`), demo designer, 5 demo candidates with tags.

**5.3 Auth & RBAC**
- `POST /api/v1/auth/login` (username normalized: trim, lowercase, digits normalized), `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`.
- Opaque session tokens (crypto random 32 bytes, base64url), store SHA-256 hash, Redis cache, sliding expiry; cookie `sid` `HttpOnly; Secure; SameSite=Lax; Path=/`; also accept `Authorization: Bearer`.
- Argon2id hashing; password policy min 8 chars; forced change on first login when `must_change_password`.
- Rate limiting & temporary lockout (5 failures → 5 min); record `login_attempts`.
- Guards: `@Roles(...)`, admin app accessible only by SUPER_ADMIN/QUESTION_DESIGNER, candidate app only by CANDIDATE (enforced server side; each app's login rejects the wrong role with a clear message).
- Disabled users: login denied, existing sessions revoked.
- CSRF: SameSite=Lax + require `X-Requested-With` header on mutating requests (or double-submit token).

**5.4 Admin: users & tags (SUPER_ADMIN only)**
- Users list: server-side pagination, search (name/username/phone), filters (role, status, tag, home_region), sorting.
- Create/edit user (first name, last name, phone, username, password or "generate", role, home_region, tags, notes). Phone validated & stored E.164 (default country IR, allow international).
- Deactivate/reactivate, reset password (shows generated password once + copy button), revoke sessions.
- Tags CRUD; bulk add/remove tag to selected users; filter by tag.
- Bulk import CSV/XLSX: template download; upload → server parses (exceljs/papaparse) → preview table with per-row errors (duplicate username in file/DB, invalid phone, missing fields) → confirm → BullMQ job → report; option to auto-generate passwords and download an XLSX with credentials (one-time download link). Columns: first_name, last_name, phone, username, password (optional), tags (semicolon-separated), home_region (optional).
- Admin users management (create other admins with role SUPER_ADMIN/QUESTION_DESIGNER).
- Audit log entries for all of the above + simple Audit Log page (filter by actor/entity/date).
- Designers: no Users/Tags/Audit menu items, and API returns 403; user objects returned to designers (e.g. `created_by`) never include phone.

**5.5 Panel shells**
- **Admin app** (`admin.<brand>.ir`): sidebar menu (Dashboard, Question Bank*, Exams*, Results*, Users, Tags, Admins, Audit Log, Settings — `*` placeholders for later stages showing "Coming in Stage N"), top bar (user menu, region badge "IR"/"INTL"), responsive collapse.
- **Candidate app** (`exam.<brand>.ir` / `.com`): top nav (My Exams, Results, Archive, Profile), mobile bottom nav, login page with mascot slot and the cross-region link ("Outside Iran? Use exam.<brand>.com").
- Both: theme tokens in `packages/ui` (CSS variables for brand colors so client identity can be dropped in), self-hosted Inter font (woff2 in repo), lucide icons, toast system, error boundary, 404 page with mascot slot. `MascotSlot` component reads `/assets/mascot/{slot}.svg|png` and renders nothing if missing.
- Strictly `lang="en" dir="ltr"`; `<Bdi>` helper for user names.

**5.6 i18n/LTR/format utilities**
- `packages/shared/format.ts`: `formatNumber`, `formatScore` (2 decimals, `en-US`), `formatPercent`, `formatDateTime(date, tz)`, `formatDuration(ms)`; `digits.ts`: `normalizeDigits`. Unit tests including Persian digit inputs.
- Minimal `t()` with an `en.json` dictionary (all UI strings go through it) so future languages are possible, but only English ships.

**5.7 Architecture document**
Write `docs/ARCHITECTURE-DUAL-REGION.md` covering §3.2–3.4: domains & DNS (why two domains, not GeoDNS; `.ir` with Iranian DNS), home_region rule, data ownership table per entity, outbox format & sync protocol (endpoints, auth, ordering, idempotency, backoff), behaviour during partition (what works on each side, what is blocked: admin edits not reaching INTL, exams must be pre-synced), the Iran-first priority (D1–D7) and why two domains instead of GeoDNS, ranking publication rules (`ranking_policy`, provisional → final), failure scenarios table (link down before/during/after exam, IR server down, INTL server down), backup topology, and runbook outline. Include a Mermaid diagram.

**5.8 Tests & acceptance for Stage 1**
1. `pnpm test` green; CI green.
2. Playwright: render a page containing the string `I am Mani.` in admin and candidate apps → assert the bounding box of the final `.` has the greatest `right` among the line's characters (use `Range.getBoundingClientRect` per character).
3. Playwright: crawl main pages of both apps → assert no character in U+06F0–U+06F9 or U+0660–U+0669 is present in rendered text (except inside user-entered names fixture) and `document.dir === 'ltr'`.
4. Network audit (Playwright): loading any page makes **zero requests to origins other than the app's own origin**.
5. Auth: wrong-role login rejected; lockout after 5 failures; disabled user cannot log in and sessions are revoked; forced password change works.
6. RBAC: designer gets 403 on all `/admin/users*`, `/admin/tags*`, `/admin/audit*`; no `phone` field in any designer-visible payload (contract test).
7. Bulk import: a fixture XLSX with 200 rows incl. 5 bad rows → preview shows exactly those 5 errors; confirm imports 195; credentials XLSX downloadable once.
8. Outbox: creating/updating a user writes exactly one `sync_outbox` row in the same transaction (rollback test writes none).
9. Responsive: screenshots at 375px, 768px, 1440px for login, dashboard, users list (visual check stored as artifacts).

End Stage 1 with the **What was built / How to test it / What is left** summary and update `docs/OPEN_QUESTIONS.md`.

---

## 6. Short briefs for later stage prompts (to be expanded in later conversations)
- **Stage 2:** Tiptap schema (`doc` → paragraph, text marks bold/italic/sub/sup, `mathInline`, `mathBlock`, `image`), MathLive popover component, raw LaTeX tab, KaTeX config with mhchem, renderer to React and to HTML string (for PDF), sanitization tests, image pipeline (sharp, max 2000px, webp), versioning service, bank UI with filters and full-text search.
- **Stage 3:** exam service (create/copy/compose), section/question ordering, access-evaluation service with test matrix, make-up auto-creation, exam lifecycle jobs (open/close by time), candidate "My Exams".
- **Stage 4:** attempt service, answer upsert SQL, BullMQ auto-submit, client exam room (navigator, timer hook with offset, IndexedDB queue), k6 scripts in `loadtest/`.
- **Stage 5:** scoring in `packages/shared` (pure function, decimal-safe), ranking (standard competition ranking 1-2-2-4, documented), stats, report card UI & charts, review UI, Excel/PDF workers.
- **Stage 6 (may be postponed):** sync worker & endpoints, ranking-policy recalculation, chaos test script (iptables drop between regions), prod deployment docs for both regions, backups/restore, monitoring, optional HLS video (ffmpeg, AES-128, per-session key endpoint, moving watermark overlay), API notes for Telegram/Bale mini app.

---

## 7. How to start (first message to the agent)

1. Read this entire file. Do not skip §0.0 and §2 (every requirement must be traceable to code or to a later stage).
2. Create `docs/REQUIREMENTS-TRACE.md`: a table mapping every requirement id (G1–G5, A1–A9, C1–C5, P1–P2, N1–N6, V1, T1) to the stage that implements it and the test that proves it.
3. Write the Stage 1 plan, then implement Stage 1 (§5) with `REGION=IR` only.
4. Finish with the **What was built / How to test it / What is left** summary and the updated `docs/OPEN_QUESTIONS.md`.
