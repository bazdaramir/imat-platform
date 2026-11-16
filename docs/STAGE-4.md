# Stage 4 — Exam room and load test

Includes the CR-01 groundwork that Stage 4 depends on (stable option ids, 3–7 options, the new schema) and the
1,000-user target (CR5). See `docs/CR-01-IMPACT.md` for what else CR-01 changes.

## What was built

**Exam engine (API, `apps/api/src/attempts/`)**

- `POST /me/exams/:examId/attempt` — start or resume. One response carries the **whole exam** (all questions and
  options, no answer key, no explanation), the answers saved so far, `serverNow`, the personal `deadlineAt`, and a signed
  image link. Content is cached once per exam in Redis (15 min) and in each process (60 s).
- `GET /attempts/:id` — heartbeat/resume: answers + clock only (the client calls it every 30 s).
- `PUT /attempts/:id/answers/:examQuestionId` — idempotent upsert, `{ optionId | null, flagged, clientSeq }`, highest
  `clientSeq` wins, accepted until `deadline + grace` (10 s). One SQL statement on the hot path.
- `POST /attempts/:id/submit` — exactly once; repeating returns the same final state.
- **Time:** deadline = `min(start + duration, window end)` (+ admin-granted `extra_minutes`). `UNIQUE(exam_id, user_id)`
  makes a second tab/device resume the same attempt.
- **Auto-submit:** delayed BullMQ job at `deadline + grace`, a 30 s sweeper, and lazy finalization on any read.
  A finalized attempt gets `submitted_at` = its personal deadline, reason `TIMEOUT` / `WINDOW_CLOSED`.
- **Images** in an exam use signed links (`?a=…&e=…&s=HMAC`) bound to the user + attempt and only for that exam's
  images; a candidate without one gets 404, staff are unchanged.
- Exam questions lock once the window opens (and so once attempts exist).

**Exam room (candidate app, `apps/candidate/src/room/`)**

- Question navigator (answered / flagged / blank), flag, clear, previous/next, keyboard shortcuts (A–G, ←/→, F),
  forward-only exams, submit with a summary (answered / not answered / flagged), finished screen.
- **Server-synced timer:** `offset` = median of the last 5 `serverNow` samples; remaining time is always
  `deadlineAt − (Date.now() + offset)`.
- **Never loses an answer:** optimistic UI → IndexedDB queue → debounced (300 ms), ordered, idempotent flush with
  backoff. Status pill: `Saved ✓` / `Saving…` / `Offline – N pending`. `beforeunload` warning while anything is
  unsaved. Submitting while answers cannot be delivered is refused.
- Mobile layout: collapsible navigator, no horizontal scroll. Images preloaded three at a time in the background.

**CR-01 groundwork done along the way:** 3–7 options per question with automatic labels A–G and stable ids (editor can
add / remove / reorder, offers to strip a pasted "A."), all CR-01 tables and columns (`20261117090000_cr01_schema`),
subjects mirrored as topics (`20261117090200_subjects_mirror_topics`), `PgBouncer`, four API processes, Argon2 gate.

## How to test

```bash
pnpm lint && pnpm typecheck
pnpm test:unit                       # shared, ui, content
pnpm --filter @imat/candidate test   # exam-room runtime (offline queue, clock, resume): 14 tests
pnpm test:api                        # 110 integration tests, incl. test/attempts.spec.ts (13)
pnpm e2e                             # incl. e2e/exam-room.spec.ts (8) and the options editor test
```

The e2e room tests need the apps running (`pnpm dev`, or the prod compose stack) and the demo seed.
Two of them wait for a real timer to run out (about 1 minute each).

Load test: see `loadtest/README.md`; latest numbers in `loadtest/REPORT.md`.

## What is left for later stages

- Scoring, results, report cards, rankings, exports — **Stage 5** (the engine already stores everything needed;
  `attempts.score` is not computed yet and results pages stay empty).
- Make-up exam gating on results release, answer-key release rules — Stage 5.
- Option shuffling (`shuffle_options`) — flag exists, not enforced.
- Stage 1B (registration/payments), 2B (topic tree), 3B (settings engine + presets), 6 (dual region, backups).
- Repeat the load test on the real IR server before exam day.
