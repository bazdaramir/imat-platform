# Final review — everything that was asked, and where it stands

Checked on 2026-11-19 against the running production-style stack (`docker-compose.prod.yml`, two API replicas,
PgBouncer, the limited database role) and the repository at the commit that adds this file.

**Test status:** lint ✅ · typecheck ✅ · formatting ✅ · unit 72 + 27 + 4 + 14 ✅ · API 192 ✅ · end-to-end 57 ✅ (Chromium, prod-style stack).

## Requests, in the order they were made

| #   | Request                                                                            | Status | Where to see it / proof                                                                                    |
| --- | ---------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| 1   | Foundation: one domain, sign-in, roles, users, tags, audit, demo data              | ✅     | `docs/STAGE-1.md`, `auth.spec.ts`, `rbac.spec.ts`, `users.spec.ts`                                         |
| 2   | Question bank with rich editor, formulas, images                                   | ✅     | `docs/STAGE-2*.md`, `questions.spec.ts`, `e2e/question-bank.spec.ts`                                       |
| 3   | Exam builder, candidate "My Exams"                                                 | ✅     | `docs/STAGE-3*.md`, `exams.spec.ts`, `e2e/exams.spec.ts`                                                   |
| 4   | Change Request 01 (CR1–CR9)                                                        | ✅     | `docs/CR-01-IMPACT.md`, `docs/REQUIREMENTS-TRACE.md` (CR table)                                            |
| 5   | Exam room + load test (1,000 users)                                                | ✅     | `docs/STAGE-4.md`, `attempts.spec.ts`, `e2e/exam-room.spec.ts`, `loadtest/REPORT.md`                       |
| 6   | Scoring, ranking, results, report cards, review, archive, exports                  | ✅     | `docs/STAGE-5.md`, `results.spec.ts`, `e2e/results.spec.ts`                                                |
| 7   | Exam modes/presets (3B) and self-registration with card-to-card payment (1B)       | ✅     | `docs/STAGE-3B-1B.md`, `exam-modes.spec.ts`, `registration*.spec.ts`                                       |
| 8   | Dual region (IR ⇄ INTL), fairness, backups, runbooks                               | ✅     | `docs/STAGE-6.md`, `dual-region.spec.ts`, `docs/OPERATIONS.md`, `docs/RESTORE.md`                          |
| 9   | Topic tree (2B)                                                                    | ✅     | `docs/STAGE-2B.md`, `topics.spec.ts`, `e2e/topics.spec.ts`                                                 |
| 10  | Video with national-ID watermark (7)                                               | ✅     | `docs/STAGE-7.md`, `videos.spec.ts`, `e2e/videos.spec.ts` (real ffmpeg)                                    |
| 11  | Front page with sign-in and registration                                           | ✅     | `docs/LANDING.md`, `e2e/landing.spec.ts`                                                                   |
| 12  | Full security review (passwords, logs, tokens …)                                   | ✅     | `docs/SECURITY-AUDIT-2026-11.md` (13 findings fixed), `security.spec.ts`                                   |
| 13  | One site, one sign-in with **separate Candidate and Admin entrances**              | ✅     | `e2e/auth.spec.ts` ("the two entrances are separate"), `e2e/landing.spec.ts`                               |
| 14  | Motion: text and boxes rise in                                                     | ✅     | `docs/MOTION.md`, `e2e/landing.spec.ts` ("motion")                                                         |
| 15  | Saving and archiving questions; more than 5 options                                | ✅     | `docs/STAGE-2C.md`, `question-archive.spec.ts`, `e2e/question-archive.spec.ts` (6 options, backup, Ctrl+S) |
| 16  | Front work: landing preview, grouped My Exams, admin dashboard                     | ✅     | `CHANGELOG.md`, `e2e/responsive.spec.ts` screenshots                                                       |
| 17  | **Results and report card redesign**                                               | ✅     | `apps/candidate/src/results/*`, `e2e/results.spec.ts`                                                      |
| 18  | **Finish the remaining items**: limited database role, reset forces a new password | ✅     | `docs/SECURITY-AUDIT-2026-11.md` #12–13, `users.spec.ts`, live check (DDL refused for `imat_app`)          |

## What cannot be finished from here (needs the client or real servers)

| Item                                                                   | Why                                                                                                |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Brand identity (logo, colours, fonts, mascot art)                      | Needs the client's assets; one file to change (`packages/ui/src/theme.css`) and the mascot folder. |
| Load test and a two-server network cut on the **real** IR/INTL servers | Needs the servers. Scripts and runbooks are ready (`loadtest/`, `docs/OPERATIONS.md §4`).          |
| TLS certificates, DNS, IR host not geo-blocking foreign IPs            | Hosting decisions.                                                                                 |
| Bonbast response format                                                | Needs the paid API key; the manual rate works meanwhile.                                           |
| eazm.ir mode mapping (`docs/REFERENCE-EAZM-MODES.md`)                  | Needs a person with access to that site.                                                           |
| Telegram quiz bot (CR8)                                                | Agreed as a separate project (`docs/FUTURE-TELEGRAM-QUIZ-BOT.md`).                                 |
| Penetration test                                                       | Recommended before the public launch.                                                              |
| Major library upgrades (zod 4, react-router 7, tiptap 3)               | Not exploitable here (see the audit); planned maintenance after launch.                            |
