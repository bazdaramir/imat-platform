# Assumptions log

Append-only. Each entry: date · area · assumption · why. Blocking questions go to `OPEN_QUESTIONS.md`.

## 2026-11-15 — Stage 1

1. **Outbox capture is a PostgreSQL trigger, not a Prisma middleware.** §5.2 asks for a "Prisma middleware/extension hook". A trigger gives the same guarantee (same transaction, rolled back together) and additionally cannot be bypassed by raw SQL, seeds or `createMany`, which a Prisma extension can. `apps/api/prisma/migrations/*_constraints_and_outbox` defines `sync_outbox_capture()`; acceptance test 8 is in `apps/api/test/outbox.spec.ts`.
2. **Bookkeeping-only updates are not replicated.** An UPDATE that changes only `updated_at`/`last_login_at` writes no outbox row (logins would otherwise flood the sync).
3. **`user_tags` outbox rows use `user_id` as `entity_id`**; the full composite key is in the payload.
4. **Phone is required for candidates, optional for staff.** Admin accounts may not have a phone on file.
5. **`must_change_password` default:** `true` for admin-created staff accounts and password resets of staff; `false` for candidates (credentials are sent to them on Telegram and forcing a change would create support load). The checkbox on the user form overrides it per user. Bulk-imported candidates: `false`.
6. **Login lockout:** 5 consecutive failures → 5-minute lockout (Redis, per normalized username). Failures are counted within a 15-minute window. Rate limits (5/min per username, 20/min per IP, 100/min per session) are env-configurable; CI raises the per-IP limit because all tests come from one IP.
7. **Disabled-user login message** is shown only after the correct password (otherwise the generic "Invalid username or password").
8. **Session cookie `sid` is host-only.** In local dev both SPAs run on `localhost` (different ports) and therefore share the cookie jar — signing into one app signs the other out. Production uses separate hosts, so this only affects dev.
9. **Login response may include a bearer token** when `issueBearerToken: true` is sent (future Telegram/Bale Mini App). Browsers never request it.
10. **CSRF:** `X-Requested-With` is required on every cookie-authenticated mutating request (incl. login); bearer-authenticated requests are exempt.
11. **Bulk import:** max 5,000 rows / 5 MB; missing tags are created automatically (listed in the preview); duplicate usernames within the file flag the 2nd+ occurrence; rows are re-validated when the job runs (race with manual creation). Uploaded files may contain plaintext passwords, so they are deleted from storage when the import finishes or is cancelled. The credentials XLSX contains only auto-generated passwords, is downloadable once (Redis `GETDEL`) and expires after 24 h.
12. **Time-zone label:** CLDR has no "IRST" abbreviation for `en-GB`; `formatDateTime` shows `GMT+3:30` for Asia/Tehran (explicit and unambiguous).
13. **Mascot:** no placeholder art is shipped; slots render nothing until the client drops `login.svg`, `empty.svg`, … into `apps/*/public/assets/mascot/`.
14. **Brand colors:** placeholder indigo + amber ("potato") palette in `packages/ui/src/theme.css` until the client supplies its identity.
15. **"Client 5-subject" template section sizes** (Logic & GK 9, Bio 23, Chem 15, Phys 7, Math 6 = 60) are a guess mirroring the official IMAT; see OPEN_QUESTIONS.
16. **Typography check page** `/typography` exists in both apps (public, no data) to host the fixed strings used by the bidi/digit acceptance tests.
17. **Prisma drift:** the GIN index on `question_versions.plain_text` is created in raw SQL; Prisma cannot model it. When generating future migrations with `prisma migrate diff`, delete the generated `DROP INDEX "question_versions_plain_text_gin"` line.
18. **Integration tests use a dedicated `imat_test` database** and only run `prisma migrate deploy` (non-destructive) + table truncation; they refuse to run if the URL does not look like a test DB.
19. **Production image** ships the whole built workspace (simpler than `pnpm deploy`; ~500 MB). Optimise later if image size matters.
20. **Users are never hard-deleted in the UI** (deactivate instead); `deleted_at` exists for a future GDPR-style removal.
