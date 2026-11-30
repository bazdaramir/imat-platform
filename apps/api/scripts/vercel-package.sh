#!/usr/bin/env sh
# Vercel "api" service: make apps/api/dist a self-contained function.
# Vercel deploys the compiled server from dist/ but does not carry the pnpm workspace's node_modules (they live
# outside the service root), so the function failed with "Cannot find module". This puts a flat, production-only
# node_modules inside dist/, with the workspace libraries' build output and a generated Prisma client.
# Run from the repository root after `pnpm build:libs` and `pnpm --filter @imat/api build`.
set -eu

API=apps/api
STAGE="$API/.vercel-deploy"

rm -rf "$STAGE" "$API/dist/node_modules"

# Install from a copy of the workspace manifests with the lockfile frozen. `pnpm deploy` is not used because it
# ignores pnpm-lock.yaml and picks the newest versions, some of which are ESM-only and cannot be require()d.
for manifest in package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc apps/*/package.json packages/*/package.json; do
  [ -f "$manifest" ] || continue
  mkdir -p "$STAGE/$(dirname "$manifest")"
  cp "$manifest" "$STAGE/$manifest"
done
# --ignore-scripts is not used: argon2, sharp and Prisma need their install scripts.
(cd "$STAGE" && CI=true pnpm install --prod --frozen-lockfile --node-linker=hoisted --filter "@imat/api...")
cp -r "$API/prisma" "$STAGE/prisma"

# The workspace libraries are links in this install: replace them with real folders holding their build output.
for lib in shared content; do
  rm -rf "$STAGE/node_modules/@imat/$lib"
  mkdir -p "$STAGE/node_modules/@imat/$lib"
  cp "packages/$lib/package.json" "$STAGE/node_modules/@imat/$lib/"
  cp -r "packages/$lib/dist" "$STAGE/node_modules/@imat/$lib/dist"
done

# The Prisma client is generated next to the @prisma/client it will be loaded from.
(cd "$STAGE" && ./node_modules/.bin/prisma generate --schema prisma/schema.prisma)

mv "$STAGE/node_modules" "$API/dist/node_modules"
node "$API/scripts/vercel-esm-to-cjs.cjs" "$API/dist/node_modules"

# Vercel uses dist/main.js as the function. Replace the app.listen() bootstrap with the request handler from
# vercel-entry.js, pointed at the files next to it.
sed "s#require('./dist/bootstrap')#require('./bootstrap')#" "$API/vercel-entry.js" > "$API/dist/main.js"
grep -q "require('./bootstrap')" "$API/dist/main.js"
rm -rf "$STAGE"
# Fail the build here, not at runtime, if anything still require()s an ES module.
if node --no-experimental-require-module -e 0 2>/dev/null; then
  (cd "$API/dist" && node --no-experimental-require-module -e "require('./bootstrap.js'); require(require.resolve('@fastify/middie', { paths: [process.cwd()] }))")
fi
echo "vercel-package: dist/node_modules ready"
