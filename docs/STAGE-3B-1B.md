# Stage 3B (exam modes) and Stage 1B (registration and payments)

## Stage 3B — settings engine and presets

- **Presets** (`packages/shared/src/exam-modes.ts`): Main exam, MCQ with negative marking (default), MCQ with weighted sections,
  Instant report card, Make-up. They only fill settings; every setting stays editable.
- **Settings** (exam page → Schedule & scoring → _Results, answer key and ranking_): results released _right after submit / at a set time /
  when an admin publishes_; answer key _with results / after the window / never_; ranking on/off (refused with instant release);
  navigation _free / forward only_; shuffle questions and options per candidate; scoring coefficients; section **weights** (Questions tab).
- Choose the type when creating an exam; copying keeps the rules; make-ups are instant and unranked.
- Publishing checks the release time only for scheduled exams. After the window opens the release mode is locked; the answer-key rule and the ranking switch are not.
- **Shuffling** is seeded by the attempt id (stable across reloads and devices) and happens in the exam room.

## Stage 1B — self-registration and card-to-card payment

**Candidate side** (`/register`, `/registration`, `/terms`, `/privacy`)

- One form: names, phone, national code (checksum) or passport, email (optional), university (list or "other"), username (live availability), password, plan,
  payment method, terms. All inputs are LTR; Persian digits are converted. A self-hosted proof-of-work captcha runs in the browser (no foreign service).
- After sign-up the person is signed in and sees the **payment page**: amount in **Toman** (Latin digits), a countdown, the destination card, holder and Sheba
  with copy buttons. A new price is offered when the old one expires. After paying they send the last 4 card digits, tracking number, date/time, amount and an optional receipt.
- Foreign payers choose the second method: the price in EUR and the admin's written instructions (no exchange rate needed).
- Until the payment is approved the account reaches nothing else; the page updates by itself and sends them to their exams once approved. A rejection shows the reason and allows resubmitting.

**Admin side** (Super Admin → _Registration_)

- _Payments_ queue with filters, receipt preview, duplicate warnings (same tracking number, same amount within 10 minutes, amount differs), **Approve** (account active, the plan's tags added) and **Reject** (reason required). Everything is audited.
- _Plans_ (EUR price, sales window, tags granted), _Universities_, _Euro rate_ (current rate and source, history chart, manual rate, "always use manual"), _Payment & legal settings_ (card, holder, Sheba, foreign instructions, validity, rounding, which rate, terms and privacy texts).
- User page: national ID **masked** (`******1234`); _Show full ID_ is an audited call.

**Security and privacy** — national ID encrypted at rest (AES-256-GCM) with a separate HMAC for uniqueness; designers never receive it; receipts are private;
rate limits per IP and phone; the exchange rate is read from the database only (a worker job refreshes it), so no user request ever calls the internet.

## How to test

```bash
pnpm lint && pnpm typecheck
pnpm test:unit        # shared: presets, shuffle, national code, quote rounding, rate choice
pnpm test:api         # exam-modes, registration, registration-limits (+ all earlier specs)
pnpm e2e              # e2e/registration.spec.ts: sign up → pay → admin approves → candidate enters
```

## What is left

- Bonbast: confirm the request/response format with the real key (`BONBAST_API_URL`, `BONBAST_UNIT`).
- A separate Finance role; refund policy text; admin form fields for national ID and university on admin-created accounts.
- Stage 2B (topic tree UI), then Stage 6 (dual region, backups) and the optional video module.
