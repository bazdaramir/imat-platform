# Reference platform exam modes (eazm.ir) — to be filled by a person

The agent cannot access eazm.ir. A team member, coordinating with Mani, creates **one exam of each type** on the
reference platform using **test accounts that are not real student codes** (so no real student sees a test exam),
and fills one section per mode below. Then every mode is mapped to the settings of the exam engine
(`results_release`, `answer_key_release`, `ranking_enabled`, scoring, `navigation`, …). If a mode needs a setting
that does not exist, add it to the settings engine.

## Settings available now (CR4 §5.1)

| Setting                         | Values                                                         |
| ------------------------------- | -------------------------------------------------------------- |
| scoring correct / wrong / blank | decimals (wrong = 0 means no negative marking)                 |
| section weights                 | on/off, weight per section (default 1)                         |
| display scale                   | raw score / percentage / out of N                              |
| results release                 | `INSTANT_AFTER_SUBMIT`, `AT_SCHEDULED_TIME`, `MANUAL_BY_ADMIN` |
| answer-key release              | `WITH_RESULTS`, `AFTER_WINDOW_END`, `NEVER`                    |
| ranking                         | on/off + ranking policy                                        |
| make-up                         | linked parent exam, exclude parent participants                |
| attempts                        | `max_attempts` (1)                                             |
| navigation                      | `FREE`, `FORWARD_ONLY`                                         |
| shuffle                         | questions / options (off)                                      |
| timing                          | window start/end, per-person duration, grace                   |

## Presets to build (Stage 3B)

1. Main exam · 2. MCQ with negative marking (IMAT) · 3. MCQ with weighted sections · 4. Instant report card · 5. Make-up (absentees) · 6. Practice-style quiz (only if the reference platform has it).

## Template — copy this section per mode

### Mode: ______ (name on the platform)

- Scoring (correct / wrong / blank, any weights):
- When results appear:
- Ranking (yes/no, when):
- When the answer key appears:
- Navigation (free / forward only):
- Timer behaviour (per person? window? what happens at the end?):
- Can a student retake it?
- Screenshots (list files):
- Maps to settings: `results_release=…`, `answer_key_release=…`, `ranking_enabled=…`, …
- Gap (setting that does not exist yet):

### Known modes named by the client

- Multiple choice **without** "coefficient" (their "main exam")
- Multiple choice **with** "coefficient"
- Exam with **instant report card**

(Everything else on the platform: to be listed.)
