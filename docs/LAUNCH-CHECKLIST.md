# Launch checklist (updated 2026-11-25)

State of the system after the comprehensive test and review pass. "Verified" means an automated test or a live
check in this repository proves it; the commands are in the last section.

## 1. Verified in this pass

| Area                   | What was checked                                                                                                                                                                                          | Result   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Authorization          | `apps/api/test/route-sweep.spec.ts` discovers **every** route and checks: no session → 401; candidate → 403 on staff routes; designer → 403 on Super Admin routes                                         | ✅       |
| Public surface         | Only the listed routes are public (allow-list in the same test); a new public route fails the test until someone adds it on purpose                                                                       | ✅       |
| Pages in the browser   | `e2e/launch-sweep.spec.ts`: 30+ pages, light and dark: no script error, no console error, no CSP violation, no failed request, **zero** requests to other origins                                         | ✅       |
| Accessibility          | `e2e/a11y.spec.ts` (axe, WCAG 2 A/AA) on public, candidate and admin pages in both themes: no serious or critical finding                                                                                 | ✅       |
| Contrast tokens        | `packages/ui/src/theme.test.ts`: page, cards, gold text, status colours on their own tint, text on gold buttons, banner text, in both themes                                                              | ✅       |
| Dependencies           | `pnpm audit --prod`: `@fastify/static` upgraded to 10.x (3 advisories incl. one high); the rest are listed in section 3                                                                                   | ✅       |
| Caching                | Brand images under `/assets/` were cached for a year although their names never change → now only content-hashed files are immutable (nginx and single-service)                                           | ✅ fixed |
| Enumeration            | Public "is it taken?" checks for **phone and national ID** revealed who is registered → 20/min and 200/day per IP (username stays 60/min)                                                                 | ✅ fixed |
| Performance            | The candidate app loaded 1.5 MB (456 KB gzip) of script on the first page; pages are now loaded on demand (first load about half), admin 2.7 MB → split by page                                           | ✅ fixed |
| Accounts               | Forced password change for new and reset accounts, session cookie `HttpOnly` / `SameSite=Lax` / `Secure`, lockout per user+IP, CSRF header on every write                                                 | ✅       |
| Uploads                | Images are re-encoded (no SVG, no script), 10 MB and pixel limits; video goes through ffmpeg with a protocol whitelist                                                                                    | ✅       |
| Logs                   | Cookies, bearer tokens and tokens inside URLs are redacted; the audit log scrubs secrets                                                                                                                  | ✅       |
| Backups                | Encrypted daily dump + storage archive, weekly and monthly copies, second destination optional (see section 2)                                                                                            | ✅       |
| Admin control          | `apps/api/test/users.spec.ts` + `e2e/admin-accounts.spec.ts`: create, choose or generate a password, delete (guards: self, last Super Admin, designer 403), results list and report card of any candidate | ✅       |
| Exam room              | Scrolling view (default) and one-at-a-time view, navigator, answers, offline queue, resume, two tabs, time up: `e2e/exam-room.spec.ts`                                                                    | ✅       |
| Registration + receipt | `e2e/registration.spec.ts`: sign-up, plan, quote with the live rate, receipt upload, admin approval, candidate gets access                                                                                | ✅       |
| Full e2e               | 90+ Playwright tests against the production-style stack (nginx, 2 API, worker, Postgres, Redis): all green                                                                                                | ✅       |
| Single-service demo    | `render.yaml` + image tested locally: migrations, showcase data, SPA routing, both demo logins                                                                                                            | ✅       |

## 2. Still needed before the public launch

These need a decision, an account or a real server; none is a code defect.

| #   | Item                                                                                                                                                                                            | Who            |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | **Currency API**: done with the Navasan public feed (no key); decide whether to get an official key for production (see OPEN_QUESTIONS CR2-6)                                                   | owner          |
| 2   | Production servers (IR and INTL), DNS, real `.env` from `.env.example` (the server refuses placeholders), then `docker compose --profile tls up -d` for HTTPS (`docs/OPERATIONS.md` section 12) | operations     |
| 3   | **Load test on the real hardware** (target 1,000 concurrent; `loadtest/`) and the two-VM failover rehearsal                                                                                     | operations     |
| 4   | Backups: set `BACKUP_SECOND_DEST`, keep `BACKUP_PASSPHRASE` off the server, run `ops/restore-drill.sh` on the production host, alert when a daily dump is missing                               | operations     |
| 5   | Monitoring: add a notification channel (Telegram or e-mail) in Uptime Kuma for the API, worker and sync checks                                                                                  | operations     |
| 6   | **Penetration test** by a third party                                                                                                                                                           | client         |
| 7   | Real content: payment card and holder, plans and prices, universities, terms, privacy and **refund policy** text (CR-14), hero copy, brand colours                                              | client         |
| 8   | Decide on **self-service password reset**: there is none (needs SMS or e-mail); today the exam team issues a temporary password, the FAQ says so                                                | client         |
| 9   | No SMS or e-mail notifications exist (results, payment approval); candidates look in the app                                                                                                    | client         |
| 10  | eazm.ir mode mapping, Telegram quiz bot (separate project)                                                                                                                                      | client / later |

### Before the first real candidate: retire the demo and test accounts

```bash
# on the server, inside the API container (SYNC_SHARED_SECRET etc. are already in its environment)
docker compose exec api node dist/retire-demo.js          # dry run: lists accounts, changes nothing
docker compose exec api node dist/retire-demo.js --yes    # soft-deletes them and ends their sessions
```

With `--content` it also retires the three showcase exams and every question tagged `showcase` (dry run first; `--content --yes` applies it). The real exams come from `docs/IMPORT-EXAMS.md`: they stay drafts until their answer keys are added.

It removes the demo staff and candidates and the `e2e.*` / `pw.*` accounts, keeps the owner account (`SEED_ADMIN_USERNAME`)
and refuses to run if no other Super Admin would remain. Then review the demo **content** in the admin panel (sample questions,
exams, plans, universities, the sample video): the command only lists the counts. Production must run with `SEED_DEMO=false`
and `SHOWCASE=false` (the server refuses to start otherwise). The real owner signs in once and must choose a new password.

## 3. Known and accepted

| Advisory                                  | Why it is acceptable now                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `zod` 3 (memory use on very large arrays) | Request bodies are limited to 1 MB; upgrade to zod 4 is planned maintenance                                 |
| `react-router` 6 (open redirect)          | Every `next` destination passes `safeNextPath` (no `//`, no backslash); upgrade to 7 is planned maintenance |
| `@tiptap/core` 2 (prototype key in merge) | Only staff edit rich text; upgrade to 3 planned                                                             |
| `effect`, `deepmerge-ts`, `uuid`          | Reached only through the Prisma CLI and `exceljs`; not on a request path                                    |

## 4. Commands

```bash
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit
cd apps/api && npx vitest run                      # 195+ API tests, including route-sweep
docker compose -f docker-compose.prod.yml --env-file .env.ci up -d --build
CANDIDATE_URL=http://exam.localhost:8080 ADMIN_URL=http://exam.localhost:8080/admin npx playwright test
pnpm audit --prod
```
