# Builds both SPAs and serves them (plus the /api reverse proxy) with Nginx.
FROM node:22-bookworm-slim AS build
RUN npm i -g pnpm@9.15.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/candidate/package.json apps/candidate/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/content/package.json packages/content/
RUN pnpm install --frozen-lockfile --filter @imat/admin... --filter @imat/candidate...
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/ui packages/ui
COPY packages/content packages/content
COPY apps/admin apps/admin
COPY apps/candidate apps/candidate
RUN pnpm --filter @imat/admin build && pnpm --filter @imat/candidate build

FROM nginx:1.27-alpine
# Operating-system packages: pick up every security fix published since the base image was built.
RUN apk upgrade --no-cache
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/templates /etc/nginx/templates
COPY nginx/snippets /etc/nginx/snippets
# One site root: exam section at /, admin section at /admin/.
COPY --from=build /repo/apps/candidate/dist /usr/share/nginx/site
COPY --from=build /repo/apps/admin/dist /usr/share/nginx/site/admin
