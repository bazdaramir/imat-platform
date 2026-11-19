# Brand: Exam Abad

- **Name:** Exam Abad (`BRAND_NAME` in `.env`; shown in the header of every page, the front page, e-mails/exports).
- **Logo:** the potato in its graduation cap and pixel sunglasses — `apps/*/public/assets/logo.png` (header mark),
  `favicon.png` (browser tab) and `assets/potato.png` / `assets/mascot/*.png` (illustrations: sign-in page, empty states).
  They were cut out of the supplied picture (white background removed). To replace them, drop new files with the
  same names into both apps' `public/assets` folders.
- **The walking potato:** `WalkingPotato` (packages/ui) strolls along the bottom of every page (front page, sign-in,
  candidate and admin areas — not inside the exam room), swings its legs and arms, stops, turns around at the
  edges, and hops and says a tip when clicked. It never takes a click from a button or link, stands still for people who
  prefer reduced motion, and candidates can switch it off in **Profile → Our potato** (saved in the browser only).
  Tips are in `SAYINGS` in `WalkingPotato.tsx`.
- Colours and fonts are still the placeholders in `packages/ui/src/theme.css` until the client sends them.

## Demo data

The demo seed now creates **25 candidates** (21 generated, 3 abroad, 1 with a Persian name) plus the staff accounts.
Load tests create 1,000 extra `lt.*\` candidates; remove them again with `ops/trim-loadtest-data.sql`. To bring a demo
or test database back to the small sensible state (25 candidates, no test exams/plans/tags), use `ops/reset-demo-data.sql`
— **only on a throw-away database**, it deletes every candidate that is not in the demo list.
