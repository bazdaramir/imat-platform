# Stage 2 — Question bank & editor

## Plan

1. `@imat/content`: whitelisted Tiptap JSON schema, sanitizer, KaTeX + mhchem rendering (React + HTML string for PDF), plain-text extraction; XSS test suite.
2. DB: `has_image` / `has_explanation`, immutability trigger on `question_versions`, outbox triggers for bank tables.
3. API: image pipeline (sharp, 2000 px, WebP, SHA-256 dedupe), subjects & source exams, questions CRUD with immutable versions, tags, search & filters.
4. Admin UI: Tiptap editor with MathLive popover + raw LaTeX tab + live KaTeX preview, 5 options + correct marker, explanation, images; bank list with filters; catalog page.
5. Tests: unit (content), integration (API), e2e (author → round-trip → version).

## What was built

- **Content package** — schema & sanitizer (drops anything outside the whitelist, strips bidi overrides), `renderHtml` (escaped, KaTeX `trust:false`) and `<RichContent>` (React, DOMPurify on KaTeX output), `docsEqual` (key-order independent — PostgreSQL `jsonb` reorders keys).
- **API** — `POST /admin/media`, `GET /media/:id` (staff, processed images only), `GET/POST/PATCH /admin/subjects`, `…/source-exams`, `GET/POST /admin/questions`, `GET/PUT/DELETE /admin/questions/:id`, `GET /admin/questions/:id/versions/:n`, `GET /admin/questions/tags`.
- **Editor** — bold/italic/sub/sup, inline (Ctrl+M) and block formulas, image upload with alt text and width; formula dialog with MathLive visual editor + virtual keyboard, LaTeX tab, chemistry/maths snippets, live preview and parse errors; candidate-view preview; version history viewer.
- **Bank** — search across stem/options/explanation/LaTeX, filters (subject, source exam, tag, status, has image, has explanation, date range), pagination; subjects & source-exams page.
- **One domain** (client request) — single sign-in page; candidates → `/`, staff → `/admin/`.

## How to test it

```bash
pnpm dev:infra && pnpm db:migrate && pnpm db:seed && pnpm dev
```

- Open http://localhost:5174/login → `designer` / `SEED_DEMO_PASSWORD` (local development only) → Question Bank → New question.
- `pnpm test` (shared 15, ui 4, content 27, API 87) · `pnpm e2e` (19, incl. `e2e/question-bank.spec.ts`).

| Done-when                                               | Proof                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Physics/chemistry/math question with images round-trips | `apps/api/test/questions.spec.ts`, `e2e/question-bank.spec.ts`                |
| XSS payloads neutralized                                | `packages/content/src/content.test.ts`, `react.test.tsx`, `questions.spec.ts` |
| `I am Mani.` inside rendered questions                  | `content.test.ts`, `e2e/question-bank.spec.ts` (glyph positions)              |
| Designers cannot see users                              | `rbac.spec.ts`, `questions.spec.ts`, `e2e/auth.spec.ts`                       |

## What is left

- Stage 3: exam builder, scheduling, access rules, make-up exams, candidate "My Exams".
- Candidate-side image access (signed URLs) and the exam-room renderer arrive in Stage 4.
