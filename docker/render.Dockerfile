# One image for a single-service deployment (Render and similar): the API, the worker (same process), ffmpeg
# and both web apps. The API serves the web apps itself (STATIC_DIR), so no nginx is needed; the platform
# provides HTTPS.
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm i -g pnpm@9.15.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY apps/candidate/package.json apps/candidate/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/content/package.json packages/content/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm --filter @imat/shared build && pnpm --filter @imat/content build \
 && pnpm --filter @imat/api build \
 && pnpm --filter @imat/admin build && pnpm --filter @imat/candidate build
# Both sites in one folder, like the nginx image: candidate at /, admin at /admin/.
RUN mkdir -p /static && cp -r apps/candidate/dist/. /static/ && mkdir -p /static/admin && cp -r apps/admin/dist/. /static/admin/
# pnpm leaves the dev-only packages in its store after a production install: drop the test runner and bundler for good.
RUN CI=true pnpm install --prod --frozen-lockfile --filter @imat/api... \
 && pnpm --filter @imat/api exec prisma generate \
 && find node_modules/.pnpm -maxdepth 1 \( -name 'vitest@*' -o -name 'vite@*' -o -name 'vite-node@*' -o -name 'tinypool@*' -o -name 'esbuild@*' -o -name '@esbuild+*' \) -exec rm -rf {} +

FROM node:22-bookworm-slim
RUN apt-get update && apt-get -y upgrade && apt-get install -y --no-install-recommends openssl ca-certificates tini chromium ffmpeg fonts-liberation fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
# npm/npx/corepack are not needed at run time (the Prisma CLI is called directly); removing them drops their bundled packages.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV PDF_CHROMIUM_PATH=/usr/bin/chromium NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
COPY --from=build /static /static
COPY docker/render-start.sh /usr/local/bin/render-start.sh
RUN chmod +x /usr/local/bin/render-start.sh && mkdir -p /data/storage && chown -R node:node /data /repo
WORKDIR /repo/apps/api
USER node
ENV STORAGE_DIR=/data/storage STATIC_DIR=/static PORT=10000 RUN_WORKER=true
EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["render-start.sh"]
