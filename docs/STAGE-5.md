# Stage 5 — Scoring, results, report cards, archive, exports

## What was built

**Scoring and ranking (`packages/shared/src/scoring.ts`, pure and tested)**

- `scoreAttempt`: correct / wrong / blank with editable coefficients (default +1.5 / −0.4 / 0), per-section results, optional
  section weights (CR4), integer-hundredths arithmetic (no floating-point drift).
- `rankScores`: standard competition ranking **1-2-2-4** (ties share a rank, the next rank skips) plus percentile. Dense
  ranking (1-2-2-3) is deliberately not used.
- `releaseState`: the one rule for what a candidate may see: nothing before submission; results per mode
  (`INSTANT_AFTER_SUBMIT`, `AT_SCHEDULED_TIME`, `MANUAL_BY_ADMIN`); answer key per rule (`WITH_RESULTS`, `AFTER_WINDOW_END`, `NEVER`);
  rank only for ranked, non-instant exams.

**API (`apps/api/src/results/`, `apps/api/src/exports/`)**

- Candidate: `GET /me/results` (released only, feeds the trend), `GET /me/results/:examId` (report card),
  `GET /me/results/:examId/review` (question by question), `GET /me/archive` (everything taken; no scores before release).
  Unreleased → **403** `RESULTS_NOT_RELEASED` / `ANSWER_KEY_NOT_RELEASED` with no data.
- Release: a worker tick (30 s) releases due scheduled exams; the first candidate to open a card does it lazily too.
  Release = score everyone → ranking → statistics (`exam_rankings`, `exam_stats`) under a Redis lock.
- Admin (Super Admin): `GET /admin/exams/:id/results` (table, stats, live ranks), `POST …/results/publish` (manual release or recompute),
  `POST …/exports` (Excel results, PDF questions with/without answer key, PDF report cards for all or one candidate),
  `GET /admin/exports/:id` and `…/download`.
- Review images use signed links (including explanation images) that only work after the answer-key rule allows it.

**Candidate app** — Results (list + score-trend line chart), report card (score, correct/wrong/blank, rank, average/highest,
percentile, bar chart by subject with the average marked, per-subject table), review (own vs correct answer, explanation,
formulas), archive (pending / released / resume). Charts are plain SVG, no library.

**Admin app** — exam page → **Results** tab: stats, release status and button, table (rank, scores per section),
search, Excel / PDF buttons (per exam and per candidate).

**Also fixed:** make-up exams created by the system now really are instant-result, no-rank (CR-01 settings); copying an exam keeps its release rules.

## How to test

```bash
pnpm lint && pnpm typecheck
pnpm test:unit                 # shared: scoring, ranking (1-2-2-4) and release rules
pnpm test:api                  # results.spec.ts: gating, ranks, key rules, weights, exports (PDF test needs Chromium)
pnpm e2e                       # e2e/results.spec.ts waits ~85 s for a real release time
```

## What is left

- Settings UI for modes/presets, section weights and the answer-key rule (Stage 3B); until then set in the database.
- Provisional ranking and merging INTL attempts (Stage 6).
- Clean-up of old export files; scheduled results e-mail/Telegram notification is out of scope.
