# IMAT Mock Exam Platform

Online mock-exam platform for the international **IMAT** (Italian medical school admission test).
Fully English / LTR, Iran-first dual-region architecture, self-hosted (no CDN or foreign runtime dependency).

- Source of truth for scope: [`docs/BUILD_PROMPT.md`](docs/BUILD_PROMPT.md)
- Architecture: [`docs/ARCHITECTURE-DUAL-REGION.md`](docs/ARCHITECTURE-DUAL-REGION.md)
- Requirement → stage → test: [`docs/REQUIREMENTS-TRACE.md`](docs/REQUIREMENTS-TRACE.md)
- Progress: [`docs/STAGE-1.md`](docs/STAGE-1.md) · [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md) · [`docs/OPEN_QUESTIONS.md`](docs/OPEN_QUESTIONS.md)

## Layout

```
apps/api         NestJS (Fastify) + Prisma + BullMQ — REST under /api/v1
apps/candidate   React + Vite SPA — exam.<brand>.ir/ (sign-in + exam section)
apps/admin       React + Vite SPA — exam.<brand>.ir/admin/ (staff section, same domain)
packages/shared  zod schemas, DTO types, format/digits/phone utils, scoring
packages/ui      Tailwind preset + theme tokens, components, t(), API client, auth screens
packages/content Tiptap/KaTeX content (Stage 2)
e2e/             Playwright acceptance tests
docker/, nginx/  images and reverse-proxy config
```

## Quick start (development)

Requirements: Node ≥ 20.11, pnpm 9, Docker.

```bash
pnpm install
cp .env.example .env        # for plain-http localhost set COOKIE_SECURE=false
pnpm dev:infra              # Postgres 16 + Redis 7
pnpm db:migrate
pnpm db:seed
pnpm dev                    # open http://localhost:5174 — one site: /login, exam section /, admin /admin
```

Fake demo data (seeded when `SEED_DEMO=true`, never in production; all names and numbers are invented — see `apps/api/src/seed-demo.ts`):

| Role              | Usernames                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------- |
| Super Admin       | `leila.moradi`, `kaveh.rostami`                                                              |
| Question Designer | `nima.jafari`, `shirin.hosseini`, `parsa.alavi`                                              |
| Candidates (34)   | e.g. `sara.ahmadi`, `ali.ghasemi`, `maryam.zamani`; abroad: `giulia.bianchi`, `deniz.yilmaz` |

Password for all of them: `SEED_DEMO_PASSWORD` (default `Demo12345`).

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test        # unit + API integration (needs pnpm dev:infra; uses database imat_test)
pnpm e2e         # Playwright against running apps (ADMIN_URL / CANDIDATE_URL)
```

## Production (one VM per region)

```bash
cp .env.example .env   # set REGION, URLs, POSTGRES_PASSWORD, SEED_ADMIN_PASSWORD, SITE_HOST
docker compose -f docker-compose.prod.yml up -d --build
```
