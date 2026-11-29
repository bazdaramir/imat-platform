# Open questions for the client

Non-blocking unless marked **(blocking for Stage N)**. Current working assumption in brackets.

## Branding & content

1. **Brand name and domains.** What is `<brand>`? Which `.ir` registrar and which Iranian DNS provider? [placeholders `IMAT Mock`, `exam.example.com`]
2. **Visual identity:** logo (SVG), brand colors, and the "Potato" mascot files for each slot (login, empty states, exam finished, results, 404, error). [neutral indigo/amber palette, no mascot] **(blocking for final polish)**
3. **"Client 5-subject" template:** how many questions per subject (Logic & GK / Bio / Chem / Phys / Math)? Same 100 minutes and +1.5/−0.4/0? [9/23/15/7/6, 100 min]

## Accounts

4. Should candidates be forced to change the admin-given password on first login? [No for candidates, yes for staff — per-user checkbox available]
5. Username convention for candidates (e.g. phone number, `firstname.lastname`, Telegram handle)? [free text, 3–32 chars `a–z 0–9 . _ -`]
6. Can two candidates share a phone number (siblings)? [allowed]
7. Session length: 12 h sliding is the default. Should candidates stay signed in longer (e.g. 7 days) on their own phones? [12 h]

## Infrastructure (N3/N4/N6)

8. Which Iranian data center (ArvanCloud, Asiatech, Afranet, ParsPack…)? Please confirm it **does not geo-block foreign IPs** (N6). **(blocking for deployment)**
9. Who contracts the INTL VM and `.com` domain (must be an eligible party outside Iran)? **(blocking for Stage 6 only)**
10. TLS certificates for `.ir` during national-internet mode: does the chosen provider offer certificates/renewal that work without international access? **(blocking for deployment)**
11. Second backup location inside Iran (provider / bucket)? **(blocking for Stage 6 backups)**

## Exams (later stages, collected early)

12. Ranking ties: standard competition ranking (1-2-2-4) is planned. OK? [yes]
13. Default `ranking_policy` per exam: `PUBLISH_ON_TIME_MERGE_LATER`. OK? [yes]
14. Make-up exam default availability ("until end of Shahrivar"): fixed date per exam or a global default? [per exam]

## Change request CR-01 (new client requirements)

CR-1. Does "ضریب" (coefficient) on the reference platform mean negative marking, per-section weights, or both? We support both, independently.
CR-2. Full list of exam modes on eazm.ir — fill `docs/REFERENCE-EAZM-MODES.md` with Mani (use test accounts, not real student codes). Until then presets 1–5 exist as settings only.
CR-3. Bonbast API subscription: who buys it, and which rate (buy / sell / average)? Fallback is a manual rate set by an admin.
CR-4. Destination card(s)/IBAN and the account-holder name for card-to-card. One card, or several in rotation?
CR-5. How do candidates abroad pay (EUR bank transfer? another way)? This is the `MANUAL_OTHER` method; the client writes the instructions.
CR-6. Is Enamad needed now that the site has public registration and takes payments (even card-to-card)? Legal check by the client.
CR-7. Registration plans and prices (e.g. €30). Does a plan expire (end of an intake year)? Which tags does each plan grant?
CR-8. List of IMAT universities for the registration drop-down — will the client provide it?
CR-9. Show the full national ID on videos, or only part (last 4 digits + name)? Default is the full number, as requested.
CR-10. Is the video module confirmed for phase 1, and what is the expected volume (hours / GB)?
CR-11. Exam-day capacity target is now 1,000 concurrent candidates. Please confirm the production server size (8 vCPU / 16 GB / NVMe) so the load test can be repeated on it.
CR-12. Once the Bonbast API key exists: confirm the endpoint URL, the request fields and whether the rates are in Toman or Rial (see `BONBAST_API_URL`, `BONBAST_UNIT`).
CR-13. Should payments get their own "Finance" role (so accountants can approve payments without full Super Admin rights)?
CR-14. Refund and cancellation policy text for the terms of use (the default text says fees are not refundable once an exam has started).
CR2-1. Final logo concept and the spelling of the name ("Exam Abad" vs "ExamAbad").
CR2-2. Final hero copy and call-to-action text. Should the landing also exist in Persian (the build prompt says English only)?
CR2-3. Does the client want a real cinematic background video (`videoSrc`, see CR-02 §4.1)? Until then the "Study island" scene is used.
CR2-4. Keep or drop the console greeting (easter egg 5) in production?
CR2-5. Exact brand colours (hex) for the yellow / gold. Until then the tokens in `theme.css` are used.
CR2-6. The live rate now uses the Navasan public feed (no key). Should the client obtain an official Navasan or Bonbast API key for the production launch, so the source is contractually supported?

## CR-03

CR3-Q1. The final list of university tags (five placeholders are in place).
CR3-Q2. The status limits (25 / 50 / 75 %) and the Persian words for Weak, Fair, Good and Excellent.
CR3-Q3. Should candidates see the full ranking table, or only their own rank (as now)?
CR3-Q4. Still needed from the client: the answer keys of the imported mocks (one `q,answer` CSV each), the 16 missing pictures, and the subscriber list as CSV for the bulk import.
CR3-Q5. Hosting: confirm one server in Iran, and who pays and maintains it (see `docs/HOSTING-AND-COSTS.md`).
CR3-Q6. Which negative ratio should past mocks be shown with: IMAT (0.2667) or the old site's 0.25?
