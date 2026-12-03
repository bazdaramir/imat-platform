# Changelog

All notable changes. Versions are git tags.

## Staff two-step sign-in removed, launch recheck (3 December 2026)

- **Two-step sign-in (TOTP) removed** at the owner's request: set-up page, recovery codes, Settings card, "Reset two-step sign-in" and `MFA_ENFORCE` are gone; migration `20261203090000_remove_staff_mfa` drops the stored secrets. Staff sign in with username and password (12+ characters, lockout, new-address alerts stay).
- **Dev tools:** vitest 4, vite 6.4, cross-spawn 7.1 override; `pnpm audit --prod` clean.
- Security checklist rechecked: score 91 (item 48 is now an owner-accepted risk).

## CR-03: second client feedback round (25–29 November 2026)

- **Telegram only:** "Get an account" and "Message us on Telegram" lead to @examabadsupport; sign-in help and "Forgot password" too; `/register` leads to pricing while sign-up is closed; no price, euro or Toman in public texts.
- **Editable:** "How it works" steps, feature cards, section headings, an optional hero line, report card rules; preview of unsaved texts.
- **Report card:** per-subject table (percentage, score out of 20, rank, tarāz, status, others' lowest/highest/average, IMAT points), answer-sheet grid, printable; the same for admins, with the time of each answer.
- **Ranking:** filter by several university tags, rank inside the filter, sorting; Excel and PDF follow it.
- **Candidates:** list of finished exams, problem reports with replies (new admin page), Telegram username, support line.
- **Live correction** within 15 s, naming the questions; a removed option clears that answer. **Recalculate** runs in the background with progress.
- Answer keys as `q,answer` CSV files; self-hosted Vazirmatn for the Persian interface (since replaced by Estedad).
- "Forgot your password?" only tells the visitor whom to message on Telegram; online sign-up stays an admin switch, off by default, and while it is off the public API returns no plan prices.
- Database migration `20261130090000_cr03`.

## Client feedback, November 2026

Status per item (Persian, for the client): `docs/CLIENT-FEEDBACK-2026-11.md`.

- **Editable from the admin panel** (Site content): home page texts in English and Persian, pricing list, FAQ, footer, potato bubble, system messages, contact links, switches (Persian interface, show prices). Audit-logged.
- **No fixed price, no public sign-up:** pricing says prices vary and links to the admin on Telegram; online registration and card payment are closed by default (migration) and can be reopened in the registration settings.
- **Exams:** a question correction can be applied to the exams that use it, including running ones (the exam room reloads it; answers stay); **Recalculate** button; IMAT score column; highest/lowest score and percent, best percent per subject; ranking Excel/PDF filtered by university; university field on accounts; Super Admin answer sheet per candidate and exam.
- **Persian interface** (optional, exam content stays English). **Landing:** new client stills, no visible image edge, constant-speed subject strip, potato fully visible at the bottom, formulas card removed. **Hosting and running costs:** `docs/HOSTING-AND-COSTS.md`.

## Checklist audit follow-up

- Security alerts (new admin, role raised, MFA reset, staff sign-in from a new address, lockout, export, payment burst, 5xx spike) to log, Audit Log and an optional webhook; password pepper; optional ClamAV scan of uploads (tested against real clamd with EICAR); Postgres slow-query/DDL logging; SBOM (CycloneDX) script and CI artifact; commit-signing helper. See docs/SECURITY-CHECKLIST-AUDIT-2026-11-26.md (92/100).

## Security audit: every finding closed

- **Two-step sign-in (TOTP) for staff** (VULN-001): authenticator app, QR set-up in Settings or on a forced set-up page, 10 one-time recovery codes (hashed), each 30-second code works once (replay refused), encrypted secret (AES-GCM), wrong codes count towards the lockout and a right password cannot reset the counter, a Super Admin can reset a lost device. `MFA_ENFORCE` is required in production; a staff session without it can only reach the set-up routes. Tests: `apps/api/test/mfa.spec.ts`, `e2e/mfa.spec.ts`.
- **TLS** (VULN-002): `docker compose --profile tls up -d` puts Caddy (automatic Let's Encrypt, TLS 1.2/1.3, redirect) in front of nginx; `--profile tls-local` for a laptop check. See `docs/OPERATIONS.md` section 12.
- **Dependencies** (VULN-004): zod 4, react-router 7, Tiptap 3; `pnpm audit --prod` reports nothing; CI audits weekly and on every push, Dependabot opens the updates.
- **Passwords** (VULN-010): staff 12+ characters, common and trivial passwords refused for everyone, generated staff passwords are 16 characters. **Session cookie** `__Host-sid` over HTTPS (VULN-014).
- **CSP** (VULN-011): `style-src 'self'` (no `unsafe-inline` for style elements; inline hero animations and Tiptap's injected CSS moved into stylesheets); only style attributes keep `style-src-attr 'unsafe-inline'`.
- **Backups** (VULN-013): encrypt-then-MAC (HMAC-SHA256 .mac files), verified before restore. **CI** (VULN-009): Actions pinned to commit SHAs, Dependabot, weekly security workflow. **PDF** (VULN-008): the document cannot run script (CSP meta) on top of offline. **Demo passwords** (VULN-012): no password literals in the deploy files (generated).

## Security audit (first pass)

- Full audit with evidence: `docs/SECURITY-AUDIT-2026-11-25.md` (score 78/100; no Critical finding; TLS and admin MFA are the open items). Dynamic probe: `tools/security-probe.mjs`.
- Fixed: spreadsheet formula injection in the results Excel (names starting with = + - @), HSTS / Permissions-Policy / COOP missing on HTML pages (nginx add_header inheritance), probe paths such as /.env answering 200, the PDF browser now runs offline, approving a receipt no longer re-activates an account that staff disabled, CI token read-only.
- Euro rate: live first, last received rate as the fallback, manual only when forced; payment review guide.

## Real exams, answer-key guard, demo content removal

- Eight IMAT mock exams from the previous platform (60 questions each, with formulas) are in `apps/api/data/exams` and load with `node dist/import-exams.js` (`IMPORT_EXAMS=true` on the demo deployments); see `docs/IMPORT-EXAMS.md`. The source has no answer key and no pictures: questions are drafts tagged `no-answer-key` / `missing-figure`, and **an exam with unkeyed questions cannot be published**. A `keys.json` file turns them into ready, keyed exams.
- `retire-demo --content` retires the three showcase exams and the showcase questions along with the demo accounts.

## Launch pass: admin control, scrolling exam room, demo clean-up

- Exam room: all questions on one scrolling page by default (switch to one-at-a-time, remembered); the navigator scrolls to a question; forward-only exams stay one at a time.
- Admin (Super Admin): delete an account (soft delete: no sign-in, hidden, username/phone/national ID freed, results and audit kept, never yourself or the last Super Admin), choose a new password for any account (or generate one), and open every candidate's results list and full report card whatever the release setting. New routes: `DELETE /admin/users/:id`, `POST /admin/users/:id/reset-password` with optional `{password}`, `GET /admin/users/:id/results[/:examId]`.
- `pnpm --filter @imat/api retire-demo` (`node dist/retire-demo.js [--yes]`): lists, then retires, the demo and e2e accounts before the real launch; dry run by default; refuses to leave no Super Admin.
- Admin: export a whole exam as JSON (settings, sections, questions, correct answers, explanations, images; no candidate data) next to the existing PDF with and without the answer key (Results tab; migration `20261125120000`). Question picker: select all shown, clear, and pick N at random from the bank.
- Performance: phones, small tablets and weak devices get light sprite clouds instead of the WebGL shader, no scroll/pointer parallax and fewer particles; scrolling exam-room cards are skipped by the browser while off screen. Measured with `node e2e/perf-probe.mjs`.
- Hero: a lost or failed WebGL cloud canvas is hidden instead of leaving a white box; lighter render scale.
- Pricing shows the Toman amount under the euro price (live rate).
- Deployment: single-VPS compose with Caddy and its own port (`docker-compose.vps.yml`, `docs/DEPLOY-VPS.md`); Render blueprint on the free plan.

## Live euro rate, one demo plan, sticky-bar fix

- Automatic EUR to Toman rate from the Navasan public feed (`RATE_PROVIDER=NAVASAN`, no key); Bonbast kept as an option. New enum value `NAVASAN` (migration `20261121120000`), parser tested against a captured real answer.
- Demo data: a single plan "IMAT Mock Plan" at EUR 30; the live rate replaces the pinned manual one.
- Landing: the bar that appears on scroll was half off the right edge (framer-motion overrode its translateX) and hid the Register button; it is centred with a flex row now.
- Railway deployment files and docs.

## CR-02: animated landing page, potato easter eggs, new theme tokens

- Public landing at `/`: full-screen hero ("Study island" scene, day and dusk), marquee, how-it-works timeline, self-playing exam-room demo, IMAT format count-ups, sample report card, features, live pricing from the active plans, FAQ, final call to action.
- Logo easter eggs (hover sprint, five-click cap toss, typing "potato", Konami stampede, console greeting): off in the exam room, sign-up, forced password change and the admin app; Super Admin switch in Settings.
- Theme tokens from CR-02 (warm paper + gold / warm dark) across both apps; toggle with circular reveal; choice saved as `ea-theme`.
- Demo deployment: fixed demo accounts in `render.yaml`, fake national IDs on the showcase candidates so the video watermark is complete.

## Theme: white + amber-gold, Light / Dark

- The approved palette now drives both apps: tokens in `packages/ui/src/theme.css` (gold fills, dark-amber text on light, gold text on dark, dark text on gold buttons, hero banners in deep amber), a Light / Dark toggle in the candidate and admin headers, the landing page and the sign-in pages.
- Dark mode follows `prefers-color-scheme` until the visitor chooses; the choice is saved in the browser. `/theme-init.js` sets it before first paint (no flash, CSP-safe).
- Tests: token contrast (WCAG AA) in `packages/ui/src/theme.test.ts`, toggle e2e in `e2e/theme-toggle.spec.ts`.

## Unreleased (stages 1–7 complete; first production release is v1.0.0)

- **Presentation** Showcase data (`SHOWCASE=true`: 48 questions, three exams with results for 20 candidates, plans, universities, sample video), Render blueprint and single-service image (`docs/DEPLOY-RENDER.md`), theme preview page at `/theme-preview` (`docs/THEME-PREVIEW.md`), watermark larger and fainter; walking potato removed for now.
- **Brand** Exam Abad name and potato logo in every header and as favicon; a walking potato (legs, arms, hop and tips) on every page, switchable in the profile; demo seed reduced to 25 candidates; SQL scripts to trim load-test and test data. See `docs/BRAND.md`.
- **Results redesign** Results overview (summary, trend with values, score cards), report card (score gauge, rank and percentile, answer split, you vs average vs best, by section/topic with table), review with filters and a question navigator, archive as a timeline.
- **Hardening** The application uses a limited database role (`imat_app`, data only); an admin password reset always forces a new password.
- **Front polish** Front page gets a live product preview (exam room + report card) and a closing call to action; My Exams is grouped (next up, open now, coming up, finished with show-all and search); the admin dashboard shows quick actions, open and upcoming exams, question-bank counts, waiting payments and recent activity.
- **Stage 2C** Question archive and saving: archive/restore and bulk actions, status tabs with counts, archive hidden by default and not addable to exams, editor with local backup + restore, Ctrl+S, unsaved-changes guard, Save & new, 3–7 option selector. See `docs/STAGE-2C.md`.
- **Motion** One shared animation layer (`motion.css`, `Reveal`): text and boxes rise in on scroll, staged hero entrance, page-enter on every screen, hover lift and press feedback; fully disabled for reduced motion. See `docs/MOTION.md`.
- **Security review** Client-IP spoofing fixed, production refuses placeholder secrets, per-address lockout, Redis password, log and audit redaction, dependency upgrades (sharp, mathlive, katex), ffmpeg protocol whitelist. See `docs/SECURITY-AUDIT-2026-11.md`.
- **Front page** Public landing page at `/` with the single sign-in (candidates and staff), sign-up entry, live plans, FAQ; sign out returns to it. See `docs/LANDING.md`.
- **Stage 7** Exam-analysis video: upload, ffmpeg to HLS AES-128 (720p/480p), guarded key, 5-minute playlist tokens, moving watermark with name, national ID and username, admin Videos page, candidate Videos. Migration `20261119090000_video_module`.
- **Stage 2B** Topic tree: unlimited depth, drag and drop, archive/delete rules, searchable picker, bank filter by subtree with counts, exam sections linked to topics, report card by topic. Migration `20261118090000_topic_tree`.
- **Stage 6** Dual-region sync (IR ⇄ INTL), provisional → final rankings, region extensions and extra time, operator commands, sync status page, encrypted backups and restore drill, runbooks.
- **Stages 3B + 1B** Exam types and release rules; self-registration with card-to-card payment, plans, universities, euro rate, payments queue.
- **Stage 5** Scoring, ranking, report cards, review, archive, Excel/PDF exports.
- **Stage 4** Exam room, attempt engine, 1,000-user load test.
- **Stages 1–3** Foundation and auth, question bank and editor, exam builder, candidate exam list.
