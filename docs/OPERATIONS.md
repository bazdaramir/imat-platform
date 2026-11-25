# Operations runbook

For the person on duty. Commands assume the repository folder on the server and a `.env` file next to
`docker-compose.prod.yml` (start from `.env.example`). Everything below is the same for IR and INTL; the region
is decided by `REGION` in `.env`.

## 1. Deploy and update

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --build   # first time and every update
docker compose -f docker-compose.prod.yml ps                              # everything "healthy"
```

- Migrations run automatically (the one-shot `migrate` service) before the API starts. Roll back = deploy the previous
  git tag; never edit the database by hand.
- nginx re-resolves the API containers every 5 seconds, so scaling (`API_REPLICAS=4`) or recreating API containers
  needs no nginx restart.
- Releases are git tags (`v1.x.y`); keep `CHANGELOG.md` current.

## 2. First connection of the two servers

1. Both `.env` files: the same `SYNC_SHARED_SECRET` (long random), `PEER_URL` on **IR** = the INTL site URL,
   `PEER_IP` on **INTL** = IR's public IP (nginx lets only that address reach `/api/v1/internal/`).
2. Start both stacks. On IR open **Admin → Sync status → Queue a full copy**; the worker sends everything (users,
   questions, images, exams). Watch "Changes waiting to be sent" fall to 0.
3. Check on INTL: sign in as a test candidate who lives abroad, open _My Exams_.

## 3. Exam-day checklist

| When             | Check                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T−24 h           | Exam published and **"Fully copied to the international server"** (exam page → Schedule & scoring → Two servers). Sync status: healthy, 0 waiting, clock difference < 1 s. |
| T−24 h           | A test candidate on each server can open the exam page. Backups of the last night exist (`backups/LATEST`).                                                                |
| T−1 h            | `docker compose ps` all healthy; disk > 20 % free; Uptime Kuma green; Sync status healthy.                                                                                 |
| T−10 min         | Tell candidates to log in now (sessions last all day).                                                                                                                     |
| During           | Watch Uptime Kuma and Sync status. Do **not** edit the exam, do not deploy.                                                                                                |
| After the window | Results are released at the set time by the worker (or "Publish results"). Rank shows _Provisional_ until the other server's attempts are merged.                          |
| Next morning     | Sync status: nothing waiting; ranking run FINAL (exam → Results tab); take a manual backup.                                                                                |

## 4. When the link between the servers is cut

Recognise it: Sync status says **The link is down**, "Changes waiting" grows, alert "sync lag > 10 min".

- Both sides keep serving their own candidates. Answers are saved locally on each server.
- **Do not** edit exams, users or questions on either side. Shared exams are locked on the main server while the link
  is down (the page says why). Drafts are not affected.
- If the cut hurt one side during the exam, give it more time (exam page → _Two servers_ → Extend, choose the server,
  the new end and the reason). The results release of both sides moves to after the latest end. If the main server
  cannot reach INTL, run on the INTL server (signature made on the main server):

  ```bash
  # on IR
  pnpm ops sign extend-window <examId> INTL 2026-11-20T18:30:00Z      # prints a signature
  # on INTL
  pnpm ops extend-window --exam <examId> --region INTL --until 2026-11-20T18:30:00Z --reason "link down" --signature <sig>
  # one candidate
  pnpm ops sign extra-time <attemptId> 15   /   pnpm ops extra-time --attempt <id> --minutes 15 --reason "…" --signature <sig>
  ```

  Repeat the extension on the main server after the link is back, so both agree.

- Results: IR releases on time. If the other server's attempts are missing the rank shows _Provisional_.

**Heal:** nothing to do. The worker resumes from its saved position, sends the waiting changes, fetches the other
side's attempts and recomputes the ranking. Verify: Sync status shows 0 waiting and a recent "received up to";
the exam's ranking run is FINAL; attempt counts match (Results tab vs. the other server).
If a ranking policy is _wait for all regions_ and the other side cannot be recovered, a Super Admin can press
**Publish results** with force (API `force: true`) to treat the ranking as final.

## 5. Backups

- Service `backup` writes an encrypted dump of the database and an archive of the media every night
  (`BACKUP_HOUR`, UTC) into `./backups/{daily,weekly,monthly}` (14 daily, 8 weekly, 6 monthly) and a heartbeat file.
- `BACKUP_SECOND_DEST` (rsync target at **another provider/data centre**) receives a copy after each run. A failed
  second copy makes the job fail loudly.
- **The passphrase (`BACKUP_PASSPHRASE`) and the application keys (`NATIONAL_ID_KEY`, `NATIONAL_ID_HMAC_KEY`,
  `SYNC_SHARED_SECRET`, `SIGNING_SECRET`) must be stored outside the server** — one copy with the client, one with
  the development team. Without them a backup is useless.
- INTL attempt data is copied to IR by the sync, so IR's backup contains it.
- Alert: heartbeat older than 26 h (add an Uptime Kuma "push" or file check), disk space, sync lag.

## 6. Restore

See `docs/RESTORE.md`. Practise it **monthly** with `ops/restore-drill.sh` (about 12 seconds on the test data).

## 7. Time

Both servers must run chrony/NTP (`timedatectl` shows "synchronized: yes"). The sync status shows the measured
clock difference; above 1 second is flagged. Exam windows are absolute UTC times, identical on both sides.

## 8. Secrets and rotation

- Rotate `SYNC_SHARED_SECRET` on both servers at the same time (restart `api`, `worker`); signed requests older than
  5 minutes are refused anyway.
- Changing `NATIONAL_ID_KEY` makes stored IDs unreadable: never change it without re-encrypting.
- After a suspected leak: rotate `SIGNING_SECRET` (image links), `CAPTCHA_SECRET`, reset admin passwords, check the audit log.

## 9. Monitoring

- Uptime Kuma (SSH tunnel to port 3001): `/healthz` of each site, TCP of Postgres and Redis.
- Prometheus metrics at `/metrics` (blocked from the internet): `imat_sync_lag_seconds`, `imat_sync_outbox_pending`,
  `imat_sync_link_up`, `imat_sync_clock_skew_ms` plus the default process metrics.
- Alerts to configure: sync lag > 600 s during an open exam, link down > 5 min, backup heartbeat > 26 h, disk > 80 %,
  clock skew > 1000 ms.

## 10. Videos (Stage 7)

- Uploads and HLS output live in the `storage` volume (`videos/<id>/`), IR only; they are in the nightly storage backup, so watch disk space (roughly 0.6-1 GB per video hour; measure on real material).
- Conversion runs in the `worker` container, one video at a time. A stuck or failed one shows in Admin -> Videos with the ffmpeg error; use Retry (the source is kept until a conversion succeeds).
- Nothing to configure for HTTPS beyond the normal site setup; the upload route accepts 2.2 GB (nginx) and `VIDEO_MAX_MB` (API).

## 11. Security settings (November 2026 review)

- `REDIS_PASSWORD` is required; the API refuses to start in production with placeholder or short secrets, `COOKIE_SECURE=false` or `SEED_DEMO=true` (the error lists what is wrong). Generate every secret with `openssl rand -base64 48`; all of `SIGNING_SECRET`, `NATIONAL_ID_KEY`, `NATIONAL_ID_HMAC_KEY` and `CAPTCHA_SECRET` must differ.
- Behind a provider load balancer set `TRUSTED_PROXY` to its address so rate limits use the real client address. Without one, leave it unset. See `docs/SECURITY-AUDIT-2026-11.md`.
- Watch the audit log for many `auth.login_failed` rows from one address; lockouts are per username and address.

- `APP_DB_PASSWORD` (required): the API and worker connect as the limited role `imat_app`; the `migrate` step creates it and refreshes its rights after every migration. To rotate it, change the value in `.env` and run `docker compose up -d` (migrate, pgbouncer, api and worker pick it up).

## 12. TLS (HTTPS) and two-step sign-in (security audit, November 2026)

**HTTPS.** The site only works over HTTPS (the session cookie is `Secure` and carries the `__Host-` prefix). Point the domain's DNS A record at the server, open ports 80 and 443, then in `.env` set `SITE_HOST=exam.example.com`, `HTTP_PORT=127.0.0.1:8081`, `TRUSTED_PROXY=172.16.0.0/12`, `ACME_EMAIL=you@example.com`, and run:

```bash
docker compose -f docker-compose.prod.yml --profile tls up -d
```

Caddy gets and renews the Let's Encrypt certificate by itself, redirects HTTP to HTTPS and speaks TLS 1.2/1.3 only. Check from another machine: `curl -sI https://exam.example.com | grep -i strict-transport` and `testssl.sh --fast exam.example.com` (grade A expected). To try the set-up on a laptop with a throw-away certificate: `docker compose -f docker-compose.prod.yml --profile tls-local up -d caddy-local`, then open `https://localhost:8443` (the browser warns about the certificate, that is expected).

**Two-step sign-in (TOTP).** `MFA_ENFORCE=true` is the default in `docker-compose.prod.yml` and the API refuses to start in production without it. Every staff account (Super Admin, Question Designer) must set up an authenticator app (Google/Microsoft Authenticator, Aegis, 1Password…) at its first sign-in; nothing else in the panel opens until it is done. Ten one-time recovery codes are shown once. Lost phone: a Super Admin opens the person's page and uses **Reset two-step sign-in**; the person sets it up again at the next sign-in. If the only Super Admin loses both phone and recovery codes, reset it on the server:

```bash
docker compose exec postgres psql -U imat -d imat -c "update users set totp_secret_enc=null, totp_enabled_at=null, totp_recovery_hashes='{}' where username='admin'"
```

Staff passwords need 12+ characters and may not be a common password (candidates keep 8).

**Backups are signed.** `ops/backup.sh` adds an HMAC-SHA256 file (`*.mac`) next to every encrypted backup; `ops/restore-drill.sh` verifies it before decrypting, so a damaged or tampered file is refused. Backups made before this change have no `.mac` (use `ALLOW_UNSIGNED=1` once for them).

**Second backup copy is append-only.** `ops/backup.sh` copies to `BACKUP_SECOND_DEST` with `rsync --ignore-existing` (no `--delete`): a hacker who controls this server cannot erase the remote copies through it. Old copies on the remote are pruned there (for example a cron on the remote host: `find /srv/imat -name 'imat-*' -mtime +90 -delete`), ideally with a read-only snapshot or object-lock on the remote side.
