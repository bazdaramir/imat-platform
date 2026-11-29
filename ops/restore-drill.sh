#!/bin/sh
# Restore drill (CR9): restores the newest (or a given) backup into a THROWAWAY Postgres, checks the
# integrity checksum, runs smoke queries and prints how long it took. Run it monthly and after changes
# to the backup setup; the time it prints is your real RTO for the database part.
#
#   BACKUP_DIR=./backups BACKUP_PASSPHRASE=... sh ops/restore-drill.sh [YYYYMMDD-HHMM]
#   LIVE_PG=imat-postgres-1  (optional) also compares row counts with the running database.
set -eu
: "${BACKUP_DIR:=./backups}" "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
stamp="${1:-$(cat "$BACKUP_DIR/LATEST")}"
base="$BACKUP_DIR/daily/imat-$stamp"
[ -f "$base.dump.enc" ] || base="$BACKUP_DIR/weekly/imat-$stamp"
[ -f "$base.dump.enc" ] || base="$BACKUP_DIR/monthly/imat-$stamp"
[ -f "$base.dump.enc" ] || { echo "No backup found for $stamp" >&2; exit 1; }

start=$(date +%s)
tmp=$(mktemp -d)
name="imat-restore-drill-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT

dec() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE; }
# Signature check first: a file that was damaged or changed is refused before it is decrypted.
verify() { # file
  [ -f "$1.mac" ] || { echo "[drill] $1 has no .mac signature (made by an older backup.sh)" >&2; return 1; }
  want=$(cat "$1.mac")
  got=$(openssl dgst -sha256 -mac HMAC -macopt "key:imat-backup-mac-v1:$BACKUP_PASSPHRASE" -r "$1" | cut -d' ' -f1)
  [ "$want" = "$got" ] || { echo "[drill] SIGNATURE MISMATCH for $1 (damaged, tampered with, or wrong passphrase)" >&2; return 1; }
}

echo "[drill] verifying signature of $stamp"
verify "$base.dump.enc" || { [ "${ALLOW_UNSIGNED:-}" = 1 ] || exit 1; }
echo "[drill] decrypting $stamp"
dec < "$base.dump.enc" > "$tmp/db.dump"
want=$(cat "$base.sha256")
got=$(sha256sum "$tmp/db.dump" | cut -d' ' -f1)
[ "$want" = "$got" ] || { echo "[drill] CHECKSUM MISMATCH (backup damaged or wrong passphrase)" >&2; exit 1; }
echo "[drill] checksum ok"

docker run -d --name "$name" -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=imat postgres:16-alpine >/dev/null
i=0; until docker exec "$name" pg_isready -U postgres -d imat >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "[drill] postgres did not start" >&2; exit 1; }; sleep 1; done
sleep 2
echo "[drill] restoring"
docker exec -i "$name" pg_restore -U postgres -d imat --no-owner --exit-on-error < "$tmp/db.dump"

q() { docker exec "$name" psql -U postgres -d imat -Atc "$1"; }
users=$(q "select count(*) from users")
exams=$(q "select count(*) from exams")
qv=$(q "select count(*) from question_versions")
answers=$(q "select count(*) from attempt_answers")
mig=$(q "select count(*) from _prisma_migrations where finished_at is not null")
echo "[drill] restored: users=$users exams=$exams question_versions=$qv answers=$answers migrations=$mig"
[ "$mig" -gt 0 ] || { echo "[drill] no applied migrations in the restore" >&2; exit 1; }

if [ -n "${LIVE_PG:-}" ]; then
  lq() { docker exec "$LIVE_PG" psql -U "${PGUSER:-imat}" -d "${PGDATABASE:-imat}" -Atc "$1"; }
  for t in users exams question_versions attempt_answers; do
    a=$(lq "select count(*) from $t"); b=$(q "select count(*) from $t")
    echo "[drill] $t live=$a restored=$b"
  done
fi

if [ -f "$base.storage.tar.enc" ]; then
  verify "$base.storage.tar.enc" || { [ "${ALLOW_UNSIGNED:-}" = 1 ] || exit 1; }
  files=$(dec < "$base.storage.tar.enc" | tar -tf - | wc -l | tr -d ' ')
  echo "[drill] media archive readable: $files entries"
fi
echo "[drill] OK in $(( $(date +%s) - start )) s"
