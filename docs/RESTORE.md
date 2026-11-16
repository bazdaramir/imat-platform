# Restore and handover

Goal: the whole system can be rebuilt from zero with the repository, the environment file and one backup.

## What you need

1. The git repository (tagged release) — compose files, nginx config, migrations, seeds, runbooks.
2. The `.env` of that server (kept by the client and the developers, **not** in git).
3. A backup: `imat-YYYYMMDD-HHMM.dump.enc`, `….storage.tar.enc`, `….sha256` and the `BACKUP_PASSPHRASE`.

## Practise it (monthly) — the restore drill

```bash
BACKUP_DIR=./backups BACKUP_PASSPHRASE=… LIVE_PG=imat-postgres-1 sh ops/restore-drill.sh
```

It decrypts the newest backup, checks its checksum, restores it into a throw-away Postgres, runs smoke queries
(users, exams, question versions, answers, applied migrations), compares counts with the live database and
prints the time taken. A wrong passphrase or a damaged file stops with an error. Record the date and time taken in the ops log.

Last run (development machine, 1,050 users, 157,821 answers): **12 s**, all counts equal.

## Restore for real (database lost)

1. New VM with Docker; clone the repository at the deployed tag; put `.env` in place.
2. Start only the data services: `docker compose -f docker-compose.prod.yml up -d postgres redis`.
3. Decrypt and restore:

   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in backups/daily/imat-<stamp>.dump.enc -out db.dump
   docker compose -f docker-compose.prod.yml exec -T postgres pg_restore -U imat -d imat --clean --if-exists --no-owner < db.dump
   ```

4. Media: `openssl enc -d … -in imat-<stamp>.storage.tar.enc | docker run --rm -i -v imat_storage:/data/storage alpine tar -C /data/storage -xf -`
5. `docker compose -f docker-compose.prod.yml up -d --build` (migrations bring the schema fully up to date).
6. Check: sign in as admin, open an exam, answer-save test with a test candidate, Sync status healthy.
7. **IR restored while INTL kept running:** INTL attempts are pulled back automatically. If INTL itself was lost, restore it from its own backup or
   rebuild it empty and use _Sync status → Queue a full copy_ on IR.

Targets: RTO 2 hours (new VM + restore), RPO 24 hours for the main server (nightly backup; attempts of the other
region are copied continuously), better if WAL archiving is added later.

## Handover checklist

- [ ] Repository access for the client's account; protected `main`; release tags `v1.x`.
- [ ] `.env` files and the secrets listed in `docs/OPERATIONS.md §5` stored by both parties.
- [ ] Backup passphrase held by the client **and** the developers; second-location copy verified.
- [ ] Monthly restore drill scheduled; last result recorded.
- [ ] Runbook read by the on-call person; contacts for hosting, DNS and the developers.
