# Incident response and security routine

Short, practical procedures for the exam team. Keep a printed copy and a copy outside the server.

## 1. Roles

- **Security contact:** the owner of the platform (named in `/.well-known/security.txt`, set `SECURITY_CONTACT`). One person is enough; name a deputy.
- Everyone can report a suspicion to the security contact at any time; nobody is blamed for a false alarm.

## 2. If you think the site was hacked

1. **Stay calm. Take a copy first** (do not clean anything yet): `docker compose logs --no-color > incident-logs.txt`, a database dump (`ops/backup.sh`), and a snapshot of the server from the hosting panel. Copies go to a different machine.
2. **Contain.** Put the site in maintenance (stop `nginx`: `docker compose stop nginx`) or cut the server from the network in the hosting panel. Disable suspicious staff accounts (Admin → Users → Deactivate; **Revoke sessions**).
3. **Rotate everything from a clean computer**: server and hosting passwords, SSH keys, `.env` secrets (`SIGNING_SECRET`, `NATIONAL_ID_*` need a planned re-encryption: ask the developers first), database and Redis passwords, backup passphrase, the registrar and e-mail accounts, GitHub. Reset staff passwords and **Reset two-step sign-in** for each staff account.
4. **End every session:** `docker compose exec redis redis-cli -a "$REDIS_PASSWORD" FLUSHDB` and `update sessions set revoked_at = now() where revoked_at is null` in Postgres.
5. **Find the way in** before restoring: the audit log (Admin → Audit Log: logins, role changes, exports), `docker compose logs api nginx`, files changed recently (`docker diff <container>`), new users or roles (`select username, role, created_at from users order by created_at desc limit 20`), new cron/SSH keys on the host.
6. **Look for backdoors:** unknown staff accounts, new SSH keys, scheduled jobs, modified images (`docker image ls`, rebuild from the repository instead of trusting a running container).
7. **Restore on a clean server** from the last backup made BEFORE the break-in, with code freshly pulled from the repository (`ops/restore-drill.sh` verifies the signature and integrity; docs/RESTORE.md).
8. **Scope the leak:** which data (candidates' names, phones, national IDs, receipts, results), whose, since when (audit log + backups).
9. **Notify:** affected candidates; the hosting provider; the payment/receipt channel if relevant; the authorities as the law requires (in Iran: Cyber Police (FATA) and the national CERT, MAHER; in the EU: the data-protection authority within 72 hours). If the site was flagged as dangerous, request a review in Google Search Console afterwards.
10. **Post-mortem** within a week: what happened, why, what changes. Add a regression test for the cause.

## 3. Handling a reported vulnerability (service levels)

| Severity | Triage   | Fix or mitigation |
| -------- | -------- | ----------------- |
| Critical | same day | 24 hours          |
| High     | 2 days   | 7 days            |
| Medium   | 1 week   | 30 days           |
| Low      | 1 month  | next release      |

Every fix gets a test that fails without it (see `apps/api/test/*`), then a line in `CHANGELOG.md`. The open list lives in the latest `docs/SECURITY-AUDIT-*.md`.

## 4. Security routine

- **Daily:** Uptime Kuma alerts, the backup ran (`/backups/LATEST`), failed sign-ins in the audit log.
- **Weekly:** merge Dependabot pull requests; the Security workflow (audit, secret scan, image scan) must be green; OS security updates on the host.
- **Monthly:** staff and admin account review (remove people who left), `node tools/security-probe.mjs` against staging, SSL Labs and securityheaders.com, `ops/restore-drill.sh`.
- **Quarterly:** go through `docs/SECURITY-CHECKLIST-AUDIT-*.md` again; rotate sensitive keys; review DNS records and sub-domains.
- **Yearly:** independent penetration test; review this plan; rehearse an incident.
- **After every big change:** rescan and re-run the test suites.

## 5. Staff leaving

Same day: deactivate the account (Admin → Users), **Revoke sessions**, remove from GitHub, the hosting panel and the registrar; rotate any shared secret they knew.
