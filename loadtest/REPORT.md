# Load-test report — 1,000 concurrent exam takers (CR5)

**Result: passed.** 1,000 candidates logged in within 3 minutes, entered the exam within a minute, answered 60
questions each (2 saves per question) and submitted. p95 for every request type is far below the 1 s limit, no request
failed, and the database holds **all 60,000 final answers (0 lost, 0 wrong, 0 duplicates)**.

## What was run

- k6 (`loadtest/exam-day.js`), 1,000 virtual users, one iteration each: login (spread over 180 s) → everyone enters the
  room within 60 s → per question 2 saves + ~3 s think time + heartbeat every 30 s → submit.
- 131,016 requests, including 120,000 answer saves and a 63 KiB average "start" response (the whole exam).
- Stack: `docker-compose.prod.yml` — nginx, **4 API processes**, PgBouncer (transaction pooling, pool 40), Postgres 16
  (`synchronous_commit=on`), Redis 7, one worker.
- Check afterwards with `node dist/loadtest.js verify`: every answer is recomputed from the user and question number.

## Results (4 API processes)

| request                     | p50 ms | p95 ms | p99 ms | max ms |
| --------------------------- | -----: | -----: | -----: | -----: |
| login                       |     57 |     99 |    122 |    186 |
| start / resume (whole exam) |     26 |     45 |     57 |    120 |
| save answer                 |    5.4 |     10 |     16 |     98 |
| heartbeat                   |    7.4 |     14 |     20 |     64 |
| submit                      |     12 |     21 |     33 |     92 |
| all requests                |    5.6 |     12 |     36 |    186 |

Failed requests 0.000%, checks passed 100%, saves failed 0. Targets: p95 < 1 s, errors < 0.1%, 0 lost answers.

| container | peak CPU % (100% = one core) | peak RAM MiB |
| --------- | ---------------------------: | -----------: |
| api ×4    |                     49 to 55 |    301 – 315 |
| nginx     |                           19 |          102 |
| pgbouncer |                           37 |           15 |
| postgres  |                           90 |          221 |
| redis     |                            8 |           16 |
| worker    |                            4 |           97 |

Postgres saw at most 36 connections (7 active) thanks to PgBouncer. The load is spread evenly over the four API processes.

## Earlier runs, and what they taught us

1. **Two effective API processes** (nginx had resolved `api` before the replicas were scaled up): still passed — save p95
   17 ms, 0 failed, 60,000 / 60,000 stored. It showed that nginx kept stale replica addresses, so nginx now re-resolves the
   name every 5 seconds (no restart needed after scaling or redeploying).
2. One run was invalidated because the test PC went to sleep mid-run; the attempts then expired and the server
   correctly refused late saves (409). Not a system fault; re-run clean.

## Honest limits

- This ran on a developer PC (22 logical CPUs, Docker limited to 7.5 GB) with k6, nginx, the API, PgBouncer, Postgres and
  Redis sharing it. Real candidates are slower than 3 s per question and use browsers, so request rates here are harsher
  than a real exam; but network latency and the real server's disk are **not** represented.
- **Repeat this test on the real IR server (8 vCPU / 16 GB) before exam day**, with k6 run from a second machine.
- Images are not part of this run (their links are signed and cached by the browser; the room preloads them).
- Login rate limit per IP was raised for the test, because all virtual users share one IP.

## Re-run on 2026-11-25 (current code: scrolling room, admin features, live-rate worker)

Same machine and the same script as above, **4 API processes**. Everything passed.

| request                     | p50 ms | p95 ms | p99 ms | max ms |
| --------------------------- | -----: | -----: | -----: | -----: |
| login                       |     54 |     76 |     91 |    145 |
| start / resume (whole exam) |     28 |     52 |     69 |     96 |
| save answer                 |    5.4 |     11 |     17 |     97 |
| heartbeat                   |    7.3 |     14 |     19 |     92 |
| submit                      |     12 |     24 |     35 |     95 |
| all requests                |    5.6 |     13 |     40 |    145 |

131,020 requests, failed 0.000%, checks 100%, 120,000 saves, 0 failed. `loadtest.js verify`: **60,000 expected,
60,000 stored, 0 lost, 0 stale, 0 wrong, 0 duplicates**, 1,000 of 1,000 attempts submitted. Peak CPU: API 49 to 115%
per process, Postgres 90%, PgBouncer 37%, nginx 19%; at most 36 Postgres connections.

### Browsing load (`loadtest/browse.js`): 600 visitors/candidates + a few admins at once, 2 minutes

Landing page, public config and plans, candidate sign-in, "my exams / results / archive", and admin lists (dashboard,
exams, users, question bank, payments, rates, topics). About 83,000 requests.

| kind                                         | p50 ms | p95 ms | p99 ms |
| -------------------------------------------- | -----: | -----: | -----: |
| pages (nginx)                                |      1 |      9 |     28 |
| candidate API (me/exams, results, …)         |     38 |    318 |    772 |
| admin lists                                  |      2 |     24 |    605 |
| login (600 users signing in again and again) |    270 |  1,576 |  2,271 |

There were **no 5xx errors**. The failures that remain (about 1%) are all `429 Too Many Requests`: the anti-bot limits
(plans lookup per IP, five logins a minute per account) trip because every virtual user shares one IP and the admin
users share one account. That is the limiter working, not a fault; in the first run (limits as in production) the same
limiter produced 43,752 `429`s and zero `5xx`. Login p95 is high only because the test signs 600 people in again every
~30 s (about 20 a second); the exam-day pattern (1,000 in 3 minutes) gives p95 76 ms.

Still to do before exam day: repeat on the real server with k6 on a second machine (see "Honest limits").
