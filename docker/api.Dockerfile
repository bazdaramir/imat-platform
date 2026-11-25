# API + worker image (same image, different command).
FROM node:25-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm i -g pnpm@9.15.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/content/package.json packages/content/
RUN pnpm install --frozen-lockfile --filter @imat/api... --filter imat-platform
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/content packages/content
COPY apps/api apps/api
RUN pnpm --filter @imat/shared build && pnpm --filter @imat/content build && pnpm --filter @imat/api build
# The runtime image carries production dependencies only (no test runner, bundler or linters).
# pnpm leaves the dev-only packages in its store after a production install: drop the test runner and bundler for good.
RUN CI=true pnpm install --prod --frozen-lockfile --filter @imat/api... \
 && pnpm --filter @imat/api exec prisma generate \
 && find node_modules/.pnpm -maxdepth 1 \( -name 'vitest@*' -o -name 'vite@*' -o -name 'vite-node@*' -o -name 'tinypool@*' -o -name 'esbuild@*' -o -name '@esbuild+*' \) -exec rm -rf {} +

FROM node:25-bookworm-slim
# chromium + fonts: PDF exports are printed by the worker; ffmpeg: video to HLS (Stage 7).
RUN apt-get update && apt-get -y upgrade && apt-get install -y --no-install-recommends openssl ca-certificates tini chromium ffmpeg fonts-liberation fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
# npm/npx/corepack are not needed at run time (the Prisma CLI is called directly); removing them drops their bundled packages.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV PDF_CHROMIUM_PATH=/usr/bin/chromium
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
ENV STORAGE_DIR=/data/storage PORT=3000
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
# Migrations are applied by the one-shot `migrate` service in docker-compose.prod.yml.
CMD ["node", "--enable-source-maps", "dist/main.js"]
