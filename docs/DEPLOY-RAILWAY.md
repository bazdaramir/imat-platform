# Deploying the demo on Railway

Same single-container image as Render (`docker/render.Dockerfile`): the API, both web apps and the background jobs in one
service, plus Railway's PostgreSQL and Redis. `railway.json` tells Railway which Dockerfile to build and which health
check to use. This is a **presentation** deployment, not the production design (see `docs/OPERATIONS.md`).

## What is created

| Piece       | Railway resource                   | Notes                                                   |
| ----------- | ---------------------------------- | ------------------------------------------------------- |
| `exam-abad` | service built from this repository | public domain, health check `/healthz`                  |
| `Postgres`  | database plugin                    | `DATABASE_URL` is referenced from the app               |
| `Redis`     | database plugin                    | `REDIS_URL` is referenced from the app                  |
| volume      | mounted at `/data/storage`         | receipts, images and converted videos survive redeploys |

## Variables of the app service

`NODE_ENV=production`, `REGION=IR`, `BRAND_NAME=Exam Abad`, `COOKIE_SECURE=true`, `RUN_WORKER=true`,
`RAILWAY_RUN_UID=0` (lets the container write to the volume), `SHOWCASE=true`, `SEED_DEMO=true`,
`SEED_ADMIN_USERNAME=admin`, the two demo passwords, four random secrets (`SIGNING_SECRET`, `NATIONAL_ID_KEY`,
`NATIONAL_ID_HMAC_KEY`, `CAPTCHA_SECRET`), `DATABASE_URL` and `REDIS_URL` as references to the two plugins. The public
address is taken from `RAILWAY_PUBLIC_DOMAIN` by `docker/render-start.sh`.

## Accounts the client can use

| Role                | Username       | Password                                                              |
| ------------------- | -------------- | --------------------------------------------------------------------- |
| Admin (Super Admin) | `leila.moradi` | `ExamAbad-Demo-2026!`                                                 |
| Candidate           | `sara.ahmadi`  | `ExamAbad-Demo-2026!`                                                 |
| Question designer   | `nima.jafari`  | `ExamAbad-Demo-2026!`                                                 |
| Platform owner      | `admin`        | `ExamAbad-Admin-2026!` (asks for a new password at the first sign-in) |

Sign in at `/login` (the _Log in_ button on the front page). The demo data (48 questions, three exams, results for 20
candidates, plans, universities, a sample video) is created once, on the first start.

## Redeploying and resetting

Push to the connected branch or run `railway up`. To start from scratch, delete the Postgres data and the volume content,
then redeploy; the showcase is only created on an empty database. Delete the project when the presentation is over: the
demo password is shared and public to whoever has it. Do not put real candidates on it.

## The deployment made on 2026-11-21

Project `exam-abad` (services `exam-abad`, `Postgres`, `Redis`, one volume on `/data/storage`), public address
`https://exam-abad-production-0d600b22.up.railway.app`. It builds with `RAILWAY_DOCKERFILE_PATH=docker/render.Dockerfile`
(set as a variable because Railway picked its own builder for the repository root). Checked live: all pages answer, the
three logins work, the sample video plays with the watermark, no console errors. Redeploy with `railway up --service exam-abad`.
