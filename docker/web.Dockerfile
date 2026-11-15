# Builds both SPAs and serves them (plus the /api reverse proxy) with Nginx.
FROM node:22-bookworm-slim AS build
RUN npm i -g pnpm@9.15.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/candidate/package.json apps/candidate/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile --filter @imat/admin... --filter @imat/candidate...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/ui packages/ui
COPY apps/admin apps/admin
COPY apps/candidate apps/candidate
RUN pnpm --filter @imat/admin build && pnpm --filter @imat/candidate build

FROM nginx:1.27-alpine
COPY nginx/templates /etc/nginx/templates
COPY nginx/snippets /etc/nginx/snippets
COPY --from=build /repo/apps/admin/dist /usr/share/nginx/admin
COPY --from=build /repo/apps/candidate/dist /usr/share/nginx/candidate
