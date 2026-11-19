# Load test (CR5: 1,000 concurrent exam takers)

What it proves: with 1,000 candidates logging in within 3 minutes, entering the exam within a minute and answering
every question, `p95 < 1 s` for save / start / heartbeat, error rate `< 0.1%`, and **0 lost answers**.

All data is fake: users `lt.0001 … lt.1000` (password `LoadTest123`) and one exam titled `LOADTEST exam`.

## Run it (against the production compose stack)

```bash
# 1. Stack up (4 API replicas + PgBouncer + nginx). Use your real .env or .env.ci for a throwaway stack.
docker compose -p imat -f docker-compose.prod.yml --env-file .env.ci up -d --build

# 2. Fake candidates + a 60-question exam (idempotent for users; creates a new exam each time).
docker compose -p imat -f docker-compose.prod.yml --env-file .env.ci run --rm --no-deps \
  -e DATABASE_URL=postgresql://imat:ci-only-password@postgres:5432/imat \
  -e LT_USERS=1000 -e LT_QUESTIONS=60 migrate node dist/loadtest.js seed

# 3. Watch the machine (optional, second terminal)
bash loadtest/monitor.sh loadtest/out/metrics.csv

# 4. Run k6 inside the compose network (no ports, no host noise).
docker run --rm -i --network imat_default \
  -e BASE_URL=http://nginx -e HOST_HEADER=exam.localhost -e VUS=1000 \
  -v "$PWD/loadtest:/loadtest" grafana/k6 run --summary-export /loadtest/out/summary.json /loadtest/exam-day.js

# 5. Prove nothing was lost: recomputes every answer from the user number and question number.
docker compose -p imat -f docker-compose.prod.yml --env-file .env.ci run --rm --no-deps \
  -e DATABASE_URL=postgresql://imat:ci-only-password@postgres:5432/imat \
  migrate node dist/loadtest.js verify
```

The throwaway `.env.ci` raises the login-per-IP limit (all virtual users share one IP). On a real stack keep the
production limits and run k6 from several machines, or temporarily raise `RATE_LIMIT_LOGIN_IP_PER_MIN`.

## Knobs

| Variable         | Default | Meaning                                                                    |
| ---------------- | ------- | -------------------------------------------------------------------------- |
| `VUS`            | 1000    | candidates (needs `lt.0001 … lt.VUS`)                                      |
| `LOGIN_SPREAD_S` | 180     | logins are spread randomly over this many seconds (the 3-minute burst)     |
| `START_SPREAD_S` | 60      | after logging in, everyone enters the room within this window              |
| `THINK_S`        | 3       | average seconds per question (real candidates are slower; this is harsher) |

Each question is saved twice (a first pick, then the final choice), so a run does ~2 × 60 × 1,000 = 120,000 saves,
plus a heartbeat every 30 s per candidate.

See `REPORT.md` for the latest result and the hardware it ran on.

## Cleaning up afterwards

The seed step creates 1,000 `lt.*` candidates and a LOADTEST exam. Remove them with `ops/trim-loadtest-data.sql` (staging / throw-away database only).
