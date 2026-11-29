# Stage 3 — Exam builder, scheduling, access, make-up

## Plan

1. Shared: exam schemas & DTOs, clock-derived status, deadline rule, access rule as a pure function, time-zone wall-time helpers; unit-test matrix.
2. DB: outbox triggers for exam tables, unique access rules, lifecycle index.
3. API: create (blank / template / copy / compose), structure, settings, access + live preview, publish / unpublish / archive / delete, automatic & manual make-ups, lifecycle job, candidate "My Exams".
4. Admin UI: exams list, creation dialog, editor with tabs (questions with drag & drop, schedule & scoring, access with live count, make-up).
5. Candidate UI: My Exams cards with window, duration, countdown; exam details page.
6. Tests: access matrix, copy/compose snapshots, locks, lifecycle; e2e build → publish → candidate visibility → copy.

## What was built

- **Create in two or three clicks** — copy a previous exam, start from a template (Official IMAT / Client 5-subject), combine sections from several exams, or start blank.
- **Questions tab** — sections with subject and title; add questions from the bank (search + subject filter); drag & drop to reorder sections and questions; move a question to another section; "newer version in the bank" flag with _Use latest_.
- **Schedule & scoring** — window start/end in the exam's time zone, per-candidate duration (deadline = min(start + duration, window end)), results release time, coefficients, grace, auto make-up, ranking policy.
- **Who can take it** — "Everyone, except…" (opt-out) or "Only…" (opt-in) by tags and individual candidates, with a live count by region and a sample of names.
- **Lifecycle** — Draft → Scheduled → Open → Closed (by the clock) → Archived; publish checks; locks once the window opens.
- **Make-ups** — automatic on publish or manual; main-exam takers excluded; report card right after the attempt (Stage 5).
- **Candidates** — My Exams shows only exams enabled for them, with the window, duration, questions and "opens in / closes in"; candidates abroad see where to take the exam.

## How to test it

```bash
pnpm dev:infra && pnpm db:migrate && pnpm db:seed && pnpm dev
```

- http://localhost:5174/login → `leila.moradi` / `SEED_DEMO_PASSWORD` (local development only) → Exams → New exam.
- Candidates: `sara.ahmadi` (eligible), `hossein.mohammadi` (tagged Debtor), `giulia.bianchi` (abroad).
- `pnpm test` (shared 37, ui 4, content 27, API 97) · `pnpm e2e` (24, incl. `e2e/exams.spec.ts`).

| Done-when                                                               | Proof                                                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Access matrix (tags, users, opt-in/out, make-up exclusion, home region) | `packages/shared/src/exams.test.ts` (17 cases), `apps/api/test/exams.spec.ts` (SQL listing = shared rule for every user × exam) |
| Copy / compose produce correct snapshots                                | `apps/api/test/exams.spec.ts`                                                                                                   |

## What is left

- Stage 4: exam room (start/resume, server timer, autosave, auto-submit) — the Start button is wired then; questions also lock once attempts exist.
- Stage 5: scoring, ranking, report cards, archive.
