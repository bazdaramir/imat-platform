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
apps/admin       React + Vite SPA — admin.<brand>.ir
apps/candidate   React + Vite SPA — exam.<brand>.ir / exam.<brand>.com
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
pnpm dev                    # API :3000 · admin :5173 · candidate :5174
```

Demo accounts (seeded when `SEED_DEMO=true`): `demo.admin`, `designer`, `cand1`–`cand5`, password `SEED_DEMO_PASSWORD` (default `Demo12345`).

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test        # unit + API integration (needs pnpm dev:infra; uses database imat_test)
pnpm e2e         # Playwright against running apps (ADMIN_URL / CANDIDATE_URL)
```

## Production (one VM per region)

```bash
cp .env.example .env   # set REGION, URLs, POSTGRES_PASSWORD, SEED_ADMIN_PASSWORD, CANDIDATE_HOST, ADMIN_HOST
docker compose -f docker-compose.prod.yml up -d --build
```
