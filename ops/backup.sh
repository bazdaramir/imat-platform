#!/bin/sh
# Nightly encrypted backup (CR9 / ARCHITECTURE-DUAL-REGION §9).
#   Database: pg_dump -Fc          Media/exports: tar of STORAGE_DIR
#   Retention: 14 daily, 8 weekly (Sundays), 6 monthly (1st of the month)
#   Second copy: BACKUP_SECOND_DEST (rsync/scp target, e.g. backup@dc2.example:/srv/imat) when set.
# Encrypted with AES-256 (openssl) using BACKUP_PASSPHRASE, then signed (encrypt-then-MAC: HMAC-SHA256 over the
# ciphertext in a .mac file), so a damaged or tampered file is refused BEFORE anything is decrypted or restored. Keep the passphrase OUTSIDE this server
# (the client and the development team each hold a copy) — without it a backup cannot be read.
set -eu

: "${PGHOST:=postgres}" "${PGUSER:=imat}" "${PGDATABASE:=imat}"
: "${BACKUP_DIR:=/backups}" "${STORAGE_DIR:=/data/storage}"
: "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
: "${KEEP_DAILY:=14}" "${KEEP_WEEKLY:=8}" "${KEEP_MONTHLY:=6}"

stamp=$(date -u +%Y%m%d-%H%M)
dow=$(date -u +%u)   # 7 = Sunday
dom=$(date -u +%d)
mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

umask 077 # backups are readable by their owner only
enc() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE; }
# The MAC key is derived from the passphrase with a fixed label, so it differs from the encryption key material.
mac() { openssl dgst -sha256 -mac HMAC -macopt "key:imat-backup-mac-v1:$BACKUP_PASSPHRASE" -r "$1" | cut -d' ' -f1 > "$1.mac"; }

echo "[backup] dumping $PGDATABASE@$PGHOST"
pg_dump -h "$PGHOST" -U "$PGUSER" -Fc "$PGDATABASE" > "$tmp/db.dump"
db="$BACKUP_DIR/daily/imat-$stamp.dump.enc"
enc < "$tmp/db.dump" > "$db"
mac "$db"

st="$BACKUP_DIR/daily/imat-$stamp.storage.tar.enc"
if [ -d "$STORAGE_DIR" ]; then
  tar -C "$STORAGE_DIR" -cf - . | enc > "$st"
  mac "$st"
else
  echo "[backup] no storage dir, skipping media"
fi

# A checksum of the plain dump lets the restore drill prove the copy is intact.
( cd "$tmp" && sha256sum db.dump | cut -d' ' -f1 ) > "$BACKUP_DIR/daily/imat-$stamp.sha256"

[ "$dow" = "7" ] && cp "$BACKUP_DIR"/daily/imat-"$stamp".* "$BACKUP_DIR/weekly/"
[ "$dom" = "01" ] && cp "$BACKUP_DIR"/daily/imat-"$stamp".* "$BACKUP_DIR/monthly/"

# retention: keep the newest N dumps per tier (and the files that belong to them)
prune() { # dir keep
  ls -1 "$1"/imat-*.dump.enc 2>/dev/null | sort -r | tail -n +"$(( $2 + 1 ))" | while read -r f; do
    base=${f%.dump.enc}; rm -f "$base".dump.enc "$base".dump.enc.mac "$base".storage.tar.enc "$base".storage.tar.enc.mac "$base".sha256
  done
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"
prune "$BACKUP_DIR/monthly" "$KEEP_MONTHLY"

echo "$stamp" > "$BACKUP_DIR/LATEST"

if [ -n "${BACKUP_SECOND_DEST:-}" ]; then
  echo "[backup] copying to second location $BACKUP_SECOND_DEST"
  rsync -a --ignore-existing --exclude LATEST "$BACKUP_DIR/" "$BACKUP_SECOND_DEST/" && rsync -a "$BACKUP_DIR/LATEST" "$BACKUP_SECOND_DEST/LATEST" || { echo "[backup] SECOND COPY FAILED" >&2; exit 2; }
fi
echo "[backup] done: $db ($(wc -c < "$db") bytes)"
