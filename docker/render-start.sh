#!/bin/sh
# Start script of the single-service image: derive the public URLs, migrate, seed, run.
set -e
# Render sets RENDER_EXTERNAL_URL (https://<name>.onrender.com); an own domain can override PUBLIC_BASE_URL.
if [ -n "$RENDER_EXTERNAL_URL" ]; then
  : "${PUBLIC_BASE_URL:=$RENDER_EXTERNAL_URL}"
  : "${ADMIN_BASE_URL:=$RENDER_EXTERNAL_URL/admin}"
  export PUBLIC_BASE_URL ADMIN_BASE_URL
fi
# Railway sets RAILWAY_PUBLIC_DOMAIN (host name only).
if [ -n "$RAILWAY_PUBLIC_DOMAIN" ]; then
  : "${PUBLIC_BASE_URL:=https://$RAILWAY_PUBLIC_DOMAIN}"
  : "${ADMIN_BASE_URL:=https://$RAILWAY_PUBLIC_DOMAIN/admin}"
  export PUBLIC_BASE_URL ADMIN_BASE_URL
fi
echo "Applying migrations…"
./node_modules/.bin/prisma migrate deploy
node dist/seed.js
# Real exams from the previous platform (data/exams); idempotent. Off unless asked.
if [ "$IMPORT_EXAMS" = "true" ]; then node dist/import-exams.js; fi
exec node --enable-source-maps dist/main.js
