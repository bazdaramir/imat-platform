# Dual-Region Architecture (IR primary, INTL fallback)

Status: **design approved (D1–D10); Stages 1–5 run IR-only; Stage 6 adds INTL.**
Code is dual-region-ready from Stage 1: UUID v7 keys, `region`/`home_region` columns, and the
transactional outbox already capture every replicated write.

---

## 1. Priorities that drive every decision

| #   | Decision                                                                                                                    | Consequence                                                                                                         |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| D1  | **Iranian candidates first.** IR is the primary system and source of truth; nothing on IR depends on anything outside Iran. | IR keeps working during "national internet" mode with zero foreign calls (no CDN, fonts, analytics, captcha, SaaS). |
| D2  | **Two independent domains**, not one domain + GeoDNS.                                                                       | See §2.                                                                                                             |
| D3  | INTL is a **lightweight fallback** (2 vCPU / 4 GB).                                                                         | Few foreign candidates; low cost.                                                                                   |
| D4  | Each candidate has a **`home_region`** and takes exams only there.                                                          | No conflicting writes → no multi-master.                                                                            |
| D5  | **One-way sync via transactional outbox**; IR initiates every connection.                                                   | Survives arbitrary-length outages; idempotent replay.                                                               |
| D6  | **Ranking policy per exam** (`PUBLISH_ON_TIME_MERGE_LATER` default, or `WAIT_FOR_ALL_REGIONS`).                             | Iranian candidates get results on time even if INTL is cut off.                                                     |
| D7  | **Stages 1–5 = complete Iran-only system.** Stage 6 (INTL) may be postponed.                                                | Value for Iran first; budget-safe.                                                                                  |

---

## 2. Domains & DNS — why two domains and not GeoDNS

One domain **per region**; inside it, both panels share the same host (client decision, 15 Nov 2026):

| Domain (region)    | DNS                                                                  | Paths                                                                                                                         | Reachable from                                                                                                              |
| ------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `exam.<brand>.ir`  | **Iranian authoritative DNS** (e.g. ArvanCloud/ParsPack nameservers) | `/login` single sign-in for everyone · `/` exam section (candidates) · `/admin/` admin section (staff, **IR only**) · `/api/` | Iran always (also during national-internet mode); abroad in normal times (provider must **not** geo-block foreign IPs — N6) |
| `exam.<brand>.com` | Foreign DNS                                                          | `/login`, `/` exam section · `/admin/` disabled on INTL (points to the IR admin URL, Stage 6)                                 | Abroad always; Iran only when international links are up                                                                    |

**One sign-in, two sections.** The sign-in page does not ask which panel: after authentication the user is
sent to their section by role (candidates → `/`, Super Admin / Question Designer → `/admin/`). The two
sections remain separate SPA bundles with separate menus; authorization is enforced by the API on every
route (`@Roles`), so sharing a host does not widen access. A shared host also means one session cookie per
browser (host-only `sid`), so one person is signed in as one account at a time.

Why not one domain with GeoDNS?

1. **A domain whose DNS is outside Iran does not resolve during national-internet mode.** Iranian resolvers cannot reach foreign authoritative servers, so a `.com` with foreign nameservers simply disappears for Iranian users.
2. **A domain whose DNS is inside Iran does not resolve abroad during a cut-off** — the reverse problem for INTL users.
3. **GeoDNS mis-routes** users on VPNs or public foreign resolvers (8.8.8.8, 1.1.1.1): an Iranian candidate on a VPN would be sent to INTL — where they are not allowed to start exams (`home_region`).
4. International domains of Iranian businesses were disrupted in Nov 2026 and Iranian authorities advise `.ir` for domestic services.
5. Extra cost ≈ one domain per year.

A single `.ir` with nameservers both inside and outside Iran was considered and **rejected as unverified/risky**; do not implement it unless the client asks after a real cut-off test.

UX: each login page shows a small link to the other region (`PEER_PUBLIC_URL`): on IR "Studying from abroad? Use exam.<brand>.com", on INTL "In Iran? Use exam.<brand>.ir".

---

## 3. Topology

```mermaid
flowchart LR
  subgraph IRAN["Iran (national network)"]
    CIR["Candidates in Iran"] -->|"exam.brand.ir (Iranian DNS)"| NIR
    ADM["Admins / designers"] -->|"exam.brand.ir/admin"| NIR
    subgraph IRVM["IR VM — primary / source of truth (4 vCPU · 8 GB)"]
      NIR["Nginx (TLS, SPAs, /api proxy)"] --> AIR["API ×2 (NestJS/Fastify)"]
      AIR --> PIR[("PostgreSQL 16")]
      AIR --> RIR[("Redis 7 · BullMQ")]
      WIR["Worker (BullMQ: imports, auto-submit, PDFs, **sync**)"] --> PIR
      WIR --> RIR
    end
    BIR[("Backup storage (same country)")]
    PIR -. "nightly pg_dump (encrypted)" .-> BIR
  end

  subgraph ABROAD["Abroad (EU / Turkey)"]
    CINTL["Candidates abroad"] -->|"exam.brand.com (foreign DNS)"| NINTL
    subgraph INTLVM["INTL VM — lightweight fallback (2 vCPU · 4 GB)"]
      NINTL["Nginx"] --> AINTL["API"]
      AINTL --> PINTL[("PostgreSQL 16")]
      AINTL --> RINTL[("Redis 7")]
    end
  end

  WIR == "push master data<br/>POST /internal/sync/ingest" ==> NINTL
  WIR == "pull INTL attempts<br/>GET /internal/sync/pull?after=id" ==> NINTL
  CIR -. "normal times only" .-> NINTL
  CINTL -. "normal times (N6)" .-> NIR
```

**IR initiates every connection** (push and pull). INTL never needs to reach IR, so a link that is only
open IR→abroad (common during partial disruption) is still enough.

---

## 4. Data ownership

Rule: **every row has exactly one writer region.** Nothing is ever written on both sides.

| Entity                                                                            | Written in    | Replicated to                         | Notes                                                                                                              |
| --------------------------------------------------------------------------------- | ------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `users`, `user_tags`, `tags`                                                      | IR            | INTL                                  | Includes `password_hash` so INTL candidates can log in. Admin edits made during a partition reach INTL after heal. |
| `subjects`, `source_exams`, `exam_templates`                                      | IR            | INTL                                  |                                                                                                                    |
| `questions`, `question_versions`, `question_tags`, `media` (+ files)              | IR            | INTL                                  | Only versions used by exams are needed on INTL; bank-only questions may be skipped (Stage 6 choice).               |
| `exams`, `exam_sections`, `exam_questions`, `exam_access_rules`                   | IR            | INTL                                  | Exam must be synced **before its window opens** (`exams.synced_to_intl_at`).                                       |
| `settings`                                                                        | IR            | INTL                                  | Region-specific keys (e.g. URLs) live in `.env`, not in `settings`.                                                |
| `attempts`, `attempt_answers`, `attempt_section_results` of **INTL-home** users   | INTL          | IR                                    | INTL scores them with the same deterministic `packages/shared` scoring.                                            |
| `attempts…` of **IR-home** users                                                  | IR            | INTL only as aggregates after release | Rankings/stats so INTL candidates see their rank.                                                                  |
| `exam_rankings`, `exam_ranking_runs`, `exam_stats`                                | IR (computed) | INTL (after release)                  |                                                                                                                    |
| `sessions`, `login_attempts`, `audit_log`, `import_jobs`, `export_jobs`, `sync_*` | local         | never                                 | Region-local operational data.                                                                                     |

**`home_region` rule** (D4): a candidate can **start** an attempt only where `home_region == REGION`.
On the other region they can log in and view published results; the exam list shows
"Please take exams at <home URL>". Admin sets `home_region` (default IR).

---

## 5. Outbox format & sync protocol

### 5.1 Capture (implemented in Stage 1)

`sync_outbox(id bigserial, entity, entity_id uuid, op UPSERT|DELETE, payload jsonb, created_at)`

Rows are written by a **PostgreSQL trigger** (`sync_outbox_capture`) on every replicated table, inside
the same transaction as the business write:

- rolls back together with the business write (tested: rollback → 0 rows);
- cannot be bypassed by raw SQL, seeds or future code paths;
- `payload` = full row (`to_jsonb(NEW)`), so receivers do full-row upserts;
- updates touching only bookkeeping columns (`updated_at`, `last_login_at`) are not captured;
- writes performed by the sync ingester run with `SET LOCAL app.sync_ingest = 'on'` and are **not**
  re-captured (no echo).

Stage 1 tables with triggers: `users`, `tags`, `user_tags` (keyed by `user_id`), `subjects`.
Later stages add their tables with one `CREATE TRIGGER … EXECUTE FUNCTION sync_outbox_capture('<table>', '<id col>')`.

### 5.2 Transport (Stage 6)

| Endpoint (on INTL)                                                                               | Caller               | Purpose                                                |
| ------------------------------------------------------------------------------------------------ | -------------------- | ------------------------------------------------------ |
| `POST /internal/sync/ingest` body `{ batch: [{id, entity, entityId, op, payload, createdAt}…] }` | IR worker            | Apply IR master data. Returns `{ appliedUpTo: <id> }`. |
| `GET /internal/sync/pull?after=<id>&limit=500`                                                   | IR worker            | Read INTL outbox (attempt data).                       |
| `POST /internal/sync/ack` body `{ upTo: <id> }`                                                  | IR worker            | Lets INTL prune its outbox.                            |
| `GET /internal/sync/status`                                                                      | IR worker / admin UI | Watermarks, lag, last error.                           |

- **Auth:** HMAC-SHA256 over `method + path + timestamp + sha256(body)` with `SYNC_SHARED_SECRET`,
  ±5 min clock window, plus mTLS where the provider allows; Nginx exposes `/internal/` **only to the peer IP**
  (public Nginx returns 404 today).
- **Ordering:** batches are applied in `id` order inside one transaction per batch; parents before children
  is guaranteed because the outbox id order is the commit order of the source.
- **Idempotency:** every payload is a full-row upsert keyed by UUID; `sync_inbox_dedup(entity, entity_id, version)`
  (version = source `updated_at` or outbox id) drops replays; a stale row (older `updated_at`) never overwrites a newer one.
- **Backoff:** exponential (5 s → 10 min cap) with jitter; `sync_state(peer, last_pushed_id, last_pulled_id, last_success_at, last_error)`
  persists progress, so the worker resumes exactly where it stopped after any outage length.
- **Lag alert:** sync lag > 10 min during an open exam → alert (Uptime Kuma / Prometheus).

---

## 6. Behaviour during a partition (international link down)

| Function                                    | IR side                                                                         | INTL side                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Candidate login                             | ✅                                                                              | ✅ (with the last replicated users/passwords)                       |
| Start / take / submit exam                  | ✅ IR-home users                                                                | ✅ INTL-home users **if the exam was synced before the cut**        |
| Answers saved                               | ✅ to IR DB                                                                     | ✅ to INTL DB (queued in INTL outbox)                               |
| Admin edits (users, tags, questions, exams) | ✅                                                                              | ❌ not visible on INTL until heal (admin panel exists only in IR)   |
| New exam created after the cut              | ✅ for IR candidates                                                            | ❌ not available on INTL until heal                                 |
| Results & ranking                           | ✅ published on time (default policy); ranks "Provisional" if INTL data missing | ✅ own score/report card (computed locally); rank shown after merge |
| Password reset by admin                     | ✅                                                                              | ❌ old password still valid on INTL until heal                      |

Operational rule: **publish & sync every exam well before its window** (admin exam page shows
"Synced to INTL at …" / "Pending"; publishing warns if not synced).

---

## 7. Ranking publication (`exams.ranking_policy`)

- **`PUBLISH_ON_TIME_MERGE_LATER` (default, Iran-first).** At `results_release_at` IR computes scores,
  report cards and ranks over all attempts it has. If the INTL watermark < `window_end` (INTL attempts may be
  missing), rankings are stored with `status = PROVISIONAL` and the UI shows "Provisional — attempts from abroad
  are still being merged". When the missing attempts arrive, IR recalculates automatically, writes a new
  `exam_ranking_runs` row, marks rankings `FINAL`, and logs the change. INTL candidates see their own score
  immediately on INTL and their rank once synced.
- **`WAIT_FOR_ALL_REGIONS`.** Report cards are released on each region at release time, but the rank shows
  "Pending synchronization" until all INTL attempts are received; a Super Admin can force-publish.
- **INTL not deployed (Stages 1–5):** policy is irrelevant; ranks are always `FINAL`.

Ranking method: standard competition ranking (1-2-2-4), ties share a rank (Stage 5 documents and tests it).

---

## 8. Failure scenarios

| Scenario                                              | Effect                                                                                                             | Mitigation / runbook                                                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Link down **before** exam window, exam already synced | Both sides run the exam normally.                                                                                  | Nothing; ranks provisional until heal (default policy).                                                                                                                 |
| Link down before window, exam **not** synced          | INTL candidates cannot take it.                                                                                    | Sync early (T-24 h checklist). If it happens: extend INTL candidates via a make-up exam or switch them temporarily to IR `home_region` (works if they can reach `.ir`). |
| Link down **during** the window                       | Each side keeps serving its own candidates; answers stored locally.                                                | Nothing to do; resync after heal.                                                                                                                                       |
| Link down **after** the window, before release        | IR publishes on time (provisional ranks).                                                                          | Ranks finalize automatically after heal.                                                                                                                                |
| Link heals                                            | Worker drains both outboxes from the stored watermarks.                                                            | Check "Sync status"; verify ranks became FINAL.                                                                                                                         |
| **IR server down**                                    | Iranian candidates cannot take exams (single primary). INTL keeps serving its users with last data.                | Restore from backup on a spare Iranian VM (RTO target 2 h); reschedule exam window if needed.                                                                           |
| **INTL server down**                                  | INTL-home candidates cannot take exams on INTL.                                                                    | If international link is up they can be switched to IR (`home_region=IR`, N6: IR not geo-blocked).                                                                      |
| Redis lost                                            | Sessions cache & queues rebuilt; sessions are in Postgres; delayed jobs re-created by lazy finalization (Stage 4). | Restart Redis.                                                                                                                                                          |
| Disk full / backup failure                            | Alert.                                                                                                             | Runbook §10.                                                                                                                                                            |

---

## 9. Backup topology

- IR: nightly `pg_dump -Fc` (14-day retention) + optional WAL archiving with pgBackRest; encrypted (age/GPG);
  copied to a **second storage in Iran** (different provider or bucket). Media/storage volume included.
- INTL: same nightly dump locally; IR additionally holds INTL attempt data through sync.
- **Monthly restore test** into a scratch VM, documented in the runbook with timing.

---

## 10. Runbook outline (to be completed in Stage 6)

1. Deploy / upgrade (`docker compose -f docker-compose.prod.yml up -d --build`, migrations via `migrate` service).
2. TLS certificates (Iranian CA or Let's Encrypt where reachable; renewal plan that works during a cut).
3. Exam-day checklist: T-24 h sync check, T-1 h health check, load-test smoke, on-call contacts.
4. Partition: how to recognise it (sync lag alert), what to tell candidates, what not to do (no INTL admin edits).
5. Heal: verify watermarks, ranking run FINAL, spot-check counts per region.
6. Restore from backup (IR / INTL), DNS change procedure (Iranian DNS panel), expected RTO/RPO.
7. Rotating `SYNC_SHARED_SECRET` and session invalidation.

## 11. Fairness between IR and INTL (CR-01 §7)

The client's concern: one side's exam ends while the other side is still taking it. These rules are part of the
design now; the code that enforces them lands in Stage 6. What is already true after Stage 4: the deadline is computed
by each server from UTC timestamps (`min(start + duration, window end)`), attempts carry `extra_minutes`, and
`exam_region_overrides` exists.

1. **One absolute time for everyone.** Exam windows are stored in UTC and are identical on both regions. Both servers
   run chrony/NTP; clock drift is monitored and alerts above 1 s. Each region enforces the deadline with its own
   clock, so a cut link changes nothing about timing.
2. **Exams are frozen once synced.** After an exam is synced to INTL, its questions, window and duration can change
   only while the link is up and the change syncs successfully (two-phase: apply on IR → confirmed by INTL → marked
   committed). With the link down the admin UI blocks the change and says why.
3. **No early leak.** For `AT_SCHEDULED_TIME` exams, `results_release_at` must be ≥ the latest window end over **all**
   regions (validated). Neither server shows scores, the answer key or statistics before that moment.
4. **Regional outage during an exam.** Options, in order of preference:
   - per-candidate extra time (`attempts.extra_minutes`, audit-logged) — already honoured by the engine;
   - a per-region window extension (`exam_region_overrides`); any extension moves `results_release_at` for all
     regions to ≥ the new latest end; with the link down the INTL override is applied by a signed ops command on the
     INTL server and synced later;
   - or moving affected candidates to the make-up exam (instant results, no rank).
5. **Late INTL data** merges into the ranking per `ranking_policy` (provisional → final).
6. **Chaos test (Stage 6):** cut the link mid-exam → both sides keep running and finish at the same UTC time → heal →
   no lost or duplicated attempts, ranking becomes final, nothing was visible before `results_release_at`.

## 12. Capacity notes (CR-01 §6, Stage 4)

- The exam room loads the whole exam once per attempt; switching questions needs no request. Per candidate the steady
  load is one debounced save per answer change plus one heartbeat every 30 s.
- Per region: nginx → 4+ API processes → PgBouncer (transaction pooling) → Postgres; Redis for sessions, queues and the
  per-exam content cache. nginx re-resolves the `api` name every 5 s, so scaling or redeploying API containers needs
  no nginx restart.
- Argon2id (19 MiB, t=2) runs behind a per-process gate (`ARGON2_CONCURRENCY`) so a login burst queues instead of
  exhausting memory. Candidates can log in early; sessions last the whole exam day.
- Targets: IR 8 vCPU / 16 GB (scale path 16 vCPU / 32 GB or Postgres on its own VM); INTL 2–4 vCPU / 4–8 GB.
  Measured numbers: `loadtest/REPORT.md`.
