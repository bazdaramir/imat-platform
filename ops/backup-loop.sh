#!/bin/sh
# Runs backup.sh every day at BACKUP_HOUR (UTC, default 22 = 01:30 Tehran) and writes a heartbeat file
# that the monitoring checks ("backup failure" alert = heartbeat older than 26 h).
set -u
: "${BACKUP_HOUR:=22}" "${BACKUP_DIR:=/backups}"
while true; do
  now=$(date -u +%H)
  if [ "$now" = "$BACKUP_HOUR" ] || [ "${BACKUP_NOW:-}" = "1" ]; then
    if /ops/backup.sh; then date -u +%s > "$BACKUP_DIR/HEARTBEAT"; else echo "[backup] FAILED" >&2; fi
    [ "${BACKUP_NOW:-}" = "1" ] && exit 0
    sleep 3700   # do not run twice in the same hour
  fi
  sleep 300
done
