# Stage 2C — Saving and archiving questions

## What was built

**Archive and restore (API)**

- `PATCH /admin/questions/:id/status` (`{ status }`) — archive, restore, draft ↔ ready, without a new version (status is not part of the content).
- `POST /admin/questions/bulk` (`{ ids[≤200], action: archive｜restore｜ready｜draft｜delete }`) — one audit entry per action.
- `GET /admin/questions/counts` — numbers for the tabs.
- The bank list **hides the archive by default**: no filter = drafts + ready; `status=ARCHIVED` = the archive; `status=ALL` = everything.
- An **archived question cannot be added to an exam**; one that is already in an exam stays (exams keep their immutable copy), and the exam can still be saved.

**Question bank (admin)**

- Tabs **Working set · Drafts · Ready · Archive · Everything**, each with a live count.
- A checkbox on every row, "select all on this page", and a toolbar: Archive / Restore, Mark ready, Mark draft, Delete (with confirmation).
- A one-click Archive / Restore button on every row.

**Editor (admin)**

- **Unsaved-changes state** in the header ("All changes saved" / "Unsaved changes" / "Backed up in this browser at …").
- **Local backup while you type** (browser storage, every 1.5 s after a change). Come back after a crash, a closed tab or a reload and the page offers to **restore** or **discard** it. The backup is removed on save.
- **Ctrl+S** saves from anywhere in the editor; leaving with unsaved changes (Back, Cancel, closing the tab) asks first.
- **Save & new** for entering many questions in a row (the last topic is remembered).
- **Archive / Restore from archive** button in the header (saves your edits and archives in one step) and a banner on archived questions.
- **Number of options 3–7**: a 3 4 5 6 7 selector (the default stays 5). Reducing asks before dropping options that contain text. The API still refuses more than 7.

**Front page.** The public front page is the site's main page: `/` shows it to anyone not signed in (signed-in users land in their own area).

## How to test

```bash
pnpm lint && pnpm test:unit && pnpm --filter @imat/api test            # API: 192 tests (question-archive.spec.ts: 5)
CANDIDATE_URL=… ADMIN_URL=… pnpm e2e                                    # includes e2e/question-archive.spec.ts
```

By hand: Admin → Question Bank → tick a few questions → Archive → open the Archive tab → Restore. New question → choose 6 options →
type → wait two seconds → reload the page → "Restore it".

## Notes / not done

- The local backup is per browser (storage of that browser); it is not shared between devices. A server-side draft would create a version at every autosave, which the versioning rules avoid.
- More than 7 options is a deliberate limit of the change request (3–7); the labels A–G and the database rule are built around it. Say if the client wants more.
- Trash/undelete for deleted questions does not exist; archive is the safe alternative.
