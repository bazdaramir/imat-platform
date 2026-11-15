# Dev image for `docker compose --profile apps up` (source dirs are bind-mounted for hot reload).
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm i -g pnpm@9.15.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY apps/candidate/package.json apps/candidate/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/content/package.json packages/content/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @imat/shared build && pnpm --filter @imat/api build
