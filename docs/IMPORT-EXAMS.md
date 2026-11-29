# Importing the exams from the previous platform

Eight printed exams (`printform*.html`) were converted into `apps/api/data/exams/mock-01.json` … `mock-08.json`
(60 questions each: logical reasoning and general knowledge, biology, chemistry, mathematics, physics; 100 minutes).

```bash
node tools/parse-eazm.mjs "<folder with the printform files>"   # re-create the JSON (dev machine, needs the workspace)
node dist/import-exams.js                                       # load them (inside the API container / on the server)
```

The deployment files run the import on start when `IMPORT_EXAMS=true` (the single-service demo, the VPS compose, Render).
For the production compose run it once by hand: `docker compose exec api node dist/import-exams.js`.
It is idempotent: an exam that already exists is skipped.

## What is missing in the source, and what that means

- **There is no answer key** in the printed pages. Until you provide one the questions are stored as **drafts**, tagged
  `no-answer-key`, with a placeholder (option A) as the correct answer, and **the exam cannot be published** (the server
  refuses). Nothing can reach a candidate by mistake.
- **Pictures are not included** (the HTML only points at files on the old server). 16 questions have one; each is tagged
  `missing-figure` and shows "[Figure missing: upload the image …]" where the picture belongs. Upload the image in the
  question editor and remove that line.
- The two PDF files are not imported: a PDF has no formulas, pictures or reliable structure (about a quarter of the
  questions were lost when tried). Export those two as the same HTML "printform" files and run the converter again.

## Adding the answer keys

Put one CSV file per exam next to the JSON, named `apps/api/data/exams/mock-01.key.csv`, with the columns
`q,answer` (every question exactly once):

```csv
q,answer
1,B
2,C
```

The older form also still works: `apps/api/data/exams/keys.json` with one string per exam, one letter per question in
order (A–E). When an exam has both, the CSV file wins:

```json
{ "mock-01": "BCADE…(60 letters)", "mock-02": "…" }
```

Run the import again. For every exam that is still a draft and has a key, the unkeyed copy is replaced by a keyed one:
the questions become READY with the right answers and the exam can be published after you set the schedule and the
results release time. A key with the wrong length is refused.

## Retiring the demo exams

`node dist/retire-demo.js --content` lists the three showcase exams and the questions tagged `showcase`;
`--content --yes` removes them (soft delete) together with the demo accounts. See `docs/LAUNCH-CHECKLIST.md`.
