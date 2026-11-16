# CR-01 impact analysis

Change request `IMAT_Change_Request_01.md` amends the master prompt (v2). This file says what it touches, how
the schema was migrated, the updated stage plan, and the risks. Written before the Stage 4 work started.

## 1. What was already built and is affected

| CR                              | Affected work (Stages 1–3)                                                                                            | What changed / will change                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CR1 registration + card-to-card | `users` (status, national ID), auth (`PENDING_PAYMENT` sign-in), seed, admin Users pages                              | Schema done now (`users.*`, `universities`, `registration_plans`, `orders`, `exchange_rates`). **Code is Stage 1B** (not started). `UserStatus` already has `PENDING_PAYMENT`; nothing creates such users yet.                                                                                                                                                           |
| CR2 3–7 options                 | `question_versions.options/correct_label`, question API + service, shared schema, content types, editor, 3 test files | **Done now.** Options are `[{id, body}]`, `correct_option_id`, labels derived from position. Editor can add/remove/reorder options; "strip leading A." helper.                                                                                                                                                                                                           |
| CR3 topic tree                  | `subjects` table, catalog API, bank filters, editor picker, exam sections                                             | **Schema done now** (`topics`, `questions.topic_id`, `exam_sections.topic_id`). Code still reads `subjects`; topic ids equal subject ids and a trigger mirrors `topic_id`, so the switch to the tree (CRUD, drag-and-drop, subtree filter) is a code-only change — **scheduled as Stage 2B**.                                                                            |
| CR4 exam modes                  | `exams.kind`, `result release`, scoring columns, builder UI                                                           | **Schema done now** (`results_release`, `answer_key_release`, `ranking_enabled`, `max_attempts`, `navigation`, `shuffle_*`, `settings jsonb`, `preset_code`, `exam_sections.weight`). `kind`/`parent_exam_id` stay as the legacy make-up link for now (backfilled into the new columns). Presets + settings UI are **Stage 3B**; release gating is exercised in Stage 5. |
| CR5 1,000 concurrent            | k6 target, compose, nginx, Argon2                                                                                     | **Done in Stage 4:** whole-exam-at-start, Redis-cached content, PgBouncer, 4 API replicas, nginx tuning, Argon2 gate. 1,000-VU run recorded in `loadtest/REPORT.md`.                                                                                                                                                                                                     |
| CR6 IR/INTL fairness            | sync design, attempts                                                                                                 | Data model done (`exam_region_overrides`, `attempts.extra_minutes`). The attempt engine already honours `extra_minutes`. Rules, two-phase edits and the chaos test are Stage 6.                                                                                                                                                                                          |
| CR7 video watermark             | `videos`                                                                                                              | Columns added (`access_exam_id`, `access_tag_ids`, `watermark_template`). Build is optional Stage 7.                                                                                                                                                                                                                                                                     |
| CR8 Telegram bot                | —                                                                                                                     | Not built here. Only `docs/FUTURE-TELEGRAM-QUIZ-BOT.md`.                                                                                                                                                                                                                                                                                                                 |
| CR9 backups/handover            | ops docs                                                                                                              | Stage 6 (`OPERATIONS.md`, `RESTORE.md`, `ops/restore-drill.sh`).                                                                                                                                                                                                                                                                                                         |

## 2. Migration approach

Two **additive, data-preserving migrations** were stacked on top of the existing four (nothing is in production,
but the dev database holds demo data, so rewriting history would have lost it):

- `20261117090000_cr01_schema` — option ids, topics, exam settings, registration/payment tables, region
  overrides, attempt extras, video access, outbox triggers for the new master-data tables.
- `20261117090100_cr01_constraint_names` — cosmetic: constraint names aligned with Prisma defaults.

Data conversion inside the first migration: every existing question version's options were rewritten from
`{label, body}` to `{id: uuid, body}` and `correct_label` became `correct_option_id` (immutability trigger disabled
for that one statement and re-enabled with the new column). `attempt_answers.option_label` → `option_id`.
Expected drift left in `prisma migrate diff`: the GIN index on `plain_text` and the `topics.path` `text_pattern_ops` index (Prisma cannot express them).

## 3. Updated stage plan

| Stage                                                                      | Status                                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1 Foundation                                                               | done                                                                          |
| **1B** Registration, plans, universities, orders, rate job, Payments queue | **next, not started** (schema ready)                                          |
| 2 Question bank                                                            | done; options part of CR2 done; **2B**: topic tree UI/API                     |
| 3 Exam builder                                                             | done; **3B**: settings engine + presets UI, `REFERENCE-EAZM-MODES.md` mapping |
| 4 Exam engine + load test (1,000 VUs)                                      | **done** (see `docs/STAGE-4.md`)                                              |
| 5 Scoring/results (all modes, weights)                                     | next                                                                          |
| 6 Dual region + CR6 + backups/restore                                      | later                                                                         |
| 7 Video (optional)                                                         | after client confirmation                                                     |

## 4. Risks and things we need from the client

- **Load test on this machine is indicative.** It ran on a developer PC with k6, nginx, 4 API replicas, PgBouncer,
  Postgres and Redis sharing the same CPUs. The real IR server (8 vCPU / 16 GB) must repeat it before exam day.
- **Bonbast API** is paid and its exact request format must be confirmed when the key arrives (Stage 1B).
- **Card-to-card is manual.** Without a gateway the approval queue needs a person on duty near exam intakes.
- **National ID stored encrypted** (AES-256-GCM + HMAC). The key must be backed up separately from the database,
  or the IDs (and video watermarks) are unrecoverable.
- Open questions are appended to `docs/OPEN_QUESTIONS.md` (CR section).
