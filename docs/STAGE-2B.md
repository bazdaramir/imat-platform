# Stage 2B — Topic tree (CR-01 §4)

Subjects are replaced by an unlimited-depth tree of topics (course → chapter → topic). Everything that used
to say "subject" now says "topic".

## What was built

**Database** — migration `20261118090000_topic_tree`

- `topics` (`parent_id`, materialised `path` of ids, `sort_order`, `color`, `archived_at`) is the source of
  truth. `questions.topic_id` is required, `exam_sections.topic_id` is optional (a section may be free-titled).
- The old `subject_id` columns are nullable and no longer written; the two "mirror" triggers are gone. A new
  `subjects` row still creates a topic with the same id (used by exam templates and the seed).
- `topics.parent_id` is a deferrable foreign key, so the other server can receive a tree in any order;
  a check constraint keeps `path` ending with the topic's own id.

**API** (`/api/v1/admin/topics`, designers read, Super Admins write, every change audited)

| Call                  | What                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /`               | whole tree, flat, with `ownQuestions` and `questionCount` (this topic + everything below it)       |
| `POST /`              | create under a parent or at the top (name unique among siblings, depth ≤ 12)                       |
| `PATCH /:id`          | rename, colour                                                                                     |
| `POST /:id/move`      | `{ parentId \| null, index? }` — re-parent and/or reorder; subtree paths rewritten; cycles refused |
| `POST /:id/archive`   | hides the topic and everything below it from pickers                                               |
| `POST /:id/unarchive` | restores it and its ancestors                                                                      |
| `DELETE /:id`         | only without sub-topics, questions and exam sections; otherwise 409 "archive instead"              |

- Questions take `topicId`; the list returns `topic { id, name, color, breadcrumb[], rootId }`.
  `GET /admin/questions?topicId=…` includes the whole subtree. `source_exams` filter is unchanged.
- Exam structure takes `topicId` (or `null`) per section; the exam detail returns `sections[].topic`.
- Report card: `topics[]` next to `sections[]`, grouped by the top-level topic of each section.

**Admin app**

- New page **Topics**: tree with counts, expand/collapse, add sub-topic, rename + colour, **Move to…**
  (dialog) and **drag and drop** (drop on a row = nest it, drop on the line above a row = place before it,
  drop at the bottom = top level), archive/restore, delete (enabled only when allowed), "show archived".
- **TopicPicker**: searchable tree select used in the question editor ("remember last topic"), the bank filter
  (with counts), the exam question picker and when adding a section ("No topic (free title)" is allowed).
- "Subjects & sources" became "Source exams".

**Candidate app** — the report card has a _By section / By topic_ switch (shown when sections have topics).

**Seed** — six default top-level topics: Reading skills & general knowledge, Logical reasoning, Biology,
Chemistry, Mathematics, Physics. They are normal topics.

## How to test

```bash
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm --filter @imat/api test   # API: 163 tests incl. topics.spec.ts
docker compose -f docker-compose.prod.yml --env-file .env.ci up -d --build
CANDIDATE_URL=http://exam.localhost:8080 ADMIN_URL=http://exam.localhost:8080/admin pnpm e2e   # includes e2e/topics.spec.ts
```

By hand: sign in as a Super Admin → **Topics** → create a course, a chapter and a topic under it → create a
question in the topic (Question Bank → New; the picker remembers your last choice) → the counts of all three
levels show 1 → in Question Bank filter by the course: the question appears → drag the chapter onto another
course: counts move with it → try deleting a topic that has questions (button disabled; API says archive) →
archive the course and open the question editor: it is gone from the picker, the old question still opens.

## What is left / notes

- Question import (CSV/Excel) does not exist yet; when it does it must name topics by path.
- Topic names are English only, like the rest of the system.
- The `subjects` table and the old `subject_id` columns can be removed in a later clean-up migration once
  exam templates name topics directly.
- Not run on a real two-server pair: the tree is copied by the existing master-data sync (covered by the
  dual-region test, which now includes topics), but a rehearsal belongs to the Stage 6 chaos run.
