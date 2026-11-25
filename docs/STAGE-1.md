# Stage 1 — Foundation, auth, users & tags, panel shells

## Plan (written before implementation)

1. **Repo & tooling** — pnpm workspace (`apps/api`, `apps/admin`, `apps/candidate`, `packages/shared`, `packages/ui`, `packages/content`), strict TS, ESLint (locale ban), Prettier, Vitest, Playwright, dev + prod Docker Compose, GitHub Actions.
2. **Database** — full §3.6 schema in Prisma; raw-SQL migration for CHECKs, GIN index and outbox triggers; idempotent seed.
3. **Auth & RBAC** — opaque tokens (SHA-256 hashed, Redis-cached, sliding), cookie + bearer, Argon2id, lockout and rate limits, CSRF header, forced password change, role guards, phone stripping.
4. **Admin: users & tags** — list/search/filter/sort/paginate, create/edit, deactivate/reactivate, reset password, revoke sessions, bulk tags, admins, bulk import (preview → BullMQ job → one-time credentials), audit log.
5. **Panel shells** — admin sidebar app and candidate top/bottom-nav app, theme tokens, Inter (self-hosted), lucide, toasts, error boundary, 404, mascot slots, `<Bdi>`.
6. **i18n/format utilities** — `format.ts`, `digits.ts`, `t()` + `en.json`.
7. **Architecture doc** — `docs/ARCHITECTURE-DUAL-REGION.md`.
8. **Tests** — acceptance 1–9.

## What was built

- **Monorepo** with shared types/schemas (`@imat/shared`), shared UI kit (`@imat/ui`), Stage-2 placeholder (`@imat/content`).
- **API (NestJS 11 + Fastify 5)** under `/api/v1`: `auth/*`, `admin/users*`, `admin/tags*`, `admin/imports*`, `admin/audit*`, `admin/dashboard`, `me/*` (candidate-only placeholders), `public/config`, `/healthz`, `/readyz`, `/metrics`.
- **Database:** 31 tables, all §3.6 enums/indexes, CHECK constraints, GIN index, `sync_outbox` triggers on `users`, `tags`, `user_tags`, `subjects`.
- **Security:** Argon2id; 256-bit opaque tokens stored hashed; HttpOnly/SameSite=Lax cookie + Bearer; lockout 5→5 min; login 5/min/user + 20/min/IP; 100/min/session; CSRF header; disabled users' sessions revoked; designers never receive phones (mapper + global interceptor); audit log with secret scrubbing; strict CSP via Nginx.
- **Admin app:** dashboard, users, admins, user create/edit (generated password shown once), bulk import wizard, tags, audit log with filters, settings (system info + change password), "Coming in Stage N" placeholders, responsive sidebar/drawer, region badge.
- **Candidate app:** login with cross-region link, forced password change, My Exams / Results / Archive (empty states with mascot slots), profile + change password, mobile bottom nav.
- **Ops:** dev compose (Postgres/Redis, optional app containers), prod compose (nginx, api×2, worker, postgres, redis, uptime-kuma, one-shot migrate), Dockerfiles, Nginx templates, CI workflow.

## How to test it

```bash
pnpm install
cp .env.example .env            # set COOKIE_SECURE=false for plain-http localhost
pnpm dev:infra                  # Postgres 16 + Redis 7 in Docker
pnpm db:migrate && pnpm db:seed
pnpm dev                        # one site at http://localhost:5174 (admin section under /admin)
```

- Sign in at http://localhost:5174/login (staff land in /admin) — `leila.moradi` (super admin) or `nima.jafari` (designer) / `SEED_DEMO_PASSWORD` (local development only), or the env admin `admin` / `SEED_ADMIN_PASSWORD` (forced password change).
- Candidates: same sign-in page — e.g. `sara.ahmadi` / `SEED_DEMO_PASSWORD` (local development only) (34 fake candidates).
- Tests:
  - `pnpm lint && pnpm typecheck`
  - `pnpm test` — shared/ui unit tests + 77 API integration tests (needs `pnpm dev:infra`)
  - `pnpm e2e` — Playwright against the running apps (bidi, digits, network audit, auth, RBAC UI, responsive screenshots in `test-results/`)
  - Prod-like: `docker compose -f docker-compose.prod.yml --env-file .env.ci up -d --build` then
    `CANDIDATE_URL=http://exam.localhost:8080 ADMIN_URL=http://exam.localhost:8080/admin pnpm e2e`

| Acceptance                                     | Where                                            |
| ---------------------------------------------- | ------------------------------------------------ |
| 1 `pnpm test` / CI green                       | `.github/workflows/ci.yml`                       |
| 2 `I am Mani.`                                 | `e2e/bidi.spec.ts`                               |
| 3 no Persian digits, `dir=ltr`                 | `e2e/crawl.spec.ts`                              |
| 4 zero foreign requests                        | `e2e/crawl.spec.ts`                              |
| 5 wrong role, lockout, disabled, forced change | `apps/api/test/auth.spec.ts`, `e2e/auth.spec.ts` |
| 6 designer 403 + no phone                      | `apps/api/test/rbac.spec.ts`, `e2e/auth.spec.ts` |
| 7 bulk import 200/5/195 + one-time credentials | `apps/api/test/import.spec.ts`                   |
| 8 outbox exactly one row / rollback none       | `apps/api/test/outbox.spec.ts`                   |
| 9 screenshots 375/768/1440                     | `e2e/responsive.spec.ts` (CI artifact)           |

## What is left (next stages)

- Stage 2: question bank & editor (Tiptap + MathLive + KaTeX/mhchem), image pipeline, safe renderer.
- Stage 3: exam builder, scheduling, access rules (opt-in/opt-out), make-up exams, candidate "My Exams".
- Stage 4: exam engine + k6 load test. Stage 5: scoring, results, exports. Stage 6: INTL region + sync.
- Client inputs: brand assets & mascot, domains/hosting (see `OPEN_QUESTIONS.md`).
- Not verified locally: the CI e2e job against `docker-compose.prod.yml` (Docker image builds) — runs on first push.
