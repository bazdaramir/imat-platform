# Theme preview (for client approval)

`/theme-preview` is a stand-alone page (public, no sign-in) that shows the proposed look: **white & warm gold** in
Light mode and **obsidian & gold** in Dark mode, the Inter typeface with tabular digits, the logo lockup in the
navigation bar, and a working mini exam. Nothing else in the product uses these colours yet — approving it means
moving the palette into `packages/ui/src/theme.css`.

- **Palette:** one file, `apps/candidate/src/preview/palette.ts` (values from the brief). The page puts them on the
  wrapper as `--xp-*` variables; `palette.test.ts` checks WCAG AA contrast of every text/background pair in both modes
  (body text ≥ 4.5:1, text on the gold button, text on the selected-state tint). Gold fills and borders are decorative or
  paired with text/ticks, never the only signal of a state (a selected answer also shows a tick).
- **Mode:** follows the system setting on the first visit; the sun/moon button overrides it and the choice is remembered
  in the browser. Changes animate smoothly (and not at all for reduced motion).
- **Page:** navigation (Exams · How It Works · Features · Leaderboard with a gold active indicator, Light/Dark button,
  Sign In, Start Demo Exam), hero with Take a Sample Test and an exam-code box, the interactive exam card (counter, gold
  progress bar, live `tabular-nums` countdown, four answers, Flag for Review, Previous / Next; keys 1–4 and ← →), four
  highlight cards, footer. Responsive from 375 px up.
- **Tests:** `e2e/theme-preview.spec.ts` (mode following/toggling/persisting, the exam card, the code box, no horizontal
  scroll in both modes at three widths, nothing loaded from other sites) and `palette.test.ts`.

## Applied to the whole app

The approved direction is now the real theme: edit `packages/ui/src/theme.css` (one file, light and `[data-theme='dark']` blocks). Gold as text uses `text-brand-ink`, text on a gold fill uses `text-on-brand`, hero banners use `from-hero-from to-hero-to`. A Light / Dark toggle (`ThemeToggle`) is in every header; `/theme-init.js` applies the saved or system mode before paint.
