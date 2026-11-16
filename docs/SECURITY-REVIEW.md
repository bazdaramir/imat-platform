# Security review (Stage 6)

Checked against the code and the test suite. "Test" = an automated test proves it.

| Area             | Control                                                                                                                                                                     | Evidence                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Passwords        | Argon2id (19 MiB, t=2), concurrency gate, lockout after 5 failures, per-user and per-IP login limits                                                                        | `auth.spec.ts`                                |
| Sessions         | Opaque 256-bit tokens, only a hash stored, HttpOnly + SameSite cookies, sliding expiry, revoke on disable                                                                   | `auth.spec.ts`                                |
| CSRF             | `X-Requested-With` required on every write                                                                                                                                  | `auth.spec.ts`                                |
| Roles            | Super Admin / Designer / Candidate enforced per route; designers never see phone numbers or national IDs (response filter)                                                  | `rbac.spec.ts`, `registration.spec.ts`        |
| Exam content     | Answer key and explanations never sent during an exam; results, review and key gated by release rules; images only through signed links                                     | `attempts.spec.ts`, `results.spec.ts`         |
| Registration     | Self-hosted captcha, per-IP and per-phone limits, uniqueness checks, receipts re-encoded and private                                                                        | `registration*.spec.ts`                       |
| Personal data    | National ID encrypted at rest (AES-256-GCM) + HMAC for uniqueness, masked in lists, audited reveal, **not replicated** to the international server                          | `registration.spec.ts`, `dual-region.spec.ts` |
| Server-to-server | HMAC-SHA256 over method, path, timestamp and body hash; 5-minute window; INTL accepts only master data, IR only attempts; nginx limits `/api/v1/internal/` to the peer's IP | `dual-region.spec.ts`                         |
| Injection / XSS  | Parameterised SQL (table names from a fixed allow-list in sync), sanitised question documents, KaTeX `trust:false`, CSP `default-src 'self'`                                | `content.test.ts`, e2e network audit          |
| Third parties    | No foreign runtime requests (fonts, KaTeX, MathLive, captcha are self-hosted)                                                                                               | `e2e/crawl.spec.ts`                           |
| Rate limiting    | Login, registration, public lookups; exam-room routes are session-bound and idempotent                                                                                      | tests above                                   |
| Secrets          | Only in `.env` (not in git); keys listed in `docs/OPERATIONS.md §8`                                                                                                         | review                                        |
| Backups          | Encrypted at rest (AES-256), checksum verified by the restore drill                                                                                                         | `ops/restore-drill.sh`                        |
| Audit            | Logins, payments, approvals, national-ID reveals, region extensions, extra time, exports                                                                                    | `audit_log`                                   |

## Known limits / follow-ups

- TLS termination is documented but not enforced by the compose file (provider load balancer or certificates mounted in nginx). Choose per hosting.
- The sync link is HMAC-authenticated but not mutually TLS-authenticated; add mTLS if the provider supports it.
- WAL archiving (point-in-time recovery) is not set up; nightly dumps give RPO 24 h on the main server.
- The Bonbast response format is unverified until a key exists (a wrong format makes the rate fall back to the manual one).
- No penetration test has been done; recommended before public launch.
