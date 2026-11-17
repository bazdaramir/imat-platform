# Stage 7 — Exam-analysis video with national-ID watermark (CR-01 §8)

## What was built

**Pipeline.** A Super Admin uploads an MP4 (also MOV, MKV, WebM; up to `VIDEO_MAX_MB`, default 2 GB). The file is
streamed to disk, never held in memory. The worker (`ffmpeg`, one job at a time) converts it to **HLS with AES-128**:
720p and 480p (never upscaled), 6-second segments, one random key per video. The playlists point at the key
endpoint, not at a file. The source is deleted once the conversion worked. Status in the admin list:
_Waiting → Processing → Ready / Failed_ (failed videos can be retried).

**Protection**

| Layer                | How                                                                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No download link     | There is no MP4 URL anywhere. Only `hls/` files are served; the source, key file and storage paths are not reachable (tested with traversal attempts).                                                                        |
| Short-lived playlist | The playlist link carries a token bound to one video and one user, valid 5 minutes (`VIDEO_TOKEN_TTL_S`); the player renews it every 4 minutes while playing.                                                                 |
| Guarded key          | `GET /api/v1/video/:id/key` needs a live session **and** the same access as the player; `Cache-Control: no-store`. Unpublishing cuts the key off at once (already-loaded segments stop being useful after the tab closes).    |
| Access               | A candidate sees a video only when it is **published** and they match its **exam** (the exam is enabled for them, same rule as My Exams) **or one of its tags**. No exam and no tag = nobody. Everyone else gets a plain 404. |
| Watermark            | A canvas inside the player container (so it also shows in full screen): `{full_name} · {national_id} · {username}`, semi-transparent, **moves to a random place every 5–10 s**. Full national ID by default.                  |
| Player hardening     | Right-click disabled, no native download/PiP/remote-playback buttons, native full screen replaced by the container's own (the native one would drop the overlay). If the watermark is hidden or removed, playback stops.      |
| Audit                | Upload, update, publish, retry, delete, watermark settings and every play (once per play, not per renewal).                                                                                                                   |

**Settings (Admin → Videos).** Global watermark template and national-ID masking (_full_ or _last 4 digits_);
a template can be overridden per video. Only `{full_name}`, `{national_id}`, `{username}` are accepted.

**Admin UI.** Videos page: upload (title, exam, tags, optional template), live status, preview with your own
watermark, publish/unpublish, retry, delete. **Candidate UI.** _Videos_ in the menu: list and player with a notice that
the video carries the viewer's name and national ID.

**Infrastructure.** `ffmpeg` is in the API image; nginx has a dedicated upload location (2.2 GB, unbuffered) and the
CSP allows `media-src 'self' blob:`. Migration `20261119090000_video_module`.

## Be clear with the client

A visible watermark **deters** sharing and **identifies who leaked** a screen recording, because the overlay is in
the recording. It does **not** stop screen recording, and a technically skilled user can hide an overlay with the
browser's developer tools (the player pauses if it notices, but that is a speed bump, not a lock). A burned-in,
per-user re-encoded watermark is far stronger and costs CPU and storage for every viewer; it was left out on
purpose, as agreed in CR-01. On an iPhone the page's own full-screen button is not available (iOS allows only
native full screen, which would drop the overlay), so candidates watch inline there.

## How to test

```bash
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm --filter @imat/api test       # API: 175 tests (videos.spec.ts: 12)
docker compose -f docker-compose.prod.yml --env-file .env.ci up -d --build           # image now contains ffmpeg
CANDIDATE_URL=http://exam.localhost:8080 ADMIN_URL=http://exam.localhost:8080/admin pnpm e2e
```

`e2e/videos.spec.ts` uses real ffmpeg: it uploads `e2e/fixtures/sample.mp4` (14 s test pattern), waits for _Ready_,
publishes, plays it as a candidate (the encrypted stream is really decoded and advances), checks that the watermark
is painted, that no media URL is in the page, and that hiding the watermark stops playback. API tests use a fake
transcoder and cover access rules, masking, tokens (tamper, expiry, other video), key guard and cleanup.

By hand: Admin → Videos → Upload → wait for _Ready_ → Preview → Publish; sign in as a candidate who has the tag →
Videos → play; watch the name and ID move every few seconds.

## What is left / assumptions

- **Videos live only on the IR server.** They are not synced to INTL (size) and national IDs are not replicated
  there either, so international candidates watch through the IR site. Say so to the client; a copy to INTL is a
  later decision that needs a bandwidth/storage budget.
- Storage: the HLS output is roughly 0.6–1 GB per video hour at these settings (rough estimate, not measured on
  real lectures). Backups include the `storage` volume, so size the backup disk accordingly. Confirm the expected
  total volume with the client (open question 10).
- Transcoding speed was not measured on production hardware; `veryfast` x264 on a few vCPUs is usually near
  real time. Run one long file on the IR server before exam day.
- A revoked access still lets an already-open player finish its current token (≤ 5 minutes of segments).
- Per-user burned-in watermarking, DRM (Widevine/FairPlay) and Iranian object storage are future options.
