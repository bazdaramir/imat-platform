# Stage 6 — Dual-region sync, fairness, backups

## What was built

**Sync (IR drives, INTL answers)** — `apps/api/src/sync/`

- **IR → INTL**: every change to master data (users, tags, subjects/topics, questions and versions, images **with their files**, exams, sections,
  access rules, region extensions, plans, universities) is captured by a database trigger into the outbox in the same transaction. The worker sends it in
  size-bounded, ordered batches, signed with HMAC-SHA256. INTL applies each row as an idempotent full-row upsert (a stale row never overwrites a newer one).
  National IDs are stripped: they never leave IR.
- **INTL → IR**: attempts and answers of INTL candidates come back through a keyset change feed (`updated_at`, key). A finished attempt never becomes unfinished; a higher `client_seq` wins.
- **Ranks back to INTL**: after each ranking run IR sends INTL's candidates' ranks and the exam statistics.
- Progress is saved (position in the outbox, feed cursors); outages of any length resume exactly where they stopped. Failures back off 5 s → 10 min with jitter.
- _Queue a full copy_ (first connection or restoring INTL) re-sends everything parent-first; safe to repeat.

**Ranking policy** — results are published on time on IR. While INTL attempts may still be missing the ranking is **provisional**
(`exam_ranking_runs` records each run); after the other side is merged it is recomputed and becomes **final**.
With _wait for all regions_ the rank stays hidden until then ("will appear when merged"); a Super Admin can force it.

**Fairness after an outage (CR6)**

- One absolute UTC window on both servers; the sync status measures the clock difference (flag above 1 s).
- Exams already shared with INTL **cannot be edited while the link is down** (drafts can).
- _Extend one region_ (`exam_region_overrides`): that region's candidates may start/finish later; the results release of every region moves to after the latest end (audited).
- _Extra time for one candidate_ (audited, reopens a finished attempt).
- Signed operator commands for the INTL server when the admin panel cannot reach it: `pnpm ops extend-window | extra-time`.
- Nothing is visible anywhere before the release time: INTL keeps its old copy of the exam until the link heals.

**Operations (CR9)** — encrypted nightly backups (14 daily / 8 weekly / 6 monthly, second location), restore drill (`ops/restore-drill.sh`, 12 s on test data),
`docs/OPERATIONS.md`, `docs/RESTORE.md`, `docs/SECURITY-REVIEW.md`, ADRs, changelog; nginx lets only the peer reach `/api/v1/internal/`; Prometheus gauges for sync lag, pending changes, link state and clock skew;
admin **Sync status** page.

## How to test

```bash
pnpm lint && pnpm typecheck
pnpm test:api         # dual-region.spec.ts runs TWO apps with two databases and a switchable in-process link
pnpm e2e              # admin Sync status and the "Two servers" card
sh ops/restore-drill.sh   # after a backup exists
```

The chaos test (`apps/api/test/dual-region.spec.ts`): replicate → cut the link during an open exam → both sides take and submit their exams → IR publishes on time with a
provisional rank → INTL still shows nothing → heal → exactly the same attempts/answers on both sides (no loss, no duplicates), the ranking becomes final and INTL's candidate sees the final rank; repeating or replaying the feed changes nothing.

## What is left

- A true two-VM rehearsal (network cut with a firewall rule) on the real servers before exam day, and TLS/DNS for both domains.
- Video lessons with the national-ID watermark (optional Stage 7, waits for the client's go-ahead).
- Topic tree UI (2B).
