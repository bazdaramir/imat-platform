# Deploying a test / presentation copy on Render

This puts the whole system on the internet for a client demo: one web service (the API, both web apps and the
background jobs in one container), a PostgreSQL database and a Redis (Key Value) instance. It is **not** the production
design (two servers, nginx, PgBouncer — see `docs/OPERATIONS.md`); it is the quickest way to let someone click through
every part.

> I (the assistant) cannot create the deployment for you: it needs your Render account. Everything it needs is in
> the repository (`render.yaml`, `docker/render.Dockerfile`, `docker/render-start.sh`); the steps below take about ten minutes.

## Steps

1. **Push** the repository to GitHub (already done: `bazdaramir/imat-platform`, branch `main`).
2. In Render: **New → Blueprint** → choose the repository. Render reads `render.yaml` and proposes: the web service
   `exam-abad`, the database `exam-abad-db` and the Key Value store `exam-abad-redis`.
3. Nothing to fill in: the demo passwords are already in `render.yaml` (see the table below). Change them in the service Environment tab if you want others.
4. **Apply.** The first start takes a few minutes: it builds the image, applies the migrations, creates the demo data and
   converts the sample video. Watch the service's **Logs** until you see `Showcase data created.` and the API is listening.
5. Open the service URL (`https://exam-abad.onrender.com` or the name Render gives it).

> The plan names in `render.yaml` (`starter`, `basic-256mb`) were written from memory of Render's current offer; if the
> dashboard shows different names or prices, pick the nearest ones. A **persistent disk** (for uploads, receipts and
> converted videos) and the memory ffmpeg/Chromium need are not available on the free plan.

## What the client finds

| Role                                                                | Username                                              | Password               |
| ------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------- |
| **Admin** (Super Admin, no forced password change)                  | `leila.moradi`                                        | `ExamAbad-Demo-2026!`  |
| **Candidate** (took Mock 1 and has results; Mock 2 is open to take) | `sara.ahmadi`                                         | `ExamAbad-Demo-2026!`  |
| Question designer                                                   | `nima.jafari`                                         | `ExamAbad-Demo-2026!`  |
| Other candidates (25 in all), other staff                           | `ali.ghasemi`, `maryam.zamani`, `hossein.mohammadi` … | `ExamAbad-Demo-2026!`  |
| Platform owner (asks for a new password at first sign-in)           | `admin`                                               | `ExamAbad-Admin-2026!` |

Sign in at **/login** (the landing page has the _Log in_ button); choose **Candidate** or **Admin** on the sign-in box. Data created for the demo:

- **Question bank:** 48 IMAT-style questions with explanations, in sub-topics under Biology, Chemistry, Physics, Mathematics,
  Logical reasoning and Reading skills & general knowledge.
- **Exams:** _Mock 1_ — finished, results and answer key released, taken by 20 candidates (rank, charts, review);
  _Mock 2_ — open now for 30 days, take it as a candidate; _Mock 3_ — opens in four days.
- **Registration:** three plans (€12 / €45 / €80), six universities, a demo card-to-card page and a fixed euro rate, so a
  new person can register end to end (any image works as a receipt) and the Super Admin can approve it.
- **Video:** a short sample clip on Mock 1, protected and watermarked with the viewer's name, national ID and username
  (the demo accounts have no national ID, so it shows "–" until one registers with an ID).
- Topic tree, tags, audit log, results exports (Excel/PDF) and the dashboards are all live.

## Good to know

- The shared demo password is public to everyone you give it to. Use a throw-away password and delete the deployment when the
  presentation is over. **Do not put real candidates on this deployment.**
- The service restarts on every deploy; the database and the disk survive. To start again from scratch, delete the database and
  the disk (or use the Render dashboard's "Manual deploy → clear"), then redeploy — the demo data is created once, on an empty database.
- Without a second server there is no INTL copy: the "Sync status" page says "single region".
- `/metrics` is switched off in this mode; `/healthz` is the health check.

## How it differs from the real deployment

| Real (two servers)                         | Render demo                             |
| ------------------------------------------ | --------------------------------------- |
| nginx, 4 API replicas, separate worker     | one container: API + worker + web apps  |
| PgBouncer, limited database role           | Render's database, owner role           |
| Backups, restore drill, second region      | Render's own database backups only      |
| Capacity for 1,000 simultaneous candidates | a few dozen at most — enough for a demo |
