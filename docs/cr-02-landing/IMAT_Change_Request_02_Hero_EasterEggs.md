# CHANGE REQUEST CR-02 — Animated landing page, hero + potato easter eggs (amends MASTER BUILD PROMPT v2 + CR-01)

> Give this to the coding agent working from `IMAT_Build_Prompt.md` (v2) and `IMAT_Change_Request_01.md`.
> Scope: a public **landing page hero** for the candidate app (inspired by the 21st.dev "Prisma hero") and a set of **logo easter eggs** with the Potato mascot.
> Where this conflicts with v2/CR-01, this document wins. All v2 rules still apply — especially **no external runtime requests** (no CDN, no Google Fonts, no remote video) and **English / LTR / Latin digits**.
> The complete, tested source code is in the **Appendix** (also delivered as `exam-abad-hero-kit.zip`). Use it as-is; only adapt paths/imports to the monorepo.

---

## 0. What to do first
1. Read this whole document.
2. Append to `docs/ASSUMPTIONS.md` (see §7) and `docs/OPEN_QUESTIONS.md` (see §8).
3. Add requirement IDs **CR2-1 … CR2-8** to `docs/REQUIREMENTS-TRACE.md`.
4. Implement, test (§6), and finish with **What was built / How to test it / What is left**.

---

## 1. Summary
| ID | Requirement |
|---|---|
| CR2-1 | Public landing route `/` on the **candidate app** with a full-screen hero (big "Exam Abad*" wordmark, short description, "Register now" CTA → `/register`, top-center nav tab with logo, section links, "Log in"). Logged-in candidates visiting `/` are redirected to **My Exams**. |
| CR2-2 | Hero background, in priority order: (1) **self-hosted cinematic video** `videoSrc` (`/assets/hero/hero.mp4` + poster) when the client supplies it (see §4.1); (1b) **DEFAULT — 2.5D island hero** `island={{ light, dark }}` (Prisma-style close-up camera, `components/ui/hero-island.tsx`, assets `assets/hero/island/*`): the client's latest wide stills are split into an inpainted **sky plate** and a cut-out **island** (incl. poles, wires, trees, cottage); layers = sky (stars & shooting stars at night / sun rays + birds by day) → far clouds → mid clouds passing **behind** the island → floating island (window & laptop glow, mug steam, fireflies) → blurred near clouds rolling **in front**. The big moving sprite clouds (mid/near) use **pre-softened** versions (`*-soft.webp`: baked Gaussian blur ≈1.2 % of width, contrast flattened, elliptical feathered edges, alpha × 0.9) at 45–62 % opacity, so they read as haze blending into the procedural clouds rather than separate pasted images; no runtime CSS blur. Every layer has its own pointer + scroll parallax, slow camera push-in, cross-fade on theme change; framing uses `zoom` (default 0.74 → the whole island is visible with sky around it; 1 = full cover crop); the gaps above/below are filled with a gradient sampled from the still's edges, and on tall phones zoom is capped the same way. **Clouds are procedural and volumetric** (`components/ui/cloud-shader.tsx`, WebGL1 fragment shader, no libraries/assets): domain-warped fBm blended with billowy cumulus noise, a 3-step light march (Beer–Lambert + powder effect) for self-shadowing and silver linings, towering cumulus on the horizon, a thin mist that drifts across the island, soft light shafts (sun by day / moon at night) and, at night, occasional **lightning** inside the clouds with a synced sky flash (`lightningAt()` clock shared by all layers), a perspective **cloud sea** receding to the horizon with aerial haze, high stratus wisps, and a blurred **fog bank in front of the island**; colours per theme in `layers.ts → clouds`. Performance: two WebGL contexts in total (one stack behind the island, one in front) that composite up to 3 layers each in a single pass; noise from a 256² tileable texture (1 fetch per octave); canvases only span their vertical band; **adaptive resolution** — starts sharp (up to DPR 1.5, 0.8× on phones) and lowers the render scale only when frames exceed ~24 ms, climbing back when there is headroom; renders at the display refresh rate; no CSS `filter` on canvases; stars/motes/shooting stars are pure CSS keyframes; paused off-screen / hidden tab, a single still frame for reduced motion, nothing if WebGL is unavailable (the sprite clouds still show). Segmentation scripts (`seg.py`, `refine.py`, `plates.py`) are kept next to the assets for regenerating from new stills; (2) older option: **the client's stills as a layered cinemagraph** `cinema={{ light, dark }}` — **default on the landing page** (golden day / dusk, cleaned of generator artefacts). Base = the client's latest stills (generator arcs/dots removed); animated clouds = the **client's own cloud sprite sheet** (yellow set for light, violet set for dark) cut into transparent sprites (`assets/hero/clouds/*`, roles in `assets/hero/layers.ts`): small clouds sail across the upper sky, a medium cloud drifts in the open sky on the right, and big clouds roll across the bottom **in front of the island's underside** (dusk ones get a light warm filter), plus sun glow (and slow rays by day), laptop glow, mug steam, a flock of birds, stars + shooting star at dusk, light motes, Ken Burns, scroll parallax (fog moves opposite → depth) and a cross-fade on theme change; (2b) single stills `photo={{ light, dark }}`; (3) fallback **"Study island" scene** (`background="scene"`): an animated, code-drawn SVG of the potato student with a glowing laptop on a floating island above sunset clouds (like the reference Prisma video, but original and on-brand); (4) `background="glyphs"`: drifting exam-glyph canvas. Never a remote URL. |
| CR2-3 | Potato mascot component (`idle` / `run` poses, running legs & arms, swinging tassel). It renders the **client's real potato photo** (transparent WebP, `/assets/mascot/potato.webp`, supplied in the kit) via `<MascotImageProvider src=…>` at the app root; without the provider it falls back to the vector drawing. The same source is used by the logo, all easter eggs and the hero scene. |
| CR2-4 | Easter eggs (see §3). |
| CR2-5 | Accessibility & performance: `prefers-reduced-motion` respected, all overlays `aria-hidden` / `pointer-events: none` (except the peek button), canvas pauses off-screen / hidden tab, DPR capped at 2, no layout shift, LCP element = the H1 text. |
| CR2-6 | Easter eggs are **disabled in the exam room** and anywhere a candidate types answers or registration data. |
| CR2-7 | **Full animated landing page** below the hero (see §4.2): scroll progress bar, sticky pill nav, velocity-reactive subject marquee, "How it works" timeline that draws itself, a self-playing **exam-room demo**, IMAT format count-ups, an animated **sample report card**, feature bento with live micro-illustrations and spotlight/tilt cards, pricing, FAQ accordion, final CTA with a scroll-driven rising potato, footer. |
| CR2-8 | **Light & dark themes** (client brand): light = bright warm paper with **yellow → gold** accents; dark = warm near-black with gold. Toggle in both navs, follows the OS until the user chooses, remembered per browser, animated circular reveal. Applies to the **whole platform** (landing, candidate app, admin app), not only the landing page. See §5. |

---

## 2. Files & placement (monorepo)
| Kit file | Put it in | Notes |
|---|---|---|
| `components/brand/potato-mascot.tsx` | `packages/ui/src/brand/potato-mascot.tsx` | export from `packages/ui` index |
| `components/brand/exam-abad-logo.tsx` | `packages/ui/src/brand/exam-abad-logo.tsx` | used by hero nav **and** by the normal app top bar |
| `components/easter-eggs/easter-eggs.tsx` | `packages/ui/src/easter-eggs/easter-eggs.tsx` | `EasterEggProvider`, `useEasterEggs` |
| `components/ui/hero-scene.tsx` | `apps/candidate/src/components/ui/hero-scene.tsx` | default background |
| `assets/potato.webp` | `apps/candidate/public/assets/mascot/potato.webp` (and admin) | client photo, trimmed, 640 px, 50 KB; pass the URL to `MascotImageProvider` |
| `assets/hero/*` (`{light,dark}-base.webp`, `clouds/{light,dark}-N.webp`, `layers.ts`) | `apps/candidate/src/assets/hero/` | cinemagraph layers (~600 KB total, lazy-decode the sprites); pass via `<LandingPage heroCinema={{ light: LIGHT_LAYERS, dark: DARK_LAYERS, alt }} />` |
| `components/ui/hero-island.tsx` + `components/ui/cloud-shader.tsx` + `assets/hero/island/*` | `apps/candidate/src/...` (same paths) | default 2.5D hero; `<LandingPage heroIsland={{ light: LIGHT_ISLAND, dark: DARK_ISLAND, alt }} />` |
| `components/ui/hero-cinemagraph.tsx` | `apps/candidate/src/components/ui/hero-cinemagraph.tsx` | layered hero renderer (container-query "cover box" keeps overlays glued to the picture) |
| `components/ui/hero-background.tsx` | `apps/candidate/src/components/ui/hero-background.tsx` | |
| `components/ui/exam-abad-hero.tsx` | `apps/candidate/src/components/ui/exam-abad-hero.tsx` | shadcn convention: `components/ui` |
| `components/landing/*.tsx` (`motion-kit`, `chrome`, `marquee`, `how-it-works`, `exam-room-demo`, `report-card-demo`, `format-and-features`, `closing`) | `apps/candidate/src/components/landing/` | landing sections + shared motion helpers |
| `components/theme/theme.tsx` | `packages/ui/src/theme/theme.tsx` | `ThemeProvider`, `useTheme`, `ThemeToggle` |
| `index.css` (token block) | `packages/ui/src/theme/tokens.css` | import once in both apps |
| `pages/landing-page.tsx` | `apps/candidate/src/pages/landing-page.tsx` | route `/` |
| demo `App.tsx` | — | reference only |

- If the candidate app has no `src/components/ui` folder yet, create it: shadcn-style components are copied into the repo there, and the shadcn CLI / future copy-paste components expect that path and the `@/` alias.
- Imports in the kit are **relative**; switch to the workspace package (`@exam/ui` or whatever name `packages/ui` has) when moving files across packages.
- Dependencies: `framer-motion` (v11+; tested with v14), `lucide-react` (already used). Add `framer-motion` to `apps/candidate` and `packages/ui`.
- Tailwind: the kit uses theme-token utilities (`bg-bg`, `text-fg/70`, `bg-accent`, …) defined in `tokens.css` via `@theme inline` (Tailwind v4). On v3, map the same names in `tailwind.config` (see §5). Make sure `packages/ui/src/**/*.tsx` is in Tailwind's `content` (v3) or `@source` (v4).
- Font: the project's self-hosted **Inter** (already required by v2). Do not add any font link.

## 3. Easter eggs (exact behaviour)
| # | Trigger | Effect | Details |
|---|---|---|---|
| E1 | **Mouse hover on the logo** (any page with the logo, incl. hero nav and app top bar). On touch devices (`(hover: none)`): **single tap** on the logo. | A high-quality potato (the client's photo mascot, `assets/potato-hd.webp`, 790×610, provided via `MascotImageProvider`) **rises from the bottom-right corner** with a spring, settles with a tiny tilt and shows a speech bubble. First time: *"Hi! I'm the Exam Abad potato. Ready for your next IMAT mock?"*; afterwards a random IMAT tip. Clicking the potato hides it. No running, no legs. | Cooldown 3.5 s (`hoverCooldownMs`). Visible 6 s, then slides back down. Clicking the logo on the page it links to does not navigate (so E2 can count). |
| E2 | **5 clicks on the logo within 1.6 s** | **Cap toss**: 70 confetti pieces in brand colors + flying mini grad caps, a mascot in the center wiggles with the bubble "Congratulations, Dr. Potato". | ~4.3 s, then removed from the DOM. |
| E3 | Typing **`potato`** or **`imat`** anywhere (not inside inputs/textareas/contenteditable) | The potato **peeks up from the bottom-right corner** with a random IMAT tip in a speech bubble. Clicking the potato hides it (real `<button aria-label="Hide the potato">`). | Auto-hides after 6 s. Tips list is in the code (`TIPS`); keep them English. |
| E4 | **Konami code** ↑ ↑ ↓ ↓ ← → ← → B A | **Potato stampede**: 14 potatoes of different sizes/speeds run across the whole screen. | Not inside inputs. |
| E5 | Opening DevTools console | ASCII potato + hint about the Konami code (logged once per page load). | Remove in admin app. |
| — | `prefers-reduced-motion: reduce` | E4 shows the calm **peek** (E3) instead of the stampede (E1 is already the peek); E2 shows only the centered mascot + bubble (no confetti). | |

**Where the provider goes**
- Wrap the **candidate app** root (`<EasterEggProvider>`). Pass `disabled` when the current route is the **exam room** (`/attempts/*`), **registration/payment forms** (`/register*`), or any print route. Implementation: a small `useRouteEggsDisabled()` hook with `matchPath`.
- **Admin app:** no easter eggs (do not mount the provider; `useEasterEggs()` already returns no-op handlers without a provider, so the same logo component works there).
- Add a setting `ui.easter_eggs_enabled` (default `true`) in the settings table so the client can switch all eggs off without a deploy; read it from the public config endpoint.

## 4. Landing page (`/`)
- `<ExamAbadHero />` at the top; props: `title`, `description`, `ctaLabel`, `ctaHref` (`/register`), `loginHref` (`/login`), `logoHref` (`/`), `navItems` (default anchors `#how`, `#exam-room`, `#results`, `#pricing`), `photo?` ({light, dark, alt}), `videoSrc?`, `videoPoster?`.
- Below the hero, render the sections of §4.2 (`<LandingPage />` in `pages/landing-page.tsx`). Copy is placeholder English the client may replace. No invented statistics or testimonials.
- The hero copy is English (G1). The asterisk after "Abad" is a button that toggles a footnote explaining *Ābād*.
- Use `h-[100svh]` (mobile address-bar safe). On < 768 px the nav shows only logo + "Log in" (section links hidden) — add a hamburger later only if the client asks.
- SEO basics for this public page: `<title>Exam Abad — IMAT mock exams online</title>`, meta description, Open Graph image (static PNG of the hero, self-hosted), `lang="en"`.

### 4.1 Optional cinematic background video (client asset)
The reference (Prisma) uses a remote AI video owned by that component's author: **do not hot-link it or copy it** (external request + unknown licence). If the client wants the same cinematic look, they generate their own clip and we self-host it:
- **Image prompt (first frame)** — e.g. Midjourney / Flux / Imagen: *"Cinematic wide shot, golden-hour sunset. A tiny floating grassy island hovering above a sea of warm orange clouds. On the island: a dirt path, a small old wooden A-frame hut, two wooden telegraph poles with sagging wires, a mossy boulder with a bush. In the middle of the path a student sits cross-legged, working on a laptop with a softly glowing blue-white screen. Dark navy sky at the top fading into amber near the horizon, volumetric light, soft rim light, shallow depth of field, photoreal, 35 mm, high detail, calm and focused mood. Lots of empty sky at the top and bottom-left for text overlay. No text, no logos. 16:9."* (Variant: replace the student with "a potato wearing a black graduation cap and pixel sunglasses" to match the mascot.)
- **Video prompt (image-to-video, 6–8 s, seamless loop)** — e.g. Kling / Runway / Veo / Higgsfield: *"Very slow cinematic camera push-in and slight orbit. Clouds drift gently, the laptop screen flickers softly, the island floats with a subtle bob, a few birds cross far away. No cuts, no camera shake, loopable."*
- **Light-theme still (golden daylight):** *"Cinematic wide 16:9 photograph in bright warm morning sunlight. A small floating grassy island above a sea of soft white and pale golden clouds, clear light-blue sky fading into warm yellow-gold near the horizon. Same island details (dirt path, wooden A-frame hut, two telegraph poles with sagging wires, mossy boulder, small yellow flowers). In the middle sits a potato wearing a black graduation cap with tassel and black pixel-art sunglasses, a small open laptop, a stack of books and a mug. Airy, high-key, volumetric sun rays, photoreal, highly detailed. Island center-right, empty space top and bottom-left. No text, no logos."*
- **Using stills instead of video:** pass `photo={{ light: "/assets/hero/hero-light.webp", dark: "/assets/hero/hero-dark.webp", alt: "…" }}` to `ExamAbadHero`. The hero shows the still for the current theme with a slow Ken Burns move, scroll parallax and a cross-fade when the theme changes. Export 2560×1440 WebP, quality ~78 (target ≤ 350 KB each).
- **Encoding:** `ffmpeg -i in.mp4 -vf "scale=1920:-2,fps=24" -c:v libx264 -crf 26 -preset slow -an -movflags +faststart hero.mp4` (target ≤ 3 MB), plus `hero.webm` (VP9) optional and `hero-poster.jpg` (first frame, ≤ 150 KB). Put them in `apps/candidate/public/assets/hero/`, pass `videoSrc`/`videoPoster`. Mobile on slow connections: show the poster only (`navigator.connection.saveData` or width < 640 → no video).

### 4.2 Landing sections & motion (CR2-7)
Order: Hero → Marquee → How it works (`#how`) → Exam room demo (`#exam-room`) → IMAT format → Report card (`#results`) → Features (`#features`) → Pricing (`#pricing`) → FAQ (`#faq`) → Final CTA → Footer.
- The whole page is wrapped in `<MotionConfig reducedMotion="user">`; the hero scene CSS also stops for reduced motion. Keep it that way.
- **Hero scene:** 5 parallax layers (scroll + pointer), volumetric clouds, light rays, stars, shooting star, birds, waterfall, fireflies, laptop glow, steam, formulas rising from the screen.
- **Exam room demo** is a scripted loop (cursor picks the answer → ripple → "Saving… / Saved" → navigator cell fills → next question) that runs only while visible; the timer ticks only while visible. The three sample questions are real, correct IMAT-style items — keep them correct if you change them.
- **Report card** uses clearly labelled **sample** data (consistent totals: 45 correct / 9 wrong / 6 blank → 63.9 / 90). Never present it as real statistics.
- **Pricing** shows `€ —` until the admin sets plan prices; wire it to active `registration_plans` (CR-01) — show the plan title and `price_eur`, never a Toman amount here.
- No invented testimonials, user counts or success rates anywhere.
- Performance: animations use transforms/opacity only; `IntersectionObserver`-based triggers (`whileInView`, `useInView`) so off-screen sections do no work. Lighthouse targets in §6 still apply.

## 5. Theme: light & dark (CR2-8)
**Tokens** (CSS variables in `tokens.css`, switched by `<html data-theme="light|dark">`):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ea-bg` | `#FFFBEF` | `#0D0B07` | page background |
| `--ea-bg-2` | `#FFF3CC` | `#15120A` | alternate band (marquee) |
| `--ea-surface` | `#FFFFFF` | `#1B170E` | cards |
| `--ea-fg` | `#241C0B` | `#F5EDD8` | text (use `/80`, `/65`, `/10` alphas for muted text and lines) |
| `--ea-accent` | `#F4BE2A` | `#E9B949` | gold fills, dots, lines, progress |
| `--ea-accent-strong` | `#8A5A00` | `#F2C75C` | gold **text** (meets AA on the bg) |
| `--ea-accent-fg` | `#241C0B` | `#1A1300` | text on gold fills |
| `--ea-gold-grad` | `#FFE066 → #F4BE2A → #D9921A` | `#F7D774 → #E9B949 → #B97B12` | primary CTAs |
| `--ea-ok` / `--ea-bad` | `#1F8A55` / `#C2462F` | `#5CC98F` / `#EB7A62` | correct / wrong only |

The hero scene has its own token set (`--sky-*`, `--sun-*`, `--cl*-*`, `--star-op`, `--ff-op`, `--bird`, `--hero-top/bottom`, `--noise-op`): **light = golden daylight** (blue-to-gold sky, white-gold clouds, no stars), **dark = dusk** (stars, fireflies, warm clouds).

**Rules**
- Tailwind maps the tokens (`@theme inline` in v4; in v3 add `colors: { bg: "var(--ea-bg)", … }` with `<alpha-value>` via `rgb()` channels if you need `/opacity`). Components use only `bg-bg`, `bg-surface`, `text-fg/70`, `bg-accent`, `text-accent-strong`, `text-ok`, … — **no hex colours in components** (exceptions: the always-ink hero nav tab, the exam-room mock "screenshot", illustration internals).
- `ThemeProvider` (root of both apps): default = OS `prefers-color-scheme`; once the user toggles, persist in `localStorage["ea-theme"]` (wrapped in try/catch) and mirror it to the user profile later if accounts need it across devices. Add an inline script in `index.html` that sets `data-theme` **before** first paint to avoid a flash.
- `ThemeToggle` sits in the hero nav tab (`tone="onDark"`), the sticky nav, the candidate top bar and the admin top bar. It uses the View Transitions API for a circular reveal from the button; falls back to a 0.45 s colour cross-fade; no animation with reduced motion.
- **Exam room in the real app:** both themes must keep option text/formulas at ≥ 4.5:1 contrast; KaTeX colours inherit `currentColor`. Charts (Recharts) read the tokens via `getComputedStyle`.
- PDF/print routes always render the light theme.

The mascot drawing is a placeholder for the final logo concept chosen by the client — keep `PotatoMascot` as the single source so swapping the art changes every place at once (`MascotSlot` from v2 may use it as the default when no asset file exists).

## 6. Tests & acceptance
1. **Playwright – hero:** `/` renders H1 "Exam Abad", CTA links to `/register`, "Log in" links to `/login`; screenshots at 375 / 768 / 1440 px stored as artifacts.
2. **Playwright – E1:** hover the logo → `[data-testid="ea-peek"]` appears (with the greeting text), **no** `ea-runner` is created, and the peek is removed after ~6 s; a second hover inside 3.5 s does not restart it.
3. **E2:** 5 rapid clicks on the logo → `[data-testid="ea-cap-toss"]` visible; URL unchanged.
4. **E3:** `page.keyboard.type('potato')` → `[data-testid="ea-peek"]` visible; typing `potato` inside an `<input>` → nothing.
5. **E4:** Konami sequence → ≥ 10 `ea-runner` elements.
6. **Reduced motion:** `page.emulateMedia({ reducedMotion: 'reduce' })` → hover logo → `ea-peek` appears, **no** `ea-runner`.
7. **Disabled routes:** on the exam room and `/register`, E1–E4 do nothing (no testid elements, no console greeting).
8. **Network audit (v2 test 4):** loading `/` and triggering all eggs makes **zero** requests to other origins.
9. **Performance:** Lighthouse (mobile) on `/` ≥ 90 performance, ≥ 95 accessibility; canvas loop stops when the tab is hidden (assert via `requestAnimationFrame` spy or CPU trace).
10. `I am Mani.` / no Persian digits tests (v2 tests 2–3) still pass on `/`.
11. **Landing:** every nav anchor scrolls to its section; sticky nav appears after the hero; FAQ items toggle with `aria-expanded`; the exam-room demo pauses (no timer change) when scrolled out of view; with reduced motion all sections render fully visible without animation.
12. **Theme:** with `colorScheme: "dark"` the page loads dark and with `"light"` light; clicking the toggle flips `html[data-theme]` and the choice survives a reload; axe/Lighthouse contrast passes in **both** themes on `/`, the exam room and the report card; no hex colours in `components/landing/**` (lint rule or grep in CI).

## 7. Assumptions to log
- The landing page lives in the candidate app at `/` (public), not on a separate marketing site.
- Hero copy is placeholder English copy written by us; the client may replace it.
- The mascot art is a code-drawn placeholder until the client picks the final logo concept (A–L on the design canvas).
- Easter eggs are on by default, off in the exam room, registration and admin.
- Light theme = the client's yellow-gold identity; dark theme is its night version. Exact brand hex codes may change when the client sends a brand guide — only `tokens.css` needs to change.

## 8. Open questions
1. Final logo concept and brand name spelling ("Exam Abad" vs "ExamAbad").
2. Final hero copy and CTA text; should the landing also be available in Persian? (v2 says English only.)
3. Does the client want a real cinematic background video (§4.1)? Until then the layered cinemagraph of the client's stills is used. Higher-resolution stills (≈2560 px wide) would look sharper on retina screens.
4. Keep or drop the console greeting (E5) in production?
5. Does the client have exact brand colours (hex) for the yellow/gold? Until then the tokens in §5 are used.

---

## Appendix — source code (tested: Vite 8 + React 19 + TS + Tailwind 4 + framer-motion 14)

### `index.css`

```css
@import "tailwindcss";
@import "@fontsource-variable/inter";

/* ============ Exam Abad theme tokens ============
 * Light = bright warm paper + yellow→gold accents. Dark = warm near-black + gold.
 * Components only use these tokens (Tailwind: bg-bg, text-fg/70, bg-accent, text-accent-strong, …). */
:root,
[data-theme="light"] {
  color-scheme: light;
  --ea-bg: #FFFBEF;
  --ea-bg-2: #FFF3CC;
  --ea-surface: #FFFFFF;
  --ea-fg: #241C0B;
  --ea-accent: #F4BE2A;          /* yellow-gold fill */
  --ea-accent-strong: #8A5A00;   /* gold text on light bg (AA) */
  --ea-accent-fg: #241C0B;       /* text on accent fill */
  --ea-ok: #1F8A55;
  --ea-bad: #C2462F;
  --ea-chart-3: #E0A21C;
  --ea-gold-grad: linear-gradient(135deg, #FFE066 0%, #F4BE2A 45%, #D9921A 100%);
  --ea-card-shadow: 0 30px 80px -40px rgba(138, 90, 0, 0.35);
  /* hero scene: golden daylight */
  --sky-0: #9FD0EE; --sky-1: #CFE8F3; --sky-2: #FFF1C9; --sky-3: #FFE08A; --sky-4: #FFC94D;
  --sun-0: #FFF8DA; --sun-1: #FFD45E;
  --cl-0: #FFFFFF; --cl-1: #FFF3D2; --cl-2: #F1D49B; --cl-base: #E5C487;
  --clf-0: #FFFFFF; --clf-1: #F7EAD0; --clf-2: #E4D2B2; --clf-base: #D8C3A0;
  --cln-0: #FFFFFF; --cln-1: #FFF4D8; --cln-2: #F2DAA8; --cln-base: #E8C98E;
  --star-op: 0; --ff-op: 0.35; --bird: #6B5A3A; --ray-op: 0.9;
  --hero-top: rgba(255, 251, 239, 0.15); --hero-bottom: rgba(255, 247, 225, 0.92); --noise-op: 0.12;
}
[data-theme="dark"] {
  color-scheme: dark;
  --ea-bg: #0D0B07;
  --ea-bg-2: #15120A;
  --ea-surface: #1B170E;
  --ea-fg: #F5EDD8;
  --ea-accent: #E9B949;
  --ea-accent-strong: #F2C75C;
  --ea-accent-fg: #1A1300;
  --ea-ok: #5CC98F;
  --ea-bad: #EB7A62;
  --ea-chart-3: #C98A1E;
  --ea-gold-grad: linear-gradient(135deg, #F7D774 0%, #E9B949 45%, #B97B12 100%);
  --ea-card-shadow: 0 40px 120px -40px rgba(0, 0, 0, 0.8);
  /* hero scene: dusk */
  --sky-0: #0F1630; --sky-1: #2E2D4A; --sky-2: #7E5A5E; --sky-3: #D8955E; --sky-4: #F2B56E;
  --sun-0: #FFE3B0; --sun-1: #F6B46A;
  --cl-0: #FFDDB0; --cl-1: #E8A774; --cl-2: #C98A66; --cl-base: #7A4E4E;
  --clf-0: #E9B58A; --clf-1: #A9767A; --clf-2: #7D5B6E; --clf-base: #4E3850;
  --cln-0: #FFE6C2; --cln-1: #F0B582; --cln-2: #D49870; --cln-base: #9A6457;
  --star-op: 1; --ff-op: 1; --bird: #2A2230; --ray-op: 0.6;
  --hero-top: rgba(0, 0, 0, 0.3); --hero-bottom: rgba(0, 0, 0, 0.6); --noise-op: 0.35;
}

@theme inline {
  --color-bg: var(--ea-bg);
  --color-bg-2: var(--ea-bg-2);
  --color-surface: var(--ea-surface);
  --color-fg: var(--ea-fg);
  --color-accent: var(--ea-accent);
  --color-accent-strong: var(--ea-accent-strong);
  --color-accent-fg: var(--ea-accent-fg);
  --color-ok: var(--ea-ok);
  --color-bad: var(--ea-bad);
}

html, body { margin: 0; background: var(--ea-bg); color: var(--ea-fg); }
body { font-family: "Inter Variable", Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
/* smooth theme swap for browsers without View Transitions */
.ea-theme-anim, .ea-theme-anim * { transition: background-color .45s ease, color .45s ease, border-color .45s ease !important; }
::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
```

### `components/theme/theme.tsx`

```tsx
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

/* Light / dark theme for Exam Abad.
 * - Light: warm paper + yellow→gold. Dark: warm near-black + gold. Tokens live in index.css.
 * - Default follows the OS (prefers-color-scheme) until the user picks one.
 * - Persistence is optional (storageKey); the choice is applied as <html data-theme="…">.
 * - Switching uses a circular reveal from the toggle (View Transitions API) when supported. */

export type Theme = "light" | "dark";
interface ThemeApi { theme: Theme; setTheme: (t: Theme, origin?: { x: number; y: number }) => void; toggle: (origin?: { x: number; y: number }) => void }
const Ctx = createContext<ThemeApi | null>(null);
export const useTheme = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside <ThemeProvider>");
  return v;
};

function readStored(key: string | null): Theme | null {
  if (!key) return null;
  try {
    const v = window.localStorage.getItem(key);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({ children, defaultTheme, storageKey = "ea-theme" }: { children: ReactNode; defaultTheme?: Theme; storageKey?: string | null }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = typeof window !== "undefined" ? readStored(storageKey) : null;
    if (stored) return stored;
    if (defaultTheme) return defaultTheme;
    return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // follow the OS while the user has not chosen
  useEffect(() => {
    if (readStored(storageKey)) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = (e: MediaQueryListEvent) => setThemeState(e.matches ? "dark" : "light");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [storageKey]);

  const setTheme = useCallback<ThemeApi["setTheme"]>((t, origin) => {
    if (storageKey) {
      try { window.localStorage.setItem(storageKey, t); } catch { /* storage unavailable */ }
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    const apply = () => { document.documentElement.dataset.theme = t; setThemeState(t); };
    if (!doc.startViewTransition || reduce) {
      document.documentElement.classList.add("ea-theme-anim");
      apply();
      window.setTimeout(() => document.documentElement.classList.remove("ea-theme-anim"), 500);
      return;
    }
    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? 0;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const vt = doc.startViewTransition(apply);
    vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 650, easing: "cubic-bezier(.16,1,.3,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => {});
  }, [storageKey]);

  const toggle = useCallback<ThemeApi["toggle"]>((origin) => setTheme(theme === "dark" ? "light" : "dark", origin), [setTheme, theme]);

  return <Ctx.Provider value={{ theme, setTheme, toggle }}>{children}</Ctx.Provider>;
}

/** Sun/moon switch. `tone="onDark"` for use on the always-dark hero tab. */
export function ThemeToggle({ className = "", tone = "auto" }: { className?: string; tone?: "auto" | "onDark" }) {
  const { theme, toggle } = useTheme();
  const isDark = theme === "dark";
  const color = tone === "onDark" ? "border-white/20 text-[#F5EDD8] hover:bg-white/10" : "border-fg/15 text-fg hover:bg-fg/5";
  return (
    <button
      type="button"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      className={`relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border bg-transparent p-0 transition-colors ${color} ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: 18, rotate: -90, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -18, rotate: 90, opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex"
        >
          {isDark ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
```

### `pages/landing-page.tsx`

```tsx
import { MotionConfig } from "framer-motion";
import { ExamAbadHero } from "../components/ui/exam-abad-hero";
import type { CinemaLayers } from "../components/ui/hero-cinemagraph";
import type { IslandLayers } from "../components/ui/hero-island";
import { ScrollProgress, StickyNav } from "../components/landing/chrome";
import { Marquee } from "../components/landing/marquee";
import { HowItWorks } from "../components/landing/how-it-works";
import { ExamRoomDemo } from "../components/landing/exam-room-demo";
import { ReportCardDemo } from "../components/landing/report-card-demo";
import { FormatStats, Features } from "../components/landing/format-and-features";
import { Faq, FinalCta, Footer, Pricing } from "../components/landing/closing";

export const LANDING_LINKS = [
  { label: "How it works", href: "#how" },
  { label: "Exam room", href: "#exam-room" },
  { label: "Results", href: "#results" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

/** Public landing page for the candidate app ("/"). */
export function LandingPage({ logoHref = "/", ctaHref = "/register", loginHref = "/login", heroPhoto, heroCinema, heroIsland }: { logoHref?: string; ctaHref?: string; loginHref?: string; heroPhoto?: { light: string; dark: string; alt?: string }; heroCinema?: { light: CinemaLayers; dark: CinemaLayers; alt?: string }; heroIsland?: { light: IslandLayers; dark: IslandLayers; alt?: string } }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-bg text-fg selection:bg-accent selection:text-accent-fg">
        <ScrollProgress />
        <StickyNav links={LANDING_LINKS} ctaHref={ctaHref} loginHref={loginHref} />
        <main>
          <ExamAbadHero navItems={LANDING_LINKS.slice(0, 4)} logoHref={logoHref} ctaHref={ctaHref} loginHref={loginHref} photo={heroPhoto} cinema={heroCinema} island={heroIsland} />
          <Marquee />
          <HowItWorks />
          <ExamRoomDemo />
          <FormatStats />
          <ReportCardDemo />
          <Features />
          <Pricing ctaHref={ctaHref} />
          <Faq />
          <FinalCta ctaHref={ctaHref} />
        </main>
        <Footer links={LANDING_LINKS} />
      </div>
    </MotionConfig>
  );
}
```

### `components/ui/exam-abad-hero.tsx`

```tsx
import { AnimatePresence, motion, useInView, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { HeroBackground } from "./hero-background";
import { HeroScene } from "./hero-scene";
import { HeroCinemagraph, type CinemaLayers } from "./hero-cinemagraph";
import { HeroIsland, type IslandLayers } from "./hero-island";
import { ExamAbadLogo } from "../brand/exam-abad-logo";
import { ThemeToggle, useTheme } from "../theme/theme";

/* Adapted from the "Prisma hero" (21st.dev, @rahil1202) for Exam Abad.
 * Changes: brand colors, layered "study island" scene (or canvas/video) background (no remote video / CDN), noise as inline SVG,
 * logo with easter eggs, configurable props, a11y (real links/buttons, reduced motion via framer). */

const TAB_FG = "#F5EDD8"; // the nav tab is always ink, in both themes
const EASE = [0.16, 1, 0.3, 1] as const;

/* ---------------- WordsPullUp ---------------- */
interface WordsPullUpProps {
  text: string;
  className?: string;
  asterisk?: React.ReactNode;
  style?: CSSProperties;
}

export const WordsPullUp = ({ text, className = "", asterisk, style }: WordsPullUpProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true });
  const words = text.split(" ");
  return (
    <div ref={ref} className={`inline-flex flex-wrap ${className}`} style={style}>
      {words.map((word, i) => {
        const isLast = i === words.length - 1;
        return (
          <motion.span
            key={i}
            initial={{ y: 20, opacity: 0 }}
            animate={isInView ? { y: 0, opacity: 1 } : {}}
            transition={{ duration: 0.6, delay: i * 0.08, ease: EASE }}
            className="relative inline-block"
            style={{ marginRight: isLast ? 0 : "0.22em" }}
          >
            {word}
            {isLast && asterisk}
          </motion.span>
        );
      })}
    </div>
  );
};

/* ---------------- Noise (inline SVG, no external file) ---------------- */
const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/* ---------------- Cinematic still (Ken Burns + scroll parallax + cross-fade between themes) ---------------- */
function HeroPhoto({ src, alt = "" }: { src: string; alt?: string }) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 800], [0, 220]);
  return (
    <motion.div className="absolute inset-0 overflow-hidden" style={{ y }}>
      <AnimatePresence initial={false}>
        <motion.img
          key={src}
          src={src}
          alt={alt}
          className="absolute inset-0 h-full w-full object-cover object-[45%_center]"
          initial={{ opacity: 0, scale: 1.08 }}
          animate={{ opacity: 1, scale: [1.08, 1.16, 1.08], x: ["0%", "-1.5%", "0%"] }}
          exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 0.9 }, scale: { duration: 40, repeat: Infinity, ease: "easeInOut" }, x: { duration: 40, repeat: Infinity, ease: "easeInOut" } }}
        />
      </AnimatePresence>
      <Motes />
    </motion.div>
  );
}

/** Floating light motes over the still (fireflies at dusk, sun dust by day). */
const MOTES = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37) % 100, top: 25 + ((i * 53) % 55), size: 3 + (i % 4), dur: 6 + (i % 5), delay: (i % 7) * 0.8,
}));
function Motes() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {MOTES.map((m, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{ left: `${m.left}%`, top: `${m.top}%`, width: m.size, height: m.size, background: "radial-gradient(circle, #FFF2B8 0%, rgba(255,210,110,0.6) 40%, transparent 70%)", boxShadow: "0 0 10px 2px rgba(255,214,120,0.45)", opacity: "var(--ff-op)" }}
          animate={{ y: [0, -40, -10, 0], x: [0, 12, -8, 0], scale: [0.6, 1.1, 0.8, 0.6] }}
          transition={{ duration: m.dur, delay: m.delay, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

/* ---------------- Hero ---------------- */
export interface NavItem { label: string; href: string }

export interface ExamAbadHeroProps {
  title?: string;
  description?: string;
  ctaLabel?: string;
  ctaHref?: string;
  loginHref?: string;
  logoHref?: string;
  navItems?: NavItem[];
  /** "scene" = illustrated study island (default), "glyphs" = drifting exam glyphs canvas */
  background?: "scene" | "glyphs";
  /** optional self-hosted cinematic stills per theme (e.g. AI-generated, see CR-02 §4.1). Shown with a slow Ken Burns move + parallax. */
  photo?: { light: string; dark: string; alt?: string };
  /** layered cinemagraph (moving clouds, fog, glows…) per theme — takes precedence over `photo` */
  cinema?: { light: CinemaLayers; dark: CinemaLayers; alt?: string };
  /** 2.5D depth hero (island cut-out + clouds behind and in front) — highest priority after video */
  island?: { light: IslandLayers; dark: IslandLayers; alt?: string };
  /** optional self-hosted video (e.g. /assets/hero/hero.mp4). If omitted, the canvas background is used. */
  videoSrc?: string;
  videoPoster?: string;
}

const DEFAULT_NAV: NavItem[] = [
  { label: "How it works", href: "#how" },
  { label: "Exam room", href: "#exam-room" },
  { label: "Results", href: "#results" },
  { label: "Pricing", href: "#pricing" },
];

export function ExamAbadHero({
  title = "Exam Abad",
  description = "Realistic IMAT mock exams online — the same 60 questions, 100 minutes and +1.5 / −0.4 scoring as the real test. Get your report card, rank and a full answer review after every exam.",
  ctaLabel = "Register now",
  ctaHref = "/register",
  loginHref = "/login",
  logoHref = "/",
  navItems = DEFAULT_NAV,
  background = "scene",
  photo,
  cinema,
  island,
  videoSrc,
  videoPoster,
}: ExamAbadHeroProps) {
  const [footnote, setFootnote] = useState(false);
  const { theme } = useTheme();
  // content drifts up and fades a little as the hero scrolls away
  const { scrollY } = useScroll();
  const contentY = useTransform(scrollY, [0, 700], [0, -120]);
  const contentOpacity = useTransform(scrollY, [0, 500], [1, 0.2]);

  const asterisk = (
    <button
      type="button"
      onClick={() => setFootnote((v) => !v)}
      aria-expanded={footnote}
      aria-controls="ea-footnote"
      aria-label="What does Abad mean?"
      className="absolute -right-[0.32em] top-[0.6em] cursor-pointer border-0 bg-transparent p-0 text-[0.31em] leading-none transition-transform hover:rotate-90"
      style={{ color: "var(--ea-accent-strong)" }}
    >
      *
    </button>
  );

  return (
    <section className="h-[100svh] min-h-[560px] w-full p-2 md:p-3" style={{ background: "var(--ea-bg)" }}>
      <div className="relative h-full w-full overflow-hidden rounded-2xl md:rounded-[2rem]">
        {island && !videoSrc ? (
          <HeroIsland layers={theme === "dark" ? island.dark : island.light} alt={island.alt} />
        ) : cinema && !videoSrc ? (
          <HeroCinemagraph layers={theme === "dark" ? cinema.dark : cinema.light} alt={cinema.alt} />
        ) : photo && !videoSrc ? (
          <HeroPhoto src={theme === "dark" ? photo.dark : photo.light} alt={photo.alt} />
        ) : !videoSrc && background === "scene" ? (
          <HeroScene />
        ) : (
          <HeroBackground videoSrc={videoSrc} poster={videoPoster} />
        )}

        {/* Noise overlay */}
        <div className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: NOISE, opacity: "var(--noise-op)" }} />
        {/* Gradient overlay */}
        <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to bottom, var(--hero-top), transparent 40%, var(--hero-bottom))" }} />

        {/* Navbar */}
        <nav aria-label="Main" className="absolute left-1/2 top-0 z-20 w-max max-w-[calc(100%-1rem)] -translate-x-1/2">
          <div style={{ ["--ea-fg" as string]: TAB_FG }} className="flex items-center gap-3 rounded-b-2xl bg-[#14100A] px-4 py-2.5 sm:gap-6 md:gap-10 md:rounded-b-3xl md:px-7 lg:gap-12">
            <ExamAbadLogo href={logoHref} />
            <ul className="m-0 hidden list-none items-center gap-6 p-0 md:flex lg:gap-10">
              {navItems.map((item) => (
                <li key={item.label}>
                  <a href={item.href} className="whitespace-nowrap text-sm text-[#F3EAD8]/75 no-underline transition-colors hover:text-[#F3EAD8]">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
            <ThemeToggle tone="onDark" />
            <a
              href={loginHref}
              className="rounded-full border border-[#F3EAD8]/25 px-3 py-1 text-xs text-[#F3EAD8] no-underline transition-colors hover:bg-[#F3EAD8] hover:text-black sm:text-sm"
            >
              Log in
            </a>
          </div>
        </nav>

        {/* Hero content */}
        <motion.div className="absolute bottom-0 left-0 right-0 px-4 pb-2 sm:px-6 md:px-10" style={{ y: contentY, opacity: contentOpacity }}>
          <div className="grid grid-cols-12 items-end gap-4">
            <div className="col-span-12 lg:col-span-8">
              <h1
                className="m-0 font-medium leading-[0.85] tracking-[-0.07em] text-[25vw] sm:text-[23vw] lg:text-[14.5vw]"
                style={{ color: "var(--ea-fg)" }}
              >
                <WordsPullUp text={title} asterisk={asterisk} />
              </h1>
            </div>

            <div className="col-span-12 flex flex-col gap-5 pb-6 lg:col-span-4 lg:pb-10">
              <AnimatePresence>
                {footnote && (
                  <motion.p
                    id="ea-footnote"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="m-0 text-xs text-accent-strong sm:text-sm"
                  >
                    * <i>Ābād</i> (Persian): flourishing, built-up. Like your score after a few mocks.
                  </motion.p>
                )}
              </AnimatePresence>

              <motion.p
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
                className="m-0 max-w-md text-sm text-fg/80 md:text-base"
                style={{ lineHeight: 1.3 }}
              >
                {description}
              </motion.p>

              <motion.a
                href={ctaHref}
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.7, ease: EASE }}
                className="group inline-flex items-center gap-2 self-start rounded-full py-1 pl-5 pr-1 text-sm font-medium text-accent-fg no-underline shadow-[0_18px_50px_-18px_rgba(217,146,26,0.75)] transition-all hover:gap-3 sm:text-base"
                style={{ background: "var(--ea-gold-grad)" }}
              >
                {ctaLabel}
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:scale-110 sm:h-10 sm:w-10">
                  <ArrowRight className="h-4 w-4 text-[#FFE066]" />
                </span>
              </motion.a>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
```

### `components/ui/hero-island.tsx`

```tsx
import { AnimatePresence, motion, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { CloudStack, lightningAt, type CloudLook } from "./cloud-shader";
import { useRef } from "react";

/**
 * "2.5D" island hero (Prisma-style close-up camera).
 * The client's still is split into depth layers:
 *   sky plate  →  far clouds  →  mid clouds  →  ISLAND (cut-out)  →  glows/steam  →  near clouds (blurred, in front)
 * Each layer moves at its own speed with the pointer and with scroll, the island slowly floats,
 * and clouds really pass BEHIND the island and IN FRONT of it. Positions are % of the still.
 */

export interface IslandSprite { src: string; aspect: number }
export interface IslandLayers {
  sky: string;
  island: string;
  aspect: number; // width / height of the still
  mood: "day" | "dusk";
  focusX: number; // % — horizontal point kept in view when the still is cropped
  far: IslandSprite[]; // small clouds in the upper sky (behind poles & trees)
  mid: IslandSprite[]; // big clouds behind the island
  near: IslandSprite[]; // big clouds in front (blurred)
  sun?: { x: number; y: number };
  laptop: { x: number; y: number };
  mug: { x: number; y: number };
  windows: { x: number; y: number }[];
  /** look of the procedural volumetric clouds + where the horizon is (uv, y up) */
  clouds: CloudLook & { horizon: number };
}

const pct = (v: number) => `${v}%`;

function useDepth() {
  const px = useMotionValue(0), py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 40, damping: 16 }), sy = useSpring(py, { stiffness: 40, damping: 16 });
  useEffect(() => {
    const on = (e: PointerEvent) => { px.set(e.clientX / window.innerWidth - 0.5); py.set(e.clientY / window.innerHeight - 0.5); };
    window.addEventListener("pointermove", on, { passive: true });
    return () => window.removeEventListener("pointermove", on);
  }, [px, py]);
  const { scrollY } = useScroll();
  return { sx, sy, scrollY };
}

function Layer({ children, d, depth, scrollK, className = "" }: { children: ReactNode; d: ReturnType<typeof useDepth>; depth: number; scrollK: number; className?: string }) {
  const x = useTransform(d.sx, (v) => -v * depth);
  const y = useTransform([d.sy, d.scrollY] as MotionValue<number>[], ([p, s]: number[]) => -p * depth * 0.6 + s * scrollK);
  return <motion.div className={`absolute inset-0 ${className}`} style={{ x, y }}>{children}</motion.div>;
}

function Sail({ s, top, width, dur, delay, opacity = 1, blur = 0, flip = false }: { s: IslandSprite; top: number; width: number; dur: number; delay: number; opacity?: number; blur?: number; flip?: boolean }) {
  return (
    <img
      src={s.src}
      alt=""
      aria-hidden
      draggable={false}
      className="ea-isail absolute select-none"
      style={{ top: pct(top), width: pct(width), aspectRatio: String(s.aspect), opacity, filter: blur ? `blur(${blur}px)` : undefined, scale: flip ? "-1 1" : undefined, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }}
    />
  );
}

function Glow({ x, y, size, color, dur, delay = 0 }: { x: number; y: number; size: number; color: string; dur: number; delay?: number }) {
  return (
    <motion.div
      aria-hidden
      className="absolute rounded-full"
      style={{ left: pct(x), top: pct(y), width: pct(size), aspectRatio: "1", translateX: "-50%", translateY: "-50%", background: `radial-gradient(circle, ${color} 0%, transparent 65%)`, mixBlendMode: "screen" }}
      animate={{ scale: [1, 1.2, 1], opacity: [0.7, 1, 0.7] }}
      transition={{ duration: dur, delay, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function Steam({ x, y }: { x: number; y: number }) {
  return (
    <div aria-hidden className="absolute" style={{ left: pct(x), top: pct(y), width: "1.5%", aspectRatio: "0.45", transform: "translate(-50%, -100%)" }}>
      <svg viewBox="0 0 20 44" className="h-full w-full overflow-visible">
        {[0, 1, 2].map((i) => (
          <motion.path
            key={i}
            d={i % 2 ? "M10,44 C4,36 16,28 10,20 C4,12 14,6 10,0" : "M10,44 C16,36 4,28 10,20 C16,12 6,6 10,0"}
            fill="none" stroke="rgba(255,250,240,0.75)" strokeWidth={2.2} strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: 6 }}
            animate={{ pathLength: [0, 1, 1], opacity: [0, 0.85, 0], y: [6, -4, -16] }}
            transition={{ duration: 3.4, delay: i * 1.1, repeat: Infinity, ease: "easeOut" }}
          />
        ))}
      </svg>
    </div>
  );
}

const STARS = Array.from({ length: 50 }, (_, i) => ({ x: (i * 41.3) % 100, y: (i * 13.7) % 34, s: i % 6 === 0 ? 2.4 : 1.3, d: (i % 9) * 0.4, dur: 2.6 + (i % 4) * 0.5 }));
/** Pure-CSS stars & shooting stars (compositor-only, no JS per frame). */
function Stars() {
  return (
    <>
      {STARS.map((s, i) => (
        <span key={i} aria-hidden className="ea-star absolute rounded-full bg-[#F4F1FF]" style={{ left: pct(s.x), top: pct(s.y), width: s.s, height: s.s, boxShadow: s.s > 2 ? "0 0 6px 1px rgba(200,210,255,0.7)" : undefined, animationDuration: `${s.dur}s`, animationDelay: `${s.d}s` }} />
      ))}
      {[0, 1].map((k) => (
        <span key={k} aria-hidden className="ea-shoot absolute h-[2px] w-[7%] rounded-full" style={{ top: k ? "4%" : "10%", left: k ? "40%" : "80%", background: "linear-gradient(90deg, transparent, #F4F1FF)", animationDuration: `${8 + k * 5}s`, animationDelay: `${k * 4}s` }} />
      ))}
    </>
  );
}

function SunRays({ x, y }: { x: number; y: number }) {
  return (
    <motion.div
      aria-hidden
      className="absolute"
      style={{ left: pct(x), top: pct(y), width: "55%", aspectRatio: "1", translateX: "-50%", translateY: "-50%", background: "repeating-conic-gradient(from 0deg, rgba(255,240,190,0.18) 0deg 4deg, transparent 4deg 13deg)", maskImage: "radial-gradient(circle, black 0%, transparent 62%)", WebkitMaskImage: "radial-gradient(circle, black 0%, transparent 62%)", mixBlendMode: "screen" }}
      animate={{ rotate: 360 }}
      transition={{ duration: 150, repeat: Infinity, ease: "linear" }}
    />
  );
}

function Birds({ mood }: { mood: "day" | "dusk" }) {
  if (mood === "dusk") return null;
  return (
    <motion.div aria-hidden className="absolute" style={{ top: "9%", left: 0, width: "6%" }} initial={{ x: "-150%" }} animate={{ x: ["-150%", "1800%"], y: ["0%", "-40%", "15%"] }} transition={{ duration: 40, repeat: Infinity, ease: "linear", repeatDelay: 5 }}>
      <svg viewBox="0 0 120 50" className="w-full overflow-visible">
        {[[10, 30, 1], [40, 18, 0.85], [62, 34, 0.7], [88, 22, 0.75], [104, 40, 0.6]].map(([x, y, s], i) => (
          <motion.path key={i} d={`M${x - 9 * s},${y} Q${x - 4 * s},${y - 6 * s} ${x},${y} Q${x + 4 * s},${y - 6 * s} ${x + 9 * s},${y}`} stroke="#4A4030" strokeWidth={2} fill="none" strokeLinecap="round" style={{ originX: `${x}px`, originY: `${y}px` }} animate={{ scaleY: [1, 0.25, 1] }} transition={{ duration: 0.7 + i * 0.08, repeat: Infinity }} />
        ))}
      </svg>
    </motion.div>
  );
}

const MOTES = Array.from({ length: 26 }, (_, i) => ({ left: 20 + ((i * 37) % 60), top: 25 + ((i * 53) % 45), size: 3 + (i % 4), dur: 5 + (i % 5), delay: (i % 7) * 0.7 }));
function Motes({ mood }: { mood: "day" | "dusk" }) {
  const bg = mood === "dusk" ? "radial-gradient(circle, #FFF6C8 0%, rgba(255,220,120,0.7) 40%, transparent 70%)" : "radial-gradient(circle, #FFFFFF 0%, rgba(255,240,200,0.6) 40%, transparent 70%)";
  const glow = mood === "dusk" ? "0 0 12px 3px rgba(255,214,120,0.55)" : "0 0 8px 2px rgba(255,240,200,0.4)";
  return (
    <>
      {MOTES.map((m, i) => (
        <span key={i} aria-hidden className={`ea-mote absolute rounded-full ${mood === "dusk" ? "" : "ea-mote-day"}`} style={{ left: pct(m.left), top: pct(m.top), width: m.size, height: m.size, background: bg, boxShadow: glow, animationDuration: `${m.dur}s`, animationDelay: `-${m.delay}s` }} />
      ))}
    </>
  );
}

/** Long soft beams of light falling from the sun (day) or the moon (night), slowly breathing. */
function LightShafts({ from, mood }: { from: { x: number; y: number }; mood: "day" | "dusk" }) {
  const beams = mood === "day"
    ? [{ a: 196, w: 5, o: 0.32 }, { a: 205, w: 3, o: 0.24 }, { a: 214, w: 6, o: 0.2 }, { a: 188, w: 4, o: 0.22 }, { a: 224, w: 3, o: 0.16 }]
    : [{ a: 118, w: 4, o: 0.12 }, { a: 128, w: 6, o: 0.1 }, { a: 138, w: 3, o: 0.09 }, { a: 147, w: 5, o: 0.07 }];
  const color = mood === "day" ? "255,236,190" : "170,190,255";
  return (
    <div aria-hidden className="absolute inset-0" style={{ mixBlendMode: "screen" }}>
      {beams.map((b, i) => (
        <motion.div
          key={i}
          className="absolute origin-left"
          style={{ left: pct(from.x), top: pct(from.y), width: "130%", height: `${b.w}%`, rotate: b.a, translateY: "-50%", background: `linear-gradient(90deg, rgba(${color},${b.o}) 0%, rgba(${color},${b.o * 0.5}) 35%, transparent 80%)`, maskImage: "linear-gradient(to bottom, transparent, black 40%, black 60%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, transparent, black 40%, black 60%, transparent)" }}
          animate={{ opacity: [0.5, 1, 0.6, 0.9, 0.5], rotate: [b.a - 1.2, b.a + 1.2, b.a - 1.2] }}
          transition={{ duration: 10 + i * 2.3, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

/** Whole-sky flash synced with the lightning inside the cloud shaders. */
function SkyFlash() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const f = lightningAt(performance.now());
      if (ref.current) {
        ref.current.style.opacity = String(Math.min(0.55, f.i * 0.45));
        ref.current.style.background = `radial-gradient(60% 60% at ${f.x * 100}% ${(1 - f.y) * 100}%, rgba(200,215,255,0.9), rgba(120,140,255,0.15) 55%, transparent 80%)`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0" style={{ opacity: 0, mixBlendMode: "screen" }} />;
}

export function HeroIsland({ layers, alt = "", zoom = 0.74 }: { layers: IslandLayers; alt?: string; zoom?: number }) {
  const d = useDepth();
  const L = layers;
  const dusk = L.mood === "dusk";
  // cover on landscape; on tall phones cap the zoom (≤ 2.5× width) and let the sky gradient fill above/below
  // `zoom` < 1 shows more of the still than a plain cover crop; the gaps above/below are filled
  // with a gradient sampled from the still's own top/bottom edges (and the edges are feathered).
  const box = `max(100cqw, min(calc(100cqh * ${L.aspect} * ${zoom}), 250cqw))`;
  const skyFill = L.mood === "dusk" ? "linear-gradient(to bottom, #00133A 0%, #0B2560 30%, #22458E 60%, #203E82 100%)" : "linear-gradient(to bottom, #76A3CB 0%, #A9B9CF 30%, #DABEB7 60%, #BAA5AB 100%)";
  return (
    <div className="absolute inset-0 overflow-hidden [container-type:size]" style={{ background: skyFill }} aria-hidden={!alt} role={alt ? "img" : undefined} aria-label={alt || undefined}>
      <style>{`
        .ea-isail{left:100%;animation-name:ea-isail;animation-timing-function:linear;animation-iteration-count:infinite;will-change:transform}
        @keyframes ea-isail{from{transform:translateX(0)}to{transform:translateX(calc(-100% - ${box}))}}
        .ea-float{animation:ea-float 9s ease-in-out infinite}
        .ea-star{animation:ea-twk 3s ease-in-out infinite;will-change:opacity}
        @keyframes ea-twk{0%,100%{opacity:.2}50%{opacity:1}}
        .ea-shoot{opacity:0;rotate:-22deg;animation:ea-shoot 10s ease-in infinite}
        @keyframes ea-shoot{0%,88%{transform:translate(0,0);opacity:0}90%{opacity:1}100%{transform:translate(-300%,800%);opacity:0}}
        .ea-mote{animation:ea-mote 6s ease-in-out infinite;will-change:transform,opacity}
        .ea-mote-day{--mo:.6}
        @keyframes ea-mote{0%,100%{transform:translate(0,0);opacity:.2}30%{transform:translate(14px,-36px);opacity:var(--mo,1)}60%{transform:translate(-8px,-8px);opacity:calc(var(--mo,1)*.5)}}
        @keyframes ea-float{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-1.4%) rotate(-0.35deg)}}
        @media (prefers-reduced-motion: reduce){.ea-isail{animation:none;left:30%}.ea-float,.ea-star,.ea-shoot,.ea-mote{animation:none}}
      `}</style>
      <AnimatePresence initial={false}>
        <motion.div key={L.island} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }}>
          {/* slow camera push-in */}
          <motion.div className="absolute inset-0" animate={{ scale: [1, 1.04, 1] }} transition={{ duration: 44, repeat: Infinity, ease: "easeInOut" }}>
            <div className="absolute" style={{ left: pct(L.focusX), top: "44%", transform: `translate(-${L.focusX}%, -44%)`, width: box, aspectRatio: String(L.aspect), maskImage: "linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)", WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)" }}>
              {/* 1 · sky plate */}
              <Layer d={d} depth={10} scrollK={0.45}>
                <img src={L.sky} alt="" className="absolute inset-0 h-full w-full select-none" draggable={false} />
                {L.mood === "dusk" && <Stars />}
                {L.sun && <SunRays x={L.sun.x} y={L.sun.y} />}
                <LightShafts from={L.sun ?? { x: 8, y: -8 }} mood={L.mood} />
                {L.sun && <Glow x={L.sun.x} y={L.sun.y} size={16} color="rgba(255,244,200,0.8)" dur={6} />}
                <Birds mood={L.mood} />
              </Layer>
              {/* 1b · procedural clouds BEHIND the island: cloud sea → horizon cumulus → high wisps (one WebGL pass) */}
              <Layer d={d} depth={14} scrollK={0.42}>
                <CloudStack
                  look={L.clouds} horizon={L.clouds.horizon} aspect={L.aspect} lightning={dusk}
                  layers={[
                    { bottom: 0, top: L.clouds.horizon + 0.02, soft: 0.06, coverage: 0.42, scale: 1.6, speed: 0.012, alpha: 0.85, seed: 3.1, puff: 0.55, perspective: 1 },
                    { bottom: L.clouds.horizon - 0.08, top: L.clouds.horizon + 0.24, soft: 0.1, coverage: 0.5, scale: 2.4, stretch: 1.2, speed: 0.006, alpha: 0.85, seed: 4.2, puff: 1 },
                    { bottom: L.clouds.horizon + 0.08, top: 1, soft: 0.12, coverage: 0.6, scale: 2.2, stretch: 3.2, speed: 0.01, alpha: 0.35, seed: 11.7 },
                  ]}
                />
              </Layer>
              {/* 2 · far clouds (upper sky) */}
              <Layer d={d} depth={18} scrollK={0.38}>
                {L.far.map((s, i) => (
                  <Sail key={i} s={s} top={[3, 9, 15, 6][i % 4]} width={[13, 9, 11, 7][i % 4]} dur={[120, 150, 170, 140][i % 4]} delay={[20, 80, 130, 50][i % 4]} opacity={[0.9, 0.75, 0.8, 0.6][i % 4]} flip={i % 2 === 1} />
                ))}
              </Layer>
              {/* 3 · mid clouds — they pass BEHIND the island */}
              <Layer d={d} depth={28} scrollK={0.3}>
                {L.mid.map((s, i) => (
                  <Sail key={i} s={s} top={[30, 46, 58, 38][i % 4]} width={[34, 40, 30, 26][i % 4]} dur={[90, 110, 130, 100][i % 4]} delay={[10, 55, 95, 75][i % 4]} opacity={[0.6, 0.5, 0.62, 0.45][i % 4]} flip={i % 2 === 1} />
                ))}
              </Layer>
              {/* 4 · the island (cut-out) + its life */}
              <Layer d={d} depth={46} scrollK={0.18}>
                <div className="ea-float absolute inset-0">
                  <img src={L.island} alt="" className="absolute inset-0 h-full w-full select-none" draggable={false} />
                  {L.windows.map((w, i) => (
                    <Glow key={i} x={w.x} y={w.y} size={L.mood === "dusk" ? 5 : 3} color={L.mood === "dusk" ? "rgba(255,190,90,0.9)" : "rgba(255,210,140,0.6)"} dur={2.6 + i * 0.7} delay={i * 0.5} />
                  ))}
                  <Glow x={L.laptop.x} y={L.laptop.y} size={L.mood === "dusk" ? 9 : 6} color={L.mood === "dusk" ? "rgba(255,200,120,0.85)" : "rgba(200,225,255,0.7)"} dur={3.2} />
                  <Steam x={L.mug.x} y={L.mug.y} />
                  <Motes mood={L.mood} />
                </div>
              </Layer>
              {dusk && <SkyFlash />}
              {/* 5 · near clouds — volumetric fog + blurred sprites rolling IN FRONT of the island */}
              <Layer d={d} depth={80} scrollK={-0.12}>
                <CloudStack
                  look={L.clouds} horizon={L.clouds.horizon} aspect={L.aspect} lightning={dusk} maxScale={1}
                  layers={[
                    { bottom: 0.3, top: 0.62, soft: 0.14, coverage: 0.62, scale: 1.1, stretch: 2.4, speed: 0.035, alpha: 0.38, seed: 57.9 },
                    { bottom: -0.05, top: 0.36, soft: 0.2, coverage: 0.45, scale: 1.3, stretch: 1.6, speed: 0.028, alpha: 0.95, seed: 23.4, puff: 0.35 },
                  ]}
                />
                {L.near.slice(0, 2).map((s, i) => (
                  <Sail key={i} s={s} top={[74, 82, 70, 86][i % 4]} width={[46, 58, 38, 64][i % 4]} dur={[70, 95, 85, 120][i % 4]} delay={[0, 40, 65, 20][i % 4]} opacity={[0.55, 0.6, 0.5, 0.6][i % 4]} flip={i % 2 === 0} />
                ))}
              </Layer>
            </div>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
```

### `components/ui/cloud-shader.tsx`

```tsx
import { useEffect, useRef } from "react";

/**
 * Procedural, lit, volumetric-looking clouds — fast version.
 * - ONE WebGL context per stack; a stack composites up to 3 cloud layers back-to-front in a single pass.
 * - Noise comes from a small tileable texture (1 fetch per octave) instead of per-pixel hashing.
 * - The canvas only covers the vertical band the stack needs (no wasted pixels).
 * - Adaptive resolution: starts sharp (up to device pixel ratio 1.5) and only lowers the render scale if
 *   frames take too long, then climbs back. Runs at the display rate, pauses off-screen / hidden tab.
 * - One still frame for prefers-reduced-motion; renders nothing if WebGL is unavailable.
 */

export interface CloudLook {
  hi: string; mid: string; lo: string; haze: string;
  light: [number, number]; // light position in box uv (0..1, y up)
}

export interface CloudLayer {
  bottom: number; top: number; soft?: number; // band in box uv (y up)
  coverage?: number; scale?: number; stretch?: number; speed?: number;
  alpha?: number; seed?: number; puff?: number;
  perspective?: number; // 0 flat · 1 cloud sea toward the horizon
}

export interface CloudStackProps {
  look: CloudLook;
  horizon: number;
  /** box aspect (w/h) — uv.x is scaled by it */
  aspect: number;
  layers: CloudLayer[]; // back → front, max 3
  lightning?: boolean;
  /** upper bound of the render scale relative to CSS px (adaptive below it) */
  maxScale?: number;
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform sampler2D uNoise;
uniform vec2 uRes; uniform float uTime, uAspect, uHorizon, uFlash;
uniform vec2 uRegion, uLight, uFlashPos;
uniform vec3 uHi, uMid, uLo, uHaze;
uniform vec4 uBand[3];   // bottom, top, soft, enabled
uniform vec4 uP1[3];     // coverage, scale, stretch, speed
uniform vec4 uP2[3];     // alpha, seed, puff, perspective

float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / 256.0).x;
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm3(vec2 p){ float v = 0.5 * n2(p); p = M * p; v += 0.25 * n2(p); p = M * p; v += 0.125 * n2(p); return v / 0.875; }
float fbm5(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * n2(p); p = M * p; a *= 0.5; } return v / 0.96875; }
float bil4(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * (1.0 - abs(n2(p) * 2.0 - 1.0)); p = M * p; a *= 0.5; } return v / 0.9375; }

vec4 layer(int k, vec2 uv, float ar, float t){
  vec4 B = uBand[0], P1 = uP1[0], P2 = uP2[0];
  if (k == 1){ B = uBand[1]; P1 = uP1[1]; P2 = uP2[1]; }
  if (k == 2){ B = uBand[2]; P1 = uP1[2]; P2 = uP2[2]; }
  if (B.w < 0.5) return vec4(0.0);
  float band = smoothstep(B.x, B.x + B.z, uv.y) * (1.0 - smoothstep(B.y - B.z, B.y, uv.y));
  if (band < 0.003) return vec4(0.0);
  float cov = P1.x, sc = P1.y, str = P1.z, spd = P1.w;
  float alpha = P2.x, seed = P2.y, puff = P2.z, persp = P2.w;

  vec2 pf = vec2(uv.x * ar / str, uv.y) * sc;
  float dz = max(uHorizon - uv.y, 0.012);
  float z = 1.0 / dz;
  vec2 pp = vec2((uv.x - 0.5) * ar * z * 0.28, z * 0.28) * sc;
  vec2 p = mix(pf, pp, persp) + vec2(seed, seed * 0.37);
  p.x += t * spd; p.y -= t * spd * 0.35 * persp;

  // one level of domain warp (cheap) + detail
  vec2 q = vec2(fbm3(p + vec2(0.0, t * 0.04)), fbm3(p + vec2(5.2, 1.3) - t * 0.03));
  vec2 w = p + 2.2 * q;
  float d = mix(fbm5(w), bil4(w * 0.9) * 0.8, puff);
  float hb = clamp((uv.y - B.x) / max(B.y - B.x, 1e-3), 0.0, 1.0);
  d -= puff * (hb * hb * 0.22 - 0.05);
  float c = smoothstep(cov, cov + 0.22, d) * band;
  if (c < 0.003) return vec4(0.0);

  // light: 2 short samples toward the light (Beer-Lambert) + powder
  vec2 toL = normalize(uLight - uv + 1e-4) * 0.05 * mix(1.0, 0.35, persp) * sc;
  float occ = max(fbm3(w + toL) - cov, 0.0) + max(fbm3(w + 2.2 * toL) - cov, 0.0);
  float beer = exp(-occ * 3.2);
  float powder = 1.0 - exp(-max(d - cov, 0.0) * 6.0);
  float lit = clamp(beer * mix(0.55, 1.0, powder) * 1.25, 0.0, 1.0);
  float thick = smoothstep(cov, cov + 0.5, d);

  vec3 col = mix(uLo, uMid, smoothstep(0.05, 0.6, lit));
  col = mix(col, uHi, smoothstep(0.55, 1.0, lit) * (1.0 - 0.35 * thick));
  float ld = length((uv - uLight) * vec2(ar, 1.0));
  col += uHi * 0.45 * exp(-ld * 2.2) * (1.0 - thick);
  float far = persp * smoothstep(0.35, 0.0, dz);
  col = mix(col, uHaze, far * 0.85);
  float fd = length((uv - uFlashPos) * vec2(ar, 1.0));
  col += vec3(0.85, 0.9, 1.0) * uFlash * (exp(-fd * 3.0) * (0.6 + thick) + 0.12);
  float a = c * alpha * (1.0 - far * 0.35);
  return vec4(col * a, a); // premultiplied
}

void main(){
  vec2 lc = gl_FragCoord.xy / uRes;
  vec2 uv = vec2(lc.x, mix(uRegion.x, uRegion.y, lc.y));
  float ar = uAspect;
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 3; k++){
    vec4 s = layer(k, uv, ar, uTime);
    acc = s + acc * (1.0 - s.a); // later layers are in front
  }
  gl_FragColor = acc;
}`;

const fract = (v: number) => v - Math.floor(v);
const h1 = (n: number) => fract(Math.sin(n * 127.1) * 43758.5453);
/** Deterministic lightning clock shared by every stack (and the sky flash overlay). */
export function lightningAt(nowMs: number): { i: number; x: number; y: number } {
  const slot = Math.floor(nowMs / 11000);
  const start = 1500 + h1(slot) * 7000;
  const t = nowMs - slot * 11000 - start;
  if (h1(slot + 7.3) < 0.35 || t < 0 || t > 900) return { i: 0, x: 0.5, y: 0.5 };
  const pulse = (c: number, w: number) => Math.exp(-((t - c) * (t - c)) / (w * w));
  const i = 1.5 * pulse(40, 35) + 0.7 * pulse(180, 45) + 1.2 * pulse(330, 60);
  return { i, x: 0.15 + h1(slot + 3.1) * 0.7, y: 0.25 + h1(slot + 5.7) * 0.45 };
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function noiseTexture(gl: WebGLRenderingContext) {
  const N = 256, data = new Uint8Array(N * N * 4);
  let s = 1337;
  for (let i = 0; i < N * N; i++) { s = (s * 1664525 + 1013904223) >>> 0; const v = s >>> 24; data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

export function CloudStack({ look, horizon, aspect, layers, lightning = false, maxScale = 1.5 }: CloudStackProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const L = layers.slice(0, 3);
  // vertical region actually covered by the bands (box uv, y up)
  const y0 = Math.max(0, Math.min(...L.map((l) => l.bottom)));
  const y1 = Math.min(1, Math.max(...L.map((l) => l.top)));
  const opts = useRef({ look, horizon, aspect, L, lightning, y0, y1 });
  opts.current = { look, horizon, aspect, L, lightning, y0, y1 };

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: "high-performance" }) as WebGLRenderingContext | null;
    if (!gl) return;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    noiseTexture(gl);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform1i(U("uNoise"), 0);
    const u = { res: U("uRes"), time: U("uTime"), aspect: U("uAspect"), horizon: U("uHorizon"), flash: U("uFlash"), region: U("uRegion"), light: U("uLight"), flashPos: U("uFlashPos"), hi: U("uHi"), mid: U("uMid"), lo: U("uLo"), haze: U("uHaze"), band: U("uBand"), p1: U("uP1"), p2: U("uP2") };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cap = Math.min(maxScale, dpr) * (window.innerWidth < 768 ? 0.8 : 1);
    let scale = Math.min(1, cap); // adaptive render scale (CSS px → canvas px)
    let raf = 0, visible = true, lastT = 0, slow = 0, fast = 0;
    const t0 = -h1(Math.random()) * 60000;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const w = Math.max(2, Math.round(r.width * scale)), h = Math.max(2, Math.round(r.height * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    };
    const draw = (now: number) => {
      const o = opts.current;
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform1f(u.time, (now - t0) / 1000);
      gl.uniform1f(u.aspect, o.aspect);
      gl.uniform1f(u.horizon, o.horizon);
      gl.uniform2f(u.region, o.y0, o.y1);
      gl.uniform2f(u.light, o.look.light[0], o.look.light[1]);
      gl.uniform3fv(u.hi, hex(o.look.hi)); gl.uniform3fv(u.mid, hex(o.look.mid)); gl.uniform3fv(u.lo, hex(o.look.lo)); gl.uniform3fv(u.haze, hex(o.look.haze));
      const band: number[] = [], p1: number[] = [], p2: number[] = [];
      for (let k = 0; k < 3; k++) {
        const l = o.L[k];
        if (!l) { band.push(0, 0, 0, 0); p1.push(0, 1, 1, 0); p2.push(0, 0, 0, 0); continue; }
        band.push(l.bottom, l.top, l.soft ?? 0.12, 1);
        p1.push(l.coverage ?? 0.5, l.scale ?? 3, l.stretch ?? 1, l.speed ?? 0.02);
        p2.push(l.alpha ?? 1, l.seed ?? 0, l.puff ?? 0, l.perspective ?? 0);
      }
      gl.uniform4fv(u.band, band); gl.uniform4fv(u.p1, p1); gl.uniform4fv(u.p2, p2);
      const f = o.lightning ? lightningAt(now) : { i: 0, x: 0.5, y: 0.5 };
      gl.uniform1f(u.flash, f.i); gl.uniform2f(u.flashPos, f.x, f.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible) { lastT = 0; return; }
      if (lastT) {
        const dt = now - lastT;
        // adaptive quality: keep the frame budget, trade resolution for smoothness
        if (dt > 24) { if (++slow > 8) { scale = Math.max(0.35, scale * 0.85); slow = 0; fast = 0; resize(); } }
        else if (dt < 18) { if (++fast > 90 && scale < cap) { scale = Math.min(cap, scale * 1.1); fast = 0; slow = 0; resize(); } }
        else { slow = Math.max(0, slow - 1); }
      }
      lastT = now;
      draw(now);
    };
    resize();
    draw(performance.now());
    if (!reduce) raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(() => { resize(); draw(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; });
    io.observe(canvas);
    const onVis = () => { visible = !document.hidden; };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [maxScale]);

  // the canvas only spans the band region of the box
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute left-0 w-full"
      style={{ bottom: `${y0 * 100}%`, height: `${(y1 - y0) * 100}%` }}
    />
  );
}
```

### `assets/hero/island/layers.ts`

```ts
/* Island depth layers built from the client stills (2103×748) + the client cloud sprites. */
import type { IslandLayers, IslandSprite } from "../../../components/ui/hero-island";
import darkSky from "./dark-sky.webp";
import darkIsland from "./dark-island.webp";
import lightSky from "./light-sky.webp";
import lightIsland from "./light-island.webp";
import dayLow from "./cloud_day_low.webp";
import dayLargeSoft from "./cloud_day_large-soft.webp";
import dayLowSoft from "./cloud_day_low-soft.webp";
import nightLargeSoft from "./cloud_night_large-soft.webp";
import lightS3Soft from "../clouds/light-3-soft.webp";
import lightS4Soft from "../clouds/light-4-soft.webp";
import lightS5Soft from "../clouds/light-5-soft.webp";
import lightS6Soft from "../clouds/light-6-soft.webp";
import darkS3Soft from "../clouds/dark-3-soft.webp";
import darkS4Soft from "../clouds/dark-4-soft.webp";
import darkS5Soft from "../clouds/dark-5-soft.webp";
import darkS6Soft from "../clouds/dark-6-soft.webp";
import lightS0 from "../clouds/light-0.webp";
import lightS1 from "../clouds/light-1.webp";
import lightS2 from "../clouds/light-2.webp";
import darkS0 from "../clouds/dark-0.webp";
import darkS1 from "../clouds/dark-1.webp";
import darkS2 from "../clouds/dark-2.webp";

export const LIGHT_ISLAND: IslandLayers = {
  sky: lightSky, island: lightIsland, aspect: 2103 / 748, mood: "day", focusX: 48,
  far: [{ src: lightS0, aspect: 4.53 }, { src: lightS1, aspect: 5.35 }, { src: dayLow, aspect: 5.875 }, { src: lightS2, aspect: 8.117 }] as IslandSprite[],
  mid: [{ src: dayLargeSoft, aspect: 2.468 }, { src: dayLowSoft, aspect: 3.862 }, { src: lightS5Soft, aspect: 3.48 }, { src: lightS3Soft, aspect: 4.034 }] as IslandSprite[],
  near: [{ src: dayLargeSoft, aspect: 2.468 }, { src: lightS6Soft, aspect: 2.943 }, { src: dayLowSoft, aspect: 3.862 }, { src: lightS4Soft, aspect: 3.836 }] as IslandSprite[],
  sun: { x: 92.63, y: 30.21 },
  laptop: { x: 51.45, y: 52.01 },
  mug: { x: 55.92, y: 49.87 },
  clouds: { hi: "#FFF7EA", mid: "#F1CDBE", lo: "#A79DC2", haze: "#FBE3C4", light: [0.926, 0.698], horizon: 0.67 },
  windows: [{ x: 28.86, y: 40.78 }, { x: 24.73, y: 42.51 }],
};

export const DARK_ISLAND: IslandLayers = {
  sky: darkSky, island: darkIsland, aspect: 2103 / 748, mood: "dusk", focusX: 48,
  far: [{ src: darkS0, aspect: 5.364 }, { src: darkS1, aspect: 4.75 }, { src: darkS2, aspect: 7.962 }, { src: darkS0, aspect: 5.364 }] as IslandSprite[],
  mid: [{ src: nightLargeSoft, aspect: 2.476 }, { src: darkS5Soft, aspect: 3.467 }, { src: darkS3Soft, aspect: 3.961 }, { src: nightLargeSoft, aspect: 2.476 }] as IslandSprite[],
  near: [{ src: nightLargeSoft, aspect: 2.476 }, { src: darkS6Soft, aspect: 2.916 }, { src: darkS4Soft, aspect: 3.852 }, { src: nightLargeSoft, aspect: 2.476 }] as IslandSprite[],
  laptop: { x: 52.92, y: 54.01 },
  mug: { x: 57.44, y: 50.8 },
  clouds: { hi: "#A9BBFF", mid: "#4A60B4", lo: "#121C52", haze: "#2B438F", light: [0.18, 1.15], horizon: 0.645 },
  windows: [{ x: 24.35, y: 41.84 }, { x: 29.2, y: 41.18 }],
};
```

### `components/ui/hero-cinemagraph.tsx`

```tsx
import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";

/**
 * Cinemagraph hero background: the client's still + the client's own cloud sprites, animated.
 * - sky:  small clouds sailing across the upper sky (above poles, wires and trees)
 * - mid:  medium clouds drifting slowly in the open sky on the right
 * - sea:  big clouds rolling across the bottom, IN FRONT of the island's underside → real depth
 * + sun glow (and slow rays by day), laptop glow, mug steam, a flock of birds,
 *   stars + shooting star at dusk, light motes, Ken Burns, scroll parallax, cross-fade on theme change.
 * Everything is positioned in image coordinates inside a "cover box" (CSS container units),
 * so overlays stay glued to the picture at any viewport size.
 */

export interface CinemaLayers {
  base: string;
  /** width / height of the still */
  aspect: number;
  /** cloud sprites (transparent PNG/WebP), by role. Each entry: url + its own aspect (w/h). */
  sprites: { sky: Sprite[]; mid: Sprite[]; sea: Sprite[] };
  /** points of interest in % of the still */
  sun: { x: number; y: number };
  laptop: { x: number; y: number };
  mug: { x: number; y: number };
  mood: "day" | "dusk";
  /** optional CSS filter for the sea clouds (e.g. to warm them up at dusk) */
  seaFilter?: string;
  /** horizontal focus of the still, used for cropping (default 50) */
  focusX?: number;
}
export interface Sprite { src: string; aspect: number }

const pct = (v: number) => `${v}%`;

/** A sprite that sails across the box from right to left, forever. Uses CSS for zero JS cost. */
function Sail({ s, top, width, dur, delay, opacity = 1, filter, flip = false }: { s: Sprite; top: number; width: number; dur: number; delay: number; opacity?: number; filter?: string; flip?: boolean }) {
  return (
    <img
      src={s.src}
      alt=""
      aria-hidden
      draggable={false}
      className="ea-sail absolute select-none"
      style={{ top: pct(top), width: pct(width), aspectRatio: String(s.aspect), opacity, filter, scale: flip ? "-1 1" : undefined, animationDuration: `${dur}s`, animationDelay: `-${delay}s`, ["--w" as string]: pct(width) }}
    />
  );
}

/** A sprite that drifts back and forth in place and slowly "breathes". */
function Drift({ s, x, y, width, dur, opacity = 1 }: { s: Sprite; x: number; y: number; width: number; dur: number; opacity?: number }) {
  return (
    <motion.img
      src={s.src}
      alt=""
      aria-hidden
      draggable={false}
      className="absolute select-none"
      style={{ left: pct(x), top: pct(y), width: pct(width), aspectRatio: String(s.aspect), opacity }}
      animate={{ x: ["-6%", "10%", "-6%"], y: ["0%", "-6%", "0%"], scaleX: [1, 1.05, 1] }}
      transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function Glow({ x, y, size, color, dur }: { x: number; y: number; size: number; color: string; dur: number }) {
  return (
    <motion.div
      aria-hidden
      className="absolute rounded-full"
      style={{ left: pct(x), top: pct(y), width: pct(size), aspectRatio: "1", translateX: "-50%", translateY: "-50%", background: `radial-gradient(circle, ${color} 0%, transparent 65%)`, mixBlendMode: "screen" }}
      animate={{ scale: [1, 1.18, 1], opacity: [0.75, 1, 0.75] }}
      transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function SunRays({ x, y }: { x: number; y: number }) {
  return (
    <motion.div
      aria-hidden
      className="absolute"
      style={{ left: pct(x), top: pct(y), width: "70%", aspectRatio: "1", translateX: "-50%", translateY: "-50%", background: "repeating-conic-gradient(from 0deg, rgba(255,240,190,0.16) 0deg 4deg, transparent 4deg 14deg)", maskImage: "radial-gradient(circle, black 0%, transparent 62%)", WebkitMaskImage: "radial-gradient(circle, black 0%, transparent 62%)", mixBlendMode: "screen" }}
      animate={{ rotate: 360 }}
      transition={{ duration: 160, repeat: Infinity, ease: "linear" }}
    />
  );
}

function Steam({ x, y }: { x: number; y: number }) {
  return (
    <div aria-hidden className="absolute" style={{ left: pct(x), top: pct(y), width: "2.4%", aspectRatio: "0.45", transform: "translate(-50%, -100%)" }}>
      <svg viewBox="0 0 20 44" className="h-full w-full overflow-visible">
        {[0, 1, 2].map((i) => (
          <motion.path
            key={i}
            d={i % 2 ? "M10,44 C4,36 16,28 10,20 C4,12 14,6 10,0" : "M10,44 C16,36 4,28 10,20 C16,12 6,6 10,0"}
            fill="none"
            stroke="rgba(255,250,240,0.7)"
            strokeWidth={2.2}
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: 6 }}
            animate={{ pathLength: [0, 1, 1], opacity: [0, 0.8, 0], y: [6, -4, -14] }}
            transition={{ duration: 3.6, delay: i * 1.2, repeat: Infinity, ease: "easeOut" }}
          />
        ))}
      </svg>
    </div>
  );
}

function Birds({ mood }: { mood: "day" | "dusk" }) {
  const color = mood === "dusk" ? "#2A1E2A" : "#4A4030";
  return (
    <motion.div
      aria-hidden
      className="absolute"
      style={{ top: "12%", left: 0, width: "9%" }}
      initial={{ x: "-150%" }}
      animate={{ x: ["-150%", "1200%"], y: ["0%", "-40%", "10%"] }}
      transition={{ duration: 34, repeat: Infinity, ease: "linear", repeatDelay: 6 }}
    >
      <svg viewBox="0 0 120 50" className="w-full overflow-visible">
        {[[10, 30, 1], [40, 18, 0.85], [62, 34, 0.7], [88, 22, 0.75], [104, 40, 0.6]].map(([x, y, s], i) => (
          <motion.path
            key={i}
            d={`M${x - 9 * s},${y} Q${x - 4 * s},${y - 6 * s} ${x},${y} Q${x + 4 * s},${y - 6 * s} ${x + 9 * s},${y}`}
            stroke={color}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            style={{ originX: `${x}px`, originY: `${y}px` }}
            animate={{ scaleY: [1, 0.25, 1] }}
            transition={{ duration: 0.7 + i * 0.08, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </svg>
    </motion.div>
  );
}

const STARS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 41.3) % 100, y: (i * 17.7) % 26, s: i % 5 === 0 ? 2.4 : 1.4, d: (i % 7) * 0.5 }));
function Stars() {
  return (
    <>
      {STARS.map((s, i) => (
        <motion.span key={i} aria-hidden className="absolute rounded-full bg-[#FFF6E0]" style={{ left: pct(s.x), top: pct(s.y), width: s.s, height: s.s }} animate={{ opacity: [0.15, 0.95, 0.15] }} transition={{ duration: 3, delay: s.d, repeat: Infinity }} />
      ))}
      <motion.span
        aria-hidden
        className="absolute h-[2px] w-[9%] rounded-full"
        style={{ top: "6%", left: "70%", background: "linear-gradient(90deg, transparent, #FFF6E0)", rotate: -25 }}
        animate={{ x: ["0%", "-320%"], y: ["0%", "900%"], opacity: [0, 1, 0] }}
        transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 9, ease: "easeIn" }}
      />
    </>
  );
}

const MOTES = Array.from({ length: 24 }, (_, i) => ({ left: (i * 37) % 100, top: 28 + ((i * 53) % 40), size: 3 + (i % 4), dur: 6 + (i % 5), delay: (i % 7) * 0.8 }));
function Motes({ mood }: { mood: "day" | "dusk" }) {
  return (
    <>
      {MOTES.map((m, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="absolute rounded-full"
          style={{ left: pct(m.left), top: pct(m.top), width: m.size, height: m.size, background: "radial-gradient(circle, #FFF2B8 0%, rgba(255,210,110,0.6) 40%, transparent 70%)", boxShadow: "0 0 10px 2px rgba(255,214,120,0.45)", opacity: mood === "dusk" ? 1 : 0.45 }}
          animate={{ y: [0, -40, -10, 0], x: [0, 12, -8, 0], scale: [0.6, 1.1, 0.8, 0.6] }}
          transition={{ duration: m.dur, delay: m.delay, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </>
  );
}

export function HeroCinemagraph({ layers, alt = "" }: { layers: CinemaLayers; alt?: string }) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 800], [0, 200]);
  const seaY = useTransform(scrollY, [0, 800], [0, -140]); // front clouds move the other way → depth
  const L = layers;
  const { sky, mid, sea } = L.sprites;
  const fx = L.focusX ?? 50;
  return (
    <motion.div className="absolute inset-0 overflow-hidden [container-type:size]" style={{ y }}>
      <style>{`
        .ea-sail{left:100%;animation-name:ea-sail;animation-timing-function:linear;animation-iteration-count:infinite;will-change:transform}
        @keyframes ea-sail{from{transform:translateX(0)}to{transform:translateX(calc(-100% - var(--box-w, 1672px)))}}
        @media (prefers-reduced-motion: reduce){.ea-sail{animation:none;left:20%}}
      `}</style>
      <AnimatePresence initial={false}>
        <motion.div key={L.base} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }}>
          <motion.div className="absolute inset-0" animate={{ scale: [1.05, 1.11, 1.05] }} transition={{ duration: 40, repeat: Infinity, ease: "easeInOut" }}>
            {/* cover box: same aspect as the still, covers the hero */}
            <div
              className="ea-box absolute"
              style={{ left: pct(fx), top: "50%", transform: `translate(-${fx}%, -50%)`, width: `max(100cqw, calc(100cqh * ${L.aspect}))`, aspectRatio: String(L.aspect), ["--box-w" as string]: `max(100cqw, calc(100cqh * ${L.aspect}))` }}
            >
              <img src={L.base} alt={alt} className="absolute inset-0 h-full w-full select-none" draggable={false} />
              {L.mood === "dusk" && <Stars />}
              {L.mood === "day" && <SunRays x={L.sun.x} y={L.sun.y} />}
              <Glow x={L.sun.x} y={L.sun.y} size={L.mood === "day" ? 26 : 22} color={L.mood === "day" ? "rgba(255,244,200,0.75)" : "rgba(255,200,120,0.7)"} dur={6} />

              {/* sky: small clouds sailing across the upper band */}
              {sky[0] && <Sail s={sky[0]} top={2} width={22} dur={95} delay={10} opacity={0.95} />}
              {sky[1] && <Sail s={sky[1]} top={7} width={15} dur={120} delay={70} opacity={0.85} />}
              {sky[0] && <Sail s={sky[0]} top={11} width={12} dur={140} delay={115} opacity={0.6} flip />}
              {/* mid: open sky on the right */}
              {mid[0] && <Drift s={mid[0]} x={66} y={22} width={30} dur={34} opacity={0.9} />}

              <Birds mood={L.mood} />
              <Glow x={L.laptop.x} y={L.laptop.y} size={7} color="rgba(190,220,255,0.75)" dur={3.2} />
              <Steam x={L.mug.x} y={L.mug.y} />
              <Motes mood={L.mood} />

              {/* sea: big clouds rolling across the bottom, in front of the island */}
              <motion.div className="absolute inset-0" style={{ y: seaY }}>
                {sea.map((s, i) => (
                  <Sail key={i} s={s} top={[66, 73, 81, 69][i % 4]} width={[62, 74, 86, 54][i % 4]} dur={[85, 110, 140, 95][i % 4]} delay={[0, 40, 90, 60][i % 4]} opacity={[0.92, 0.95, 1, 0.85][i % 4]} filter={L.seaFilter} flip={i % 2 === 1} />
                ))}
              </motion.div>
            </div>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
```

### `components/ui/hero-scene.tsx`

```tsx
import { motion, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { PixelGlasses, GradCap, POTATO_COLORS, PhotoBody, useMascotImage } from "../brand/potato-mascot";

/**
 * "Study island" — original, code-drawn, layered hero background.
 * 5 parallax layers (sky · far clouds · mid clouds · island · near clouds) react to scroll and pointer.
 * Details that move: drifting volumetric clouds, light rays, twinkling stars, a shooting star, birds,
 * a waterfall, fireflies, the laptop glow, steam from a mug, formulas rising from the screen.
 * Pure SVG + CSS/Framer transforms — no images except the optional mascot photo. Reduced motion → still.
 */

const VB = "0 0 1600 900";

type Puff = [number, number, number];
const CLOUD_A: Puff[] = [[0, 0, 70], [80, -30, 90], [180, -10, 80], [260, 20, 60], [120, 30, 70], [-60, 30, 50], [320, 40, 45]];
const CLOUD_B: Puff[] = [[0, 0, 55], [70, -35, 75], [150, -15, 65], [210, 15, 50], [90, 25, 60], [-45, 20, 40]];
const CLOUD_C: Puff[] = [[0, 0, 40], [55, -25, 58], [120, -5, 50], [175, 18, 38], [70, 22, 44]];

/** Volumetric cloud: a dark base + each puff lit by a radial gradient (light from the low sun on the right). */
function Cloud({ puffs, x, y, s = 1, lit = "ea-cloud-lit", base = "var(--cl-base)", opacity = 1 }: { puffs: Puff[]; x: number; y: number; s?: number; lit?: string; base?: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      {puffs.map(([cx, cy, r], i) => <circle key={`b${i}`} cx={cx - r * 0.06} cy={cy + r * 0.14} r={r} style={{ fill: base }} opacity={0.75} />)}
      {puffs.map(([cx, cy, r], i) => <circle key={`f${i}`} cx={cx} cy={cy} r={r * 0.96} fill={`url(#${lit})`} />)}
    </g>
  );
}

function Layer({ children, x, y, className = "", style }: { children: ReactNode; x: MotionValue<number>; y: MotionValue<number>; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.svg viewBox={VB} preserveAspectRatio="xMidYMid slice" className={`absolute inset-[-4%] h-[108%] w-[108%] ${className}`} style={{ x, y, ...style }} aria-hidden>
      {children}
    </motion.svg>
  );
}

function Grass({ x, y, h = 18, c = "#2F4A1E" }: { x: number; y: number; h?: number; c?: string }) {
  return <path d={`M${x - 10},${y} Q${x - 8},${y - h * 0.7} ${x - 4},${y - h} Q${x - 2},${y - h * 0.4} ${x},${y - h * 1.1} Q${x + 3},${y - h * 0.5} ${x + 6},${y - h * 0.9} Q${x + 8},${y - h * 0.3} ${x + 11},${y} Z`} fill={c} />;
}

function Flower({ x, y, c }: { x: number; y: number; c: string }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y - 12} stroke="#3E5A22" strokeWidth={1.5} />
      <circle cx={x} cy={y - 13} r={3} fill={c} />
    </g>
  );
}

function Student() {
  const photo = useMascotImage();
  return (
    <g>
      <ellipse cx={10} cy={58} rx={95} ry={13} fill="#1E2A12" opacity={0.45} />
      <ellipse cx={70} cy={50} rx={90} ry={26} fill="url(#ea-screen-spill)" className="ea-glow" />
      {/* books */}
      <g transform="translate(-118 30)">
        <rect x={0} y={14} width={46} height={10} rx={2} fill="#2D5B8A" />
        <rect x={4} y={5} width={40} height={9} rx={2} fill="#B8473A" />
        <rect x={-2} y={-4} width={44} height={9} rx={2} fill="#E3B04B" />
        <rect x={2} y={-2} width={36} height={2} fill="#F3EAD8" opacity={0.6} />
      </g>
      {/* mug + steam */}
      <g transform="translate(140 34)">
        <rect x={0} y={0} width={18} height={20} rx={3} fill="#F3EAD8" />
        <path d="M18,5 q8,0 8,6 q0,6 -8,6" fill="none" stroke="#F3EAD8" strokeWidth={3} />
        <path className="ea-steam" d="M6,-4 q-5,-8 0,-14 q5,-6 0,-14" stroke="#FFF6E0" strokeWidth={2} fill="none" opacity={0.6} strokeLinecap="round" />
        <path className="ea-steam ea-steam-2" d="M12,-4 q5,-8 0,-14 q-5,-6 0,-14" stroke="#FFF6E0" strokeWidth={2} fill="none" opacity={0.5} strokeLinecap="round" />
      </g>
      <path d="M-34,48 Q-6,64 26,50" stroke="#3B2614" strokeWidth={9} fill="none" strokeLinecap="round" />
      <path d="M-26,54 Q6,40 34,54" stroke="#2E1D10" strokeWidth={9} fill="none" strokeLinecap="round" />
      <g transform="translate(-100 -128)">
        {photo ? (
          <PhotoBody src={photo} />
        ) : (
          <>
            <path d="M38,122 C34,90 60,72 100,71 C144,70 170,88 167,120 C165,152 140,173 101,173 C61,173 41,153 38,122 Z" fill={POTATO_COLORS.skin} />
            <path d="M44,140 C60,166 92,174 120,170 C146,166 162,148 166,126 C160,150 138,165 104,166 C74,167 54,158 44,140 Z" fill={POTATO_COLORS.shade} />
            <GradCap />
            <PixelGlasses />
          </>
        )}
        {/* cool screen light on the right side of the body */}
        <path d="M158,104 C168,118 168,138 160,152 C163,134 161,118 152,106 Z" fill="#CFE3FF" opacity={0.55} className="ea-glow" />
        {/* typing arm */}
        <path d="M166,124 C180,132 186,144 190,150" stroke="#3B2614" strokeWidth={5} fill="none" strokeLinecap="round">
          <animateTransform attributeName="transform" type="rotate" values="0 166 124; 6 166 124; 0 166 124; 4 166 124; 0 166 124" dur="0.9s" repeatCount="indefinite" />
        </path>
      </g>
      {/* laptop */}
      <g transform="translate(86 30)">
        <polygon points="-18,22 40,22 52,30 -6,30" fill="#2A2F3A" />
        <polygon points="-18,22 40,22 30,-24 -28,-24" fill="#3A4150" />
        <polygon points="-15,19 37,19 28,-20 -24,-20" fill="url(#ea-screen)" className="ea-screen" />
        <g opacity={0.55}>
          <rect x={-18} y={-14} width={30} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
          <rect x={-18} y={-8} width={22} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
          <rect x={-18} y={-2} width={26} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
        </g>
      </g>
      {/* formulas & points rising from the screen */}
      <g fontFamily="Inter Variable, Inter, system-ui, sans-serif" fontWeight={700} fill="#F3EAD8">
        {["+1.5", "x²", "H₂O", "✓", "ΔG", "+1.5"].map((t, i) => (
          <text key={i} x={70 + (i % 3) * 18} y={-20} fontSize={i % 2 ? 15 : 18} className="ea-rise" style={{ animationDelay: `${i * 1.15}s` }}>
            {t}
          </text>
        ))}
      </g>
    </g>
  );
}

export function HeroScene({ className = "" }: { className?: string }) {
  // pointer parallax
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 50, damping: 18 });
  const sy = useSpring(py, { stiffness: 50, damping: 18 });
  useEffect(() => {
    const on = (e: PointerEvent) => { px.set(e.clientX / window.innerWidth - 0.5); py.set(e.clientY / window.innerHeight - 0.5); };
    window.addEventListener("pointermove", on, { passive: true });
    return () => window.removeEventListener("pointermove", on);
  }, [px, py]);
  // scroll parallax
  const { scrollY } = useScroll();
  const depth = (k: number, m: number) => ({
    x: useTransform(sx, (v) => v * m),
    y: useTransform([scrollY, sy] as MotionValue<number>[], ([s, p]: number[]) => s * k + p * m * 0.6),
  });
  const sky = depth(0.55, 6);
  const far = depth(0.45, 14);
  const mid = depth(0.32, 24);
  const isl = depth(0.2, 36);
  const near = depth(0.04, 70);

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <style>{`
        .ea-drift-a{animation:ea-drift 70s ease-in-out infinite alternate}
        .ea-drift-b{animation:ea-drift 50s ease-in-out infinite alternate-reverse}
        .ea-drift-c{animation:ea-drift-far 34s ease-in-out infinite alternate}
        .ea-float{animation:ea-float 9s ease-in-out infinite}
        .ea-birds{animation:ea-birds 42s linear infinite}
        .ea-screen{animation:ea-flicker 4.5s ease-in-out infinite}
        .ea-glow{animation:ea-glow 4.5s ease-in-out infinite}
        .ea-wing{animation:ea-wing .8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}
        .ea-ray{animation:ea-ray 7s ease-in-out infinite}
        .ea-twinkle{animation:ea-twinkle 3s ease-in-out infinite}
        .ea-fly{animation:ea-fly 6s ease-in-out infinite;transform-box:fill-box}
        .ea-water{stroke-dasharray:40 6;animation:ea-water .8s linear infinite}
        .ea-mist{animation:ea-mist 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center}
        .ea-steam{animation:ea-steam 2.8s ease-in-out infinite;transform-box:fill-box}
        .ea-steam-2{animation-delay:1.4s}
        .ea-rise{opacity:0;animation:ea-rise 6.9s ease-out infinite;transform-box:fill-box}
        .ea-shoot{animation:ea-shoot 11s ease-in infinite}
        @keyframes ea-drift{from{transform:translateX(-50px)}to{transform:translateX(70px)}}
        @keyframes ea-drift-far{from{transform:translateX(-130px)}to{transform:translateX(130px)}}
        @keyframes ea-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
        @keyframes ea-birds{from{transform:translateX(-300px)}to{transform:translateX(1900px)}}
        @keyframes ea-flicker{0%,100%{opacity:1}45%{opacity:.82}55%{opacity:.95}}
        @keyframes ea-glow{0%,100%{opacity:1}50%{opacity:.7}}
        @keyframes ea-wing{from{transform:scaleY(1)}to{transform:scaleY(.3)}}
        @keyframes ea-ray{0%,100%{opacity:.4}50%{opacity:1}}
        @keyframes ea-twinkle{0%,100%{opacity:.15}50%{opacity:.9}}
        @keyframes ea-fly{0%,100%{transform:translate(0,0);opacity:.2}25%{opacity:1}50%{transform:translate(14px,-18px);opacity:.5}75%{transform:translate(-8px,-6px);opacity:1}}
        @keyframes ea-water{to{stroke-dashoffset:-46}}
        @keyframes ea-mist{0%{transform:scale(.4);opacity:.7}100%{transform:scale(1.6);opacity:0}}
        @keyframes ea-steam{0%{transform:translateY(4px);opacity:0}30%{opacity:.7}100%{transform:translateY(-14px);opacity:0}}
        @keyframes ea-rise{0%{transform:translateY(0) scale(.7);opacity:0}12%{opacity:1}70%{opacity:.9}100%{transform:translateY(-120px) scale(1.05);opacity:0}}
        @keyframes ea-shoot{0%,86%{transform:translate(0,0);opacity:0}87%{opacity:1}95%{transform:translate(-420px,180px);opacity:0}100%{opacity:0}}
        @media (prefers-reduced-motion: reduce){[class*="ea-"]{animation:none!important}.ea-rise{opacity:0}}
      `}</style>

      {/* 0 · sky */}
      <Layer x={sky.x} y={sky.y}>
        <defs>
          <linearGradient id="ea-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--sky-0)" }} />
            <stop offset="0.35" style={{ stopColor: "var(--sky-1)" }} />
            <stop offset="0.62" style={{ stopColor: "var(--sky-2)" }} />
            <stop offset="0.85" style={{ stopColor: "var(--sky-3)" }} />
            <stop offset="1" style={{ stopColor: "var(--sky-4)" }} />
          </linearGradient>
          <radialGradient id="ea-sun" cx="0.8" cy="0.7" r="0.6">
            <stop offset="0" style={{ stopColor: "var(--sun-0)" }} stopOpacity="0.95" />
            <stop offset="0.25" style={{ stopColor: "var(--sun-1)" }} stopOpacity="0.45" />
            <stop offset="1" style={{ stopColor: "var(--sun-1)" }} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ea-cloud-lit" cx="0.62" cy="0.7" r="0.9">
            <stop offset="0" style={{ stopColor: "var(--cl-0)" }} />
            <stop offset="0.55" style={{ stopColor: "var(--cl-1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cl-2)" }} />
          </radialGradient>
          <radialGradient id="ea-cloud-far" cx="0.65" cy="0.75" r="0.95">
            <stop offset="0" style={{ stopColor: "var(--clf-0)" }} />
            <stop offset="0.55" style={{ stopColor: "var(--clf-1)" }} />
            <stop offset="1" style={{ stopColor: "var(--clf-2)" }} />
          </radialGradient>
          <radialGradient id="ea-cloud-near" cx="0.6" cy="0.6" r="0.95">
            <stop offset="0" style={{ stopColor: "var(--cln-0)" }} />
            <stop offset="0.55" style={{ stopColor: "var(--cln-1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cln-2)" }} />
          </radialGradient>
          <linearGradient id="ea-grass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8BA34B" />
            <stop offset="1" stopColor="#3F5626" />
          </linearGradient>
          <linearGradient id="ea-rock" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6A4F3A" />
            <stop offset="0.45" stopColor="#36281E" />
            <stop offset="1" stopColor="#120D0A" />
          </linearGradient>
          <linearGradient id="ea-rock-rim" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#F2A45E" stopOpacity="0.55" />
            <stop offset="0.4" stopColor="#F2A45E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ea-dirt" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8C5E3C" />
            <stop offset="1" stopColor="#D09A64" />
          </linearGradient>
          <linearGradient id="ea-screen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F4FAFF" />
            <stop offset="1" stopColor="#9CC2FF" />
          </linearGradient>
          <radialGradient id="ea-screen-spill">
            <stop offset="0" stopColor="#BFD8FF" stopOpacity="0.5" />
            <stop offset="1" stopColor="#BFD8FF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ea-firefly">
            <stop offset="0" stopColor="#FFF2B8" />
            <stop offset="0.3" stopColor="#FFD873" stopOpacity="0.8" />
            <stop offset="1" stopColor="#FFD873" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ea-shoot" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFF6E0" stopOpacity="0" />
            <stop offset="1" stopColor="#FFF6E0" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#ea-sky)" />
        <g style={{ opacity: "var(--star-op)" }}>
        {Array.from({ length: 40 }, (_, i) => {
          const x = (i * 397) % 1600, y = (i * 131) % 330;
          return <circle key={i} cx={x} cy={y} r={i % 5 === 0 ? 1.8 : 1} fill="#FFF6E0" className="ea-twinkle" style={{ animationDelay: `${(i % 7) * 0.45}s` }} />;
        })}
        <g className="ea-shoot"><line x1={1350} y1={60} x2={1430} y2={26} stroke="url(#ea-shoot)" strokeWidth={2} strokeLinecap="round" /></g>
        </g>
        <rect width="1600" height="900" fill="url(#ea-sun)" />
        <circle cx={1290} cy={640} r={46} style={{ fill: "var(--sun-0)" }} opacity={0.9} />
        {[[-8, 0.07], [-19, 0.05], [-31, 0.06], [-44, 0.04], [-58, 0.035]].map(([deg, o], i) => (
          <g key={i} opacity={o} transform={`rotate(${deg} 1290 640)`}><g style={{ opacity: "var(--ray-op)" }}>
            <polygon points="1290,640 -200,600 -200,660" fill="#FFF1D6" className="ea-ray" style={{ animationDelay: `${i * 1.3}s` }} />
          </g></g>
        ))}
      </Layer>

      {/* 1 · far clouds (soft) */}
      <Layer x={far.x} y={far.y} style={{ filter: "blur(3.5px)" }}>
        <g className="ea-drift-a">
          <Cloud puffs={CLOUD_A} x={1060} y={330} s={1.6} lit="ea-cloud-far" base="var(--clf-base)" opacity={0.95} />
          <Cloud puffs={CLOUD_B} x={1360} y={200} s={1.4} lit="ea-cloud-far" base="var(--clf-base)" opacity={0.85} />
          <Cloud puffs={CLOUD_B} x={-80} y={250} s={1.5} lit="ea-cloud-far" base="var(--clf-base)" opacity={0.75} />
          <Cloud puffs={CLOUD_C} x={480} y={210} s={1.2} lit="ea-cloud-far" base="var(--clf-base)" opacity={0.55} />
        </g>
        <g className="ea-birds" opacity={0.75}>
          {[[0, 250, 1], [40, 236, 0.8], [72, 262, 0.7], [110, 244, 0.6]].map(([x, y, s], i) => (
            <path key={i} className="ea-wing" style={{ animationDelay: `${i * 0.15}s`, stroke: "var(--bird)" }} d={`M${x - 10 * s},${y} Q${x - 4 * s},${y - 6 * s} ${x},${y} Q${x + 4 * s},${y - 6 * s} ${x + 10 * s},${y}`} strokeWidth={2} fill="none" />
          ))}
        </g>
      </Layer>

      {/* 2 · mid clouds (behind the island) */}
      <Layer x={mid.x} y={mid.y} style={{ filter: "blur(1.4px)" }}>
        <g className="ea-drift-b">
          <Cloud puffs={CLOUD_A} x={40} y={560} s={1.3} base="var(--cl-base)" />
          <Cloud puffs={CLOUD_C} x={1250} y={520} s={1.6} base="var(--cl-base)" />
          <Cloud puffs={CLOUD_B} x={760} y={720} s={1.5} base="var(--cl-base)" opacity={0.95} />
        </g>
      </Layer>

      {/* 3 · the island */}
      <Layer x={isl.x} y={isl.y}>
        <g className="ea-float">
          <g transform="translate(860 560)">
            {/* hanging roots */}
            <g stroke="#2A1D14" strokeWidth={2.2} fill="none" strokeLinecap="round" opacity={0.85}>
              <path d="M-200,220 q-10,40 6,70 q10,22 -4,46" />
              <path d="M-90,300 q8,36 -6,64" />
              <path d="M150,260 q-12,30 4,58 q8,18 -2,40" />
              <path d="M40,380 q10,30 -4,56" />
            </g>
            {/* rock body + sunset rim */}
            <path d="M-430,0 C-380,90 -300,150 -210,210 C-150,300 -60,360 10,430 C80,350 170,300 230,220 C320,150 390,80 440,0 Z" fill="url(#ea-rock)" />
            <path d="M-430,0 C-380,90 -300,150 -210,210 C-150,300 -60,360 10,430 C80,350 170,300 230,220 C320,150 390,80 440,0 Z" fill="url(#ea-rock-rim)" />
            <path d="M-300,40 L-240,140 L-200,60 Z M120,60 L170,190 L230,70 Z M-60,80 L-10,260 L40,90 Z" fill="#1E1611" opacity={0.6} />
            {/* waterfall off the right edge */}
            <path d="M376,18 C392,70 388,190 398,330" stroke="#CFE6FF" strokeWidth={12} fill="none" opacity={0.55} strokeLinecap="round" className="ea-water" />
            <path d="M372,18 C386,70 382,190 392,330" stroke="#FFFFFF" strokeWidth={3} fill="none" opacity={0.7} strokeLinecap="round" className="ea-water" style={{ animationDuration: ".6s" }} />
            {[0, 0.8, 1.6].map((d, i) => <circle key={i} cx={398} cy={334} r={18} fill="#FFFFFF" opacity={0.5} className="ea-mist" style={{ animationDelay: `${d}s` }} />)}
            {/* top surface */}
            <path d="M-440,0 C-430,-70 -300,-120 -120,-130 C60,-140 300,-120 420,-60 C450,-40 450,-10 440,0 C300,30 -300,30 -440,0 Z" fill="url(#ea-grass)" />
            <path d="M-380,-40 C-260,-110 120,-140 380,-70 C200,-110 -160,-100 -380,-40 Z" fill="#C9D47A" opacity={0.3} />
            <path d="M-260,-40 C-150,-100 40,-110 200,-60 C260,-40 300,-10 330,10 C220,0 120,-30 0,-40 C-120,-50 -200,-30 -260,-40 Z" fill="url(#ea-dirt)" opacity={0.85} />
            <path d="M-440,0 C-300,30 300,30 440,0 C430,14 400,22 380,26 C200,44 -200,44 -400,24 C-420,18 -436,10 -440,0 Z" fill="#4E3A2A" />
            {/* stream feeding the waterfall */}
            <path d="M240,-74 C296,-56 344,-24 376,14" stroke="#7FAFD9" strokeWidth={14} fill="none" strokeLinecap="round" opacity={0.7} />
            <path d="M246,-74 C300,-58 344,-26 374,10" stroke="#D9ECFF" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.8} className="ea-water" />
            {/* back rock + bushes + a little tree */}
            <path d="M20,-140 C40,-200 110,-215 150,-180 C190,-150 200,-120 190,-110 L20,-110 Z" fill="#7E7466" />
            <path d="M40,-150 C60,-190 110,-200 140,-176 C110,-180 70,-170 40,-150 Z" fill="#B3A58E" />
            <circle cx={60} cy={-196} r={26} fill="#4F6A2E" />
            <circle cx={88} cy={-206} r={22} fill="#5E7B36" />
            <g transform="translate(300 -110)">
              <rect x={-4} y={-50} width={8} height={56} fill="#3A2A1C" />
              <circle cx={0} cy={-70} r={34} fill="#4F6A2E" />
              <circle cx={-20} cy={-56} r={22} fill="#5E7B36" />
              <circle cx={18} cy={-84} r={20} fill="#6B8A3C" />
            </g>
            {/* hut with a warm window */}
            <g transform="translate(-300 -70)">
              <polygon points="-60,0 0,-80 60,0" fill="#2C2018" />
              <polygon points="-48,0 0,-62 48,0" fill="#5B4130" />
              <rect x={-12} y={-30} width={24} height={30} fill="#1C140F" />
              <rect x={-9} y={-52} width={18} height={12} fill="#FFC86E" className="ea-glow" />
              <line x1={-60} y1={0} x2={60} y2={0} stroke="#2C2018" strokeWidth={6} />
            </g>
            {/* poles & wires */}
            <g stroke="#3A2A1C" strokeLinecap="round">
              <line x1={-150} y1={-110} x2={-160} y2={-330} strokeWidth={7} />
              <line x1={-185} y1={-300} x2={-130} y2={-305} strokeWidth={4} />
              <line x1={-420} y1={-40} x2={-430} y2={-250} strokeWidth={6} />
              <line x1={-450} y1={-225} x2={-405} y2={-228} strokeWidth={4} />
            </g>
            <g stroke="#1E1612" strokeWidth={1.4} fill="none" opacity={0.8}>
              <path d="M-182,-300 Q-300,-250 -448,-224" />
              <path d="M-134,-304 Q-280,-240 -410,-227" />
              <path d="M-448,-224 Q-700,-200 -900,-260" />
              <path d="M-410,-227 Q-680,-190 -900,-230" />
            </g>
            {[[-400, -10], [-350, -50], [-210, -100], [-60, -120], [240, -100], [330, -60], [400, -20], [150, -20], [-120, 10]].map(([x, y], i) => (
              <Grass key={i} x={x} y={y} h={14 + (i % 3) * 6} c={i % 2 ? "#3E5A22" : "#56742C"} />
            ))}
            {[[-380, -20, "#F3EAD8"], [-330, -60, "#E3B04B"], [-180, -96, "#F3EAD8"], [200, -90, "#E58E73"], [360, -40, "#E3B04B"], [-60, 0, "#E58E73"]].map(([x, y, c], i) => (
              <Flower key={i} x={x as number} y={y as number} c={c as string} />
            ))}
            <g transform="translate(40 -62)">
              <Student />
            </g>
            {/* fireflies */}
            <g style={{ opacity: "var(--ff-op)" }}>
            {Array.from({ length: 16 }, (_, i) => {
              const x = -380 + ((i * 53) % 760), y = -40 - ((i * 37) % 160);
              return <circle key={i} cx={x} cy={y} r={6} fill="url(#ea-firefly)" className="ea-fly" style={{ animationDelay: `${(i % 8) * 0.7}s`, animationDuration: `${5 + (i % 4)}s` }} />;
            })}
            </g>
          </g>
        </g>
      </Layer>

      {/* 4 · near clouds (in front) */}
      <Layer x={near.x} y={near.y} style={{ filter: "blur(2px)" }}>
        <g className="ea-drift-c">
          <Cloud puffs={CLOUD_A} x={-140} y={850} s={1.9} lit="ea-cloud-near" base="var(--cln-base)" />
          <Cloud puffs={CLOUD_B} x={520} y={930} s={2.1} lit="ea-cloud-near" base="var(--cln-base)" />
          <Cloud puffs={CLOUD_A} x={1080} y={840} s={2.0} lit="ea-cloud-near" base="var(--cln-base)" />
        </g>
      </Layer>
    </div>
  );
}
```

### `components/ui/hero-background.tsx`

```tsx
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Self-hosted animated background for the hero (replaces the remote video of the original Prisma hero).
 * Canvas 2D, ~0 KB of assets: drifting IMAT "exam paper" glyphs — answer bubbles, formulas, pixel bits.
 * Pauses when off-screen or the tab is hidden; renders one still frame for prefers-reduced-motion.
 */

const FORMULAS = [
  "f(x) = x² + 5x", "2H₂ + O₂ → 2H₂O", "ΔG = ΔH − TΔS", "v = λf", "pH = −log[H⁺]", "F = ma",
  "∫ f(x) dx", "sin²θ + cos²θ = 1", "C₆H₁₂O₆", "E = mc²", "PV = nRT", "a² + b² = c²",
  "+1.5", "−0.4", "60 Q · 100 min", "DNA → RNA → protein", "log₂ 8 = 3", "n = m / M",
];
const LETTERS = ["A", "B", "C", "D", "E"];

type Kind = "formula" | "bubble" | "pixel";
interface Item { kind: Kind; x: number; y: number; z: number; speed: number; text: string; filled: boolean; rot: number; vr: number }

export function HeroBackground({ videoSrc, poster, className = "" }: { videoSrc?: string; poster?: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    if (videoSrc) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let w = 0, h = 0, dpr = 1, raf = 0, running = true, visible = true;
    let mx = 0, my = 0, tmx = 0, tmy = 0;
    let items: Item[] = [];

    const make = (randomY: boolean): Item => {
      const r = Math.random();
      const kind: Kind = r < 0.42 ? "formula" : r < 0.8 ? "bubble" : "pixel";
      const z = 0.35 + Math.random() * 0.9; // depth: bigger + faster + brighter when near
      return {
        kind, z,
        x: Math.random() * w,
        y: randomY ? Math.random() * h : h + 60,
        speed: (8 + Math.random() * 14) * z,
        text: kind === "formula" ? FORMULAS[(Math.random() * FORMULAS.length) | 0] : LETTERS[(Math.random() * 5) | 0],
        filled: Math.random() < 0.18,
        rot: (Math.random() - 0.5) * 0.3,
        vr: (Math.random() - 0.5) * 0.02,
      };
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, Math.max(28, (w * h) / 22000)));
      items = Array.from({ length: count }, () => make(true)).sort((a, b) => a.z - b.z);
    };

    const draw = (dt: number) => {
      // base
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#0A2A20");
      g.addColorStop(1, "#05140F");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // warm "desk lamp" glow following the pointer a little
      mx += (tmx - mx) * 0.04; my += (tmy - my) * 0.04;
      const lx = w * 0.72 + mx * 40, ly = h * 0.28 + my * 30;
      const rg = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * 0.6);
      rg.addColorStop(0, "rgba(216,161,95,0.20)");
      rg.addColorStop(0.45, "rgba(14,124,90,0.10)");
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      // faint answer-sheet grid
      ctx.strokeStyle = "rgba(243,234,216,0.035)";
      ctx.lineWidth = 1;
      const step = 56;
      const off = (performance.now() / 120) % step;
      ctx.beginPath();
      for (let y = -off; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();

      for (const it of items) {
        it.y -= it.speed * dt;
        it.rot += it.vr * dt;
        if (it.y < -80) Object.assign(it, make(false));
        const px = it.x + mx * 18 * it.z;
        const py = it.y + my * 12 * it.z;
        const a = 0.06 + 0.22 * (it.z - 0.35);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(it.rot);
        if (it.kind === "formula") {
          ctx.font = `500 ${Math.round(12 + 14 * it.z)}px "Inter Variable", Inter, system-ui, sans-serif`;
          ctx.fillStyle = `rgba(243,234,216,${a})`;
          ctx.fillText(it.text, 0, 0);
        } else if (it.kind === "bubble") {
          const r = 8 + 12 * it.z;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          if (it.filled) {
            ctx.fillStyle = `rgba(216,161,95,${a + 0.12})`;
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(243,234,216,${a})`;
            ctx.lineWidth = 1.2 + it.z;
            ctx.stroke();
            ctx.font = `600 ${Math.round(r)}px "Inter Variable", Inter, system-ui, sans-serif`;
            ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillStyle = `rgba(243,234,216,${a})`;
            ctx.fillText(it.text, 0, 1);
          }
        } else {
          const s = 3 + 4 * it.z;
          ctx.fillStyle = `rgba(127,211,180,${a + 0.05})`;
          ctx.fillRect(-s / 2, -s / 2, s, s);
        }
        ctx.restore();
      }
    };

    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      draw(dt);
      if (running && visible && !reduce) raf = requestAnimationFrame(loop);
    };
    const start = () => { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(loop); };

    resize();
    draw(0);
    if (!reduce) start();

    const ro = new ResizeObserver(() => { resize(); draw(0); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !reduce) start(); });
    io.observe(canvas);
    const onVis = () => { running = !document.hidden; if (running && visible && !reduce) start(); };
    document.addEventListener("visibilitychange", onVis);
    const onMove = (e: PointerEvent) => { tmx = e.clientX / window.innerWidth - 0.5; tmy = e.clientY / window.innerHeight - 0.5; };
    window.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
    };
  }, [reduce, videoSrc]);

  if (videoSrc) {
    return (
      <video
        autoPlay={!reduce}
        loop
        muted
        playsInline
        poster={poster}
        className={`absolute inset-0 h-full w-full object-cover ${className}`}
        src={videoSrc}
      />
    );
  }
  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full ${className}`} />;
}
```

### `components/landing/motion-kit.tsx`

```tsx
import { animate, motion, useInView, useMotionValue, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";

/* Small, reusable motion helpers for the landing page. All respect <MotionConfig reducedMotion="user">. */

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Fade + rise when scrolled into view. */
export function Reveal({ children, delay = 0, y = 28, className = "", as = "div" }: { children: ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "li" | "section" }) {
  const C = motion[as];
  return (
    <C
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-12% 0px" }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </C>
  );
}

/** Heading whose words slide up out of a mask, one after another. */
export function SplitHeading({ text, className = "", accent = [] as string[] }: { text: string; className?: string; accent?: string[] }) {
  const words = text.split(" ");
  return (
    <h2 className={`m-0 ${className}`} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-bottom" style={{ marginRight: "0.25em" }}>
          <motion.span
            className="inline-block"
            style={accent.includes(w) ? { color: "var(--ea-accent-strong)" } : undefined}
            initial={{ y: "105%" }}
            whileInView={{ y: 0 }}
            viewport={{ once: true, margin: "-10% 0px" }}
            transition={{ duration: 0.85, delay: i * 0.06, ease: EASE }}
          >
            {w}
          </motion.span>
        </span>
      ))}
    </h2>
  );
}

/** Number that counts up once it is visible. */
export function CountUp({ to, decimals = 0, prefix = "", suffix = "", duration = 1.6, className = "" }: { to: number; decimals?: number; prefix?: string; suffix?: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration, ease: EASE, onUpdate: setV });
    return () => c.stop();
  }, [inView, to, duration]);
  const sign = to < 0 ? "−" : "";
  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {prefix}{sign}{Math.abs(v).toFixed(decimals)}{suffix}
    </span>
  );
}

/** Button/link that leans toward the pointer. */
export function Magnetic({ children, strength = 0.35, className = "" }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  return (
    <motion.div
      ref={ref}
      className={`inline-block ${className}`}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

/** Card with a soft spotlight that follows the pointer and a gentle 3D tilt. */
export function SpotlightCard({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(50);
  const my = useMotionValue(50);
  const rx = useSpring(useTransform(my, [0, 100], [5, -5]), { stiffness: 160, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 100], [-6, 6]), { stiffness: 160, damping: 20 });
  const bg = useTransform([mx, my] as MotionValue<number>[], ([a, b]: number[]) => `radial-gradient(420px circle at ${a}% ${b}%, color-mix(in srgb, var(--ea-accent) 20%, transparent), transparent 60%)`);
  return (
    <motion.div
      ref={ref}
      className={`relative overflow-hidden rounded-3xl border border-fg/10 bg-surface ${className}`}
      style={{ ...style, rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set(((e.clientX - r.left) / r.width) * 100);
        my.set(((e.clientY - r.top) / r.height) * 100);
      }}
      onPointerLeave={() => { mx.set(50); my.set(50); }}
    >
      <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: bg }} />
      <div className="relative">{children}</div>
    </motion.div>
  );
}

/** Small section label. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-fg/15 px-3 py-1 text-xs font-medium uppercase tracking-[0.14em] text-fg/70">
      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      {children}
    </div>
  );
}
```

### `components/landing/chrome.tsx`

```tsx
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "framer-motion";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { ExamAbadLogo } from "../brand/exam-abad-logo";
import { ThemeToggle } from "../theme/theme";

export interface NavLink { label: string; href: string }

/** Thin progress bar at the very top of the page. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 24, mass: 0.3 });
  return <motion.div aria-hidden className="fixed left-0 right-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-accent via-accent-strong to-accent" style={{ scaleX }} />;
}

/** Compact pill nav that drops in after the hero has scrolled away. */
export function StickyNav({ links, ctaHref = "/register", loginHref = "/login" }: { links: NavLink[]; ctaHref?: string; loginHref?: string }) {
  const { scrollY } = useScroll();
  const [show, setShow] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setShow(v > window.innerHeight * 0.75));
  return (
    <AnimatePresence>
      {show && (
        <motion.nav
          aria-label="Sticky"
          className="fixed left-1/2 top-3 z-50 -translate-x-1/2"
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
        >
          <div className="flex items-center gap-3 rounded-full border border-fg/10 bg-bg/75 py-1.5 pl-4 pr-1.5 shadow-2xl backdrop-blur-xl md:gap-7">
            <ExamAbadLogo />
            <ul className="m-0 hidden list-none gap-6 p-0 lg:flex">
              {links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="whitespace-nowrap text-sm text-fg/70 no-underline transition-colors hover:text-fg">{l.label}</a>
                </li>
              ))}
            </ul>
            <ThemeToggle />
            <a href={loginHref} className="hidden whitespace-nowrap text-sm text-fg/80 no-underline hover:text-fg sm:inline">Log in</a>
            <a href={ctaHref} className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold text-accent-fg no-underline" style={{ background: "var(--ea-gold-grad)" }}>
              Register
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
```

### `components/landing/marquee.tsx`

```tsx
import { motion, useScroll, useTransform, useVelocity, useSpring, useAnimationFrame, useMotionValue } from "framer-motion";
import { useRef } from "react";

const ITEMS = ["Biology", "Chemistry", "Physics", "Mathematics", "Logical reasoning", "Reading skills", "General knowledge", "60 questions", "100 minutes", "+1.5 / −0.4"];

/** Endless ticker whose speed and direction follow your scroll velocity. */
export function Marquee({ items = ITEMS, baseVelocity = -3.2 }: { items?: string[]; baseVelocity?: number }) {
  const x = useMotionValue(0);
  const { scrollY } = useScroll();
  const vel = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 300 });
  const factor = useTransform(vel, [-1500, 0, 1500], [-4, 0, 4], { clamp: false });
  const dir = useRef(1);
  useAnimationFrame((_, delta) => {
    let move = dir.current * baseVelocity * (delta / 1000);
    const f = factor.get();
    if (f < 0) dir.current = -1;
    else if (f > 0) dir.current = 1;
    move += dir.current * move * Math.abs(f);
    let next = x.get() + move;
    if (next < -50) next += 50;
    if (next > 0) next -= 50;
    x.set(next);
  });
  const xPct = useTransform(x, (v) => `${v}%`);
  const row = [...items, ...items];
  return (
    <div className="relative overflow-hidden border-y border-fg/10 bg-bg-2 py-5" aria-label="Exam subjects">
      <motion.div className="flex w-max whitespace-nowrap" style={{ x: xPct }}>
        {[0, 1].map((k) => (
          <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
            {row.map((t, i) => (
              <span key={`${k}-${i}`} className="flex items-center text-2xl font-medium tracking-[-0.03em] text-fg/85 md:text-4xl">
                <span className="px-6 md:px-10">{t}</span>
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="shrink-0">
                  <circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" className="text-accent" strokeWidth="2" />
                  <circle cx="11" cy="11" r="4.5" fill={i % 3 === 0 ? "currentColor" : "none"} className="text-accent" />
                </svg>
              </span>
            ))}
          </div>
        ))}
      </motion.div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-bg-2 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-bg-2 to-transparent" />
    </div>
  );
}
```

### `components/landing/how-it-works.tsx`

```tsx
import { motion, useScroll, useSpring } from "framer-motion";
import { useRef } from "react";
import { UserPlus, CreditCard, Timer, BarChart3 } from "lucide-react";
import { Eyebrow, Reveal, SplitHeading } from "./motion-kit";

const STEPS = [
  { icon: UserPlus, title: "Create your account", text: "Pick a username, choose your target university and a plan. Takes two minutes." },
  { icon: CreditCard, title: "Pay card-to-card", text: "We show the exact amount in Toman at today's EUR rate. Upload your receipt; we confirm it and your account opens." },
  { icon: Timer, title: "Sit a real-format mock", text: "Same sections, timing and scoring as the official IMAT. Your answers save instantly — even if the internet drops." },
  { icon: BarChart3, title: "Get your report card", text: "Score per subject, your rank among all candidates, and a full review with explanations." },
];

export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });

  return (
    <section id="how" className="relative mx-auto max-w-6xl scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <Reveal><Eyebrow>How it works</Eyebrow></Reveal>
      <SplitHeading text="From sign-up to your rank in four steps." accent={["rank"]} className="max-w-3xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />

      <div ref={ref} className="relative mt-16 md:mt-20">
        {/* the line that draws itself as you scroll */}
        <svg className="absolute left-[27px] top-0 h-full w-[2px] md:left-1/2 md:-translate-x-1/2" preserveAspectRatio="none" viewBox="0 0 2 100" aria-hidden>
          <line x1="1" y1="0" x2="1" y2="100" stroke="currentColor" className="text-fg/15" strokeWidth="2" />
          <motion.line x1="1" y1="0" x2="1" y2="100" stroke="currentColor" className="text-accent" strokeWidth="2" style={{ pathLength: progress }} />
        </svg>

        <ol className="m-0 flex list-none flex-col gap-14 p-0 md:gap-20">
          {STEPS.map((s, i) => {
            const right = i % 2 === 1;
            return (
              <li key={s.title} className={`relative grid grid-cols-[56px_1fr] gap-5 md:grid-cols-2 md:gap-16`}>
                <motion.div
                  className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/40 bg-surface md:absolute md:left-1/2 md:-translate-x-1/2"
                  initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                  whileInView={{ scale: 1, opacity: 1, rotate: 0 }}
                  viewport={{ once: true, margin: "-20% 0px" }}
                  transition={{ type: "spring", stiffness: 220, damping: 16 }}
                >
                  <s.icon className="h-6 w-6 text-accent-strong" aria-hidden />
                </motion.div>
                <motion.div
                  className={`md:pt-1 ${right ? "md:col-start-2 md:pl-14" : "md:col-start-1 md:pr-14 md:text-right"}`}
                  initial={{ opacity: 0, x: right ? 40 : -40 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-15% 0px" }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="mb-2 text-sm font-semibold text-accent-strong">Step {i + 1}</div>
                  <h3 className="m-0 text-2xl font-medium tracking-[-0.03em] text-fg md:text-3xl">{s.title}</h3>
                  <p className={`mb-0 mt-3 max-w-md text-base leading-relaxed text-fg/65 ${right ? "" : "md:ml-auto"}`}>{s.text}</p>
                </motion.div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
```

### `components/landing/exam-room-demo.tsx`

```tsx
import { AnimatePresence, motion, useInView } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Check, Flag, Wifi } from "lucide-react";
import { Eyebrow, Reveal, SplitHeading } from "./motion-kit";

const QUESTIONS = [
  { subject: "Chemistry", n: 37, stem: <>In the reaction <b className="font-semibold">2H₂ + O₂ → 2H₂O</b>, how many moles of water form from 3 mol of O₂ (H₂ in excess)?</>, options: ["1.5", "3", "4.5", "6", "9"], answer: 3 },
  { subject: "Biology", n: 12, stem: <>Which organelle produces most of a eukaryotic cell's ATP?</>, options: ["Ribosome", "Golgi apparatus", "Mitochondrion", "Lysosome", "Nucleus"], answer: 2 },
  { subject: "Mathematics", n: 52, stem: <>If <i>f</i>(<i>x</i>) = <i>x</i>² + 5<i>x</i>, what is <i>f</i>(−2)?</>, options: ["−14", "−6", "6", "14", "−2"], answer: 1 },
];
const LABELS = ["A", "B", "C", "D", "E"];

type Save = "idle" | "saving" | "saved";

/** A looping, self-playing mock of the exam room: cursor picks an answer, it saves, the navigator fills. */
export function ExamRoomDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-20% 0px" });
  const [q, setQ] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [save, setSave] = useState<Save>("idle");
  const [done, setDone] = useState<number[]>([3, 4, 5, 8, 9, 11, 14, 15, 16, 20, 21]);
  const [secs, setSecs] = useState(98 * 60 + 12);

  // timer ticks only while visible
  useEffect(() => {
    if (!inView) return;
    const t = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 100 * 60)), 1000);
    return () => clearInterval(t);
  }, [inView]);

  // scripted loop
  useEffect(() => {
    if (!inView) return;
    const item = QUESTIONS[q];
    const ts: number[] = [];
    setCursor(null); setPicked(null); setSave("idle");
    ts.push(window.setTimeout(() => setCursor(item.answer), 900));
    ts.push(window.setTimeout(() => { setPicked(item.answer); setSave("saving"); }, 1900));
    ts.push(window.setTimeout(() => { setSave("saved"); setDone((d) => (d.includes(item.n - 1) ? d : [...d, item.n - 1])); }, 2600));
    ts.push(window.setTimeout(() => setQ((v) => (v + 1) % QUESTIONS.length), 4600));
    return () => ts.forEach(clearTimeout);
  }, [q, inView]);

  const item = QUESTIONS[q];
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  const time = `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

  return (
    <section id="exam-room" className="relative scroll-mt-24 overflow-hidden px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[0.85fr_1.15fr]">
        <div>
          <Reveal><Eyebrow>The exam room</Eyebrow></Reveal>
          <SplitHeading text="Feels like the real thing. Saves like a vault." accent={["vault."]} className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />
          <Reveal delay={0.15}>
            <ul className="mb-0 mt-8 flex list-none flex-col gap-4 p-0 text-fg/70">
              {[
                "Every answer is saved on the server the moment you click.",
                "Lost connection? Keep going — answers sync when you're back.",
                "Server-synced timer: everyone gets exactly the same time.",
                "Formulas, chemistry and images render cleanly, left to right.",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok/15"><Check className="h-3 w-3 text-ok" /></span>
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>

        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: 60, rotateX: 18 }}
          whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
          viewport={{ once: true, margin: "-10% 0px" }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformPerspective: 1200 }}
          className="relative"
          aria-label="Animated preview of the exam room"
          role="img"
        >
          <div aria-hidden className="absolute -inset-8 rounded-[3rem] bg-accent/10 blur-3xl" />
          <div aria-hidden className="relative overflow-hidden rounded-3xl border border-fg/10 bg-[#F7F3EA] text-[#14201B] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]">
            {/* top bar */}
            <div className="flex items-center justify-between border-b border-black/5 bg-white px-5 py-3">
              <div className="text-sm font-semibold">IMAT Mock · <span className="text-[#0E7C5A]">{item.subject}</span></div>
              <div className="flex items-center gap-2">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={save}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${save === "saved" ? "bg-[#0E7C5A]/10 text-[#0E7C5A]" : "bg-black/5 text-black/60"}`}
                  >
                    {save === "saving" ? <><motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }} className="inline-block h-3 w-3 rounded-full border-2 border-black/20 border-t-black/60" />Saving…</> : save === "saved" ? <><Check className="h-3 w-3" />Saved</> : <><Wifi className="h-3 w-3" />Online</>}
                  </motion.span>
                </AnimatePresence>
                <span className={`rounded-full px-3 py-1 font-mono text-sm font-semibold ${secs < 600 ? "bg-red-100 text-red-700" : "bg-[#14201B] text-white"}`}>{time}</span>
              </div>
            </div>

            <div className="grid gap-5 p-5 md:grid-cols-[1fr_190px]">
              {/* question */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-black/45">
                  <span>Question {item.n} of 60</span>
                  <span className="inline-flex items-center gap-1"><Flag className="h-3 w-3" /> Flag</span>
                </div>
                <AnimatePresence mode="wait">
                  <motion.div key={q} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                    <p className="m-0 text-[15px] leading-relaxed md:text-base">{item.stem}</p>
                    <div className="relative mt-4 flex flex-col gap-2">
                      {item.options.map((o, i) => (
                        <motion.div
                          key={o}
                          animate={picked === i ? { scale: [1, 0.97, 1] } : { scale: 1 }}
                          transition={{ duration: 0.3 }}
                          className={`relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-sm transition-colors ${picked === i ? "border-[#0E7C5A] bg-[#0E7C5A]/8" : "border-black/10 bg-white"}`}
                        >
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${picked === i ? "border-[#0E7C5A] bg-[#0E7C5A] text-white" : "border-black/20"}`}>{LABELS[i]}</span>
                          {o}
                          {picked === i && (
                            <motion.span className="absolute left-6 top-1/2 h-10 w-10 -translate-y-1/2 rounded-full bg-[#0E7C5A]/25" initial={{ scale: 0, opacity: 1 }} animate={{ scale: 6, opacity: 0 }} transition={{ duration: 0.7 }} />
                          )}
                        </motion.div>
                      ))}
                      {/* fake cursor */}
                      <motion.svg
                        width="22" height="22" viewBox="0 0 24 24" className="absolute z-10 drop-shadow"
                        initial={false}
                        animate={cursor === null ? { left: "88%", top: "110%", opacity: 0 } : { left: "62%", top: `${(cursor + 0.5) * 20}%`, opacity: 1, scale: picked === cursor ? [1, 0.8, 1] : 1 }}
                        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <path d="M3 2l7 19 2.5-7.5L20 11z" fill="#14201B" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
                      </motion.svg>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* navigator */}
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-black/45">Navigator</div>
                <div className="grid grid-cols-6 gap-1.5">
                  {Array.from({ length: 60 }, (_, i) => {
                    const answered = done.includes(i);
                    const current = i === item.n - 1;
                    const flagged = i === 6 || i === 27;
                    return (
                      <motion.div
                        key={i}
                        layout
                        animate={answered && current ? { scale: [1, 1.25, 1] } : {}}
                        className={`flex aspect-square items-center justify-center rounded-md text-[9px] font-semibold ${current ? "ring-2 ring-[#0E7C5A]" : ""} ${answered ? "bg-[#14201B] text-white" : flagged ? "bg-accent text-black" : "bg-black/5 text-black/40"}`}
                      >
                        {i + 1}
                      </motion.div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-black/50">
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-[#14201B]" />Answered</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-accent" />Flagged</span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
```

### `components/landing/format-and-features.tsx`

```tsx
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Smartphone, ShieldCheck, Globe2, Clock, ListChecks, Sigma } from "lucide-react";
import { CountUp, Eyebrow, Reveal, SplitHeading, SpotlightCard } from "./motion-kit";

/* ---------------- The IMAT format, in numbers ---------------- */
const PARTS = [
  { name: "Reading & GK", n: 4, c: "var(--ea-fg)" },
  { name: "Logic", n: 5, c: "var(--ea-chart-3)" },
  { name: "Biology", n: 23, c: "var(--ea-ok)" },
  { name: "Chemistry", n: 15, c: "var(--ea-accent)" },
  { name: "Math & Physics", n: 13, c: "var(--ea-bad)" },
];

export function FormatStats() {
  const stats = [
    { v: 60, label: "questions" },
    { v: 100, label: "minutes" },
    { v: 1.5, d: 1, p: "+", label: "per correct answer" },
    { v: -0.4, d: 1, label: "per wrong answer" },
  ];
  return (
    <section className="relative px-5 py-24 md:px-10" aria-labelledby="format-h">
      <div className="mx-auto max-w-6xl">
        <Reveal><Eyebrow>The official format</Eyebrow></Reveal>
        <h2 id="format-h" className="sr-only">The IMAT format</h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.08}>
              <div className="text-6xl font-medium tracking-[-0.06em] text-fg md:text-8xl">
                <CountUp to={s.v} decimals={s.d ?? 0} prefix={s.p ?? ""} />
              </div>
              <div className="mt-2 text-sm text-fg/55">{s.label}</div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.2} className="mt-14">
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-fg/5">
            {PARTS.map((p, i) => (
              <motion.div key={p.name} className="h-full first:rounded-l-full last:rounded-r-full" style={{ background: p.c }} initial={{ width: 0 }} whileInView={{ width: `${(p.n / 60) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.9, delay: 0.2 + i * 0.12, ease: [0.16, 1, 0.3, 1] }} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg/65">
            {PARTS.map((p) => (
              <span key={p.name} className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: p.c }} />{p.name} <b className="font-semibold text-fg">{p.n}</b></span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- Feature bento with tiny live illustrations ---------------- */
function FormulaCycler() {
  const F = [
    <span key="a"><i>f</i>(<i>x</i>) = <i>x</i><sup>2</sup> + 5<i>x</i></span>,
    <span key="b">2H<sub>2</sub> + O<sub>2</sub> → 2H<sub>2</sub>O</span>,
    <span key="c">Δ<i>G</i> = Δ<i>H</i> − <i>T</i>Δ<i>S</i></span>,
    <span key="d"><i>v</i> = <i>λ</i><i>f</i></span>,
  ];
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((v) => (v + 1) % F.length), 2200); return () => clearInterval(t); }, [F.length]);
  return (
    <div className="flex h-24 items-center justify-center rounded-2xl bg-fg/5 font-serif text-2xl text-fg" dir="ltr">
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ opacity: 0, y: 14, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -14, filter: "blur(6px)" }} transition={{ duration: 0.5 }}>
          {F[i]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function SyncDots() {
  return (
    <div className="relative flex h-24 items-center justify-between rounded-2xl bg-fg/5 px-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-fg/20 text-xs text-fg/70">You</div>
      <div className="relative mx-3 h-px flex-1 bg-fg/15">
        {[0, 0.6, 1.2].map((d) => (
          <motion.span key={d} className="absolute -top-1 h-2 w-2 rounded-full bg-ok" animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }} transition={{ duration: 1.8, repeat: Infinity, delay: d, ease: "easeInOut" }} />
        ))}
      </div>
      <motion.div className="flex h-12 w-12 items-center justify-center rounded-xl bg-ok/15 text-xs text-ok" animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.8, repeat: Infinity }}>Server</motion.div>
    </div>
  );
}

function TwoServers() {
  return (
    <div className="relative flex h-24 items-center justify-around rounded-2xl bg-fg/5">
      {["IR", "EU"].map((t, i) => (
        <div key={t} className="relative flex h-12 w-12 items-center justify-center">
          <motion.span className="absolute inset-0 rounded-full border border-accent" animate={{ scale: [1, 1.9], opacity: [0.7, 0] }} transition={{ duration: 2, repeat: Infinity, delay: i }} />
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-fg">{t}</span>
        </div>
      ))}
    </div>
  );
}

function ClockRing() {
  return (
    <div className="flex h-24 items-center justify-center rounded-2xl bg-fg/5">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
        <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" className="text-fg/15" strokeWidth="5" />
        <motion.circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" className="text-ok" strokeWidth="5" strokeLinecap="round" style={{ rotate: -90, transformOrigin: "32px 32px" }} animate={{ pathLength: [1, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} />
        <motion.line x1="32" y1="32" x2="32" y2="14" stroke="currentColor" className="text-fg" strokeWidth="3" strokeLinecap="round" style={{ transformOrigin: "32px 32px" }} animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} />
      </svg>
    </div>
  );
}

function ReviewList() {
  return (
    <div className="flex h-24 flex-col justify-center gap-1.5 rounded-2xl bg-fg/5 px-5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-2">
          <motion.span className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-bg" style={{ background: i === 1 ? "var(--ea-bad)" : "var(--ea-ok)" }} animate={{ scale: [0, 1, 1, 0] }} transition={{ duration: 3.6, times: [0, 0.15, 0.85, 1], repeat: Infinity, delay: i * 0.35 }}>{i === 1 ? "×" : "✓"}</motion.span>
          <motion.span className="h-2 rounded-full bg-fg/20" animate={{ width: ["0%", `${70 - i * 15}%`, `${70 - i * 15}%`, "0%"] }} transition={{ duration: 3.6, times: [0, 0.2, 0.85, 1], repeat: Infinity, delay: i * 0.35 }} />
        </div>
      ))}
    </div>
  );
}

function PhoneBob() {
  return (
    <div className="flex h-24 items-center justify-center rounded-2xl bg-fg/5">
      <motion.div className="flex h-16 w-9 flex-col gap-1 rounded-lg border-2 border-fg/50 p-1" animate={{ y: [0, -5, 0], rotate: [-4, 4, -4] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
        <span className="h-1 w-full rounded bg-ok/70" />
        {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-full rounded bg-fg/25" />)}
      </motion.div>
    </div>
  );
}

const FEATURES = [
  { icon: Sigma, title: "Formulas that look right", text: "Math, physics and chemistry render crisp and left-to-right — no broken punctuation, no Persian digits.", art: FormulaCycler, span: "md:col-span-2" },
  { icon: ShieldCheck, title: "Never lose an answer", text: "Instant server saves with an offline queue. Close the tab, come back, continue.", art: SyncDots, span: "" },
  { icon: Globe2, title: "No VPN needed", text: "Main server in Iran on a .ir address, plus an international address for candidates abroad.", art: TwoServers, span: "" },
  { icon: Clock, title: "Fair, synced timing", text: "The server is the clock. Everyone gets the same window and the same minutes.", art: ClockRing, span: "" },
  { icon: ListChecks, title: "Review every question", text: "Your answer, the correct one and the explanation — once results are out.", art: ReviewList, span: "" },
  { icon: Smartphone, title: "Phone, tablet, laptop", text: "Responsive from 375 px up, so you can check results anywhere.", art: PhoneBob, span: "md:col-span-2" },
];

export function Features() {
  return (
    <section id="features" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-6xl">
        <Reveal><Eyebrow>Why Exam Abad</Eyebrow></Reveal>
        <SplitHeading text="Built for IMAT candidates. Not a generic quiz site." accent={["IMAT"]} className="max-w-4xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.08} className={f.span}>
              <SpotlightCard className="h-full p-5">
                <f.art />
                <div className="mt-5 flex items-center gap-2">
                  <f.icon className="h-4 w-4 text-accent-strong" aria-hidden />
                  <h3 className="m-0 text-lg font-medium tracking-[-0.02em] text-fg">{f.title}</h3>
                </div>
                <p className="mb-0 mt-2 text-sm leading-relaxed text-fg/60">{f.text}</p>
              </SpotlightCard>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
```

### `components/landing/report-card-demo.tsx`

```tsx
import { motion } from "framer-motion";
import { Trophy, TrendingUp } from "lucide-react";
import { CountUp, Eyebrow, Reveal, SplitHeading } from "./motion-kit";

/* Sample data (clearly labelled as a sample in the UI). Totals are consistent: 45 correct, 9 wrong, 6 blank → 63.9 / 90. */
const SECTIONS = [
  { name: "Reading & general knowledge", c: 3, w: 0, total: 4 },
  { name: "Logical reasoning", c: 4, w: 1, total: 5 },
  { name: "Biology", c: 19, w: 2, total: 23 },
  { name: "Chemistry", c: 11, w: 3, total: 15 },
  { name: "Mathematics & physics", c: 8, w: 3, total: 13 },
];
const TREND = [41.2, 48.6, 52.0, 57.4, 61.1, 63.9];
const SCORE = 63.9;

function Gauge() {
  const r = 70, C = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto h-[180px] w-[180px]">
      <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="90" cy="90" r={r} fill="none" stroke="currentColor" className="text-fg/10" strokeWidth="14" />
        <motion.circle
          cx="90" cy="90" r={r} fill="none" stroke="url(#ea-gauge)" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          whileInView={{ strokeDashoffset: C * (1 - SCORE / 90) }}
          viewport={{ once: true }}
          transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
        />
        <defs>
          <linearGradient id="ea-gauge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ea-ok)" }} />
            <stop offset="1" style={{ stopColor: "var(--ea-accent)" }} />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <CountUp to={SCORE} decimals={1} className="text-5xl font-medium tracking-[-0.05em] text-fg" />
        <span className="text-sm text-fg/50">out of 90</span>
      </div>
    </div>
  );
}

function Trend() {
  const W = 300, H = 110, pad = 10;
  const min = 35, max = 70;
  const pts = TREND.map((v, i) => [pad + (i * (W - 2 * pad)) / (TREND.length - 1), H - pad - ((v - min) / (max - min)) * (H - 2 * pad)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${d} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Sample score trend over six mocks: ${TREND.join(", ")}`}>
      <defs>
        <linearGradient id="ea-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--ea-ok)" }} stopOpacity="0.3" />
          <stop offset="1" style={{ stopColor: "var(--ea-ok)" }} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={area} fill="url(#ea-area)" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 1, duration: 0.8 }} />
      <motion.path d={d} fill="none" stroke="currentColor" className="text-ok" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.6, ease: "easeInOut" }} />
      {pts.map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 5 : 3} fill="currentColor" className={i === pts.length - 1 ? "text-accent" : "text-ok"} initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.25 + i * 0.25, type: "spring", stiffness: 300 }} />
      ))}
    </svg>
  );
}

export function ReportCardDemo() {
  return (
    <section id="results" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-6xl">
        <Reveal><Eyebrow>Report card</Eyebrow></Reveal>
        <SplitHeading text="Know exactly where your points go." accent={["points"]} className="max-w-3xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />
        <Reveal delay={0.1}>
          <p className="mb-0 mt-5 max-w-xl text-fg/65">Score, rank and the class average for every mock, broken down by subject — plus a question-by-question review with the correct answer and explanation.</p>
        </Reveal>

        <div className="mt-14 grid gap-5 lg:grid-cols-[320px_1fr]">
          <Reveal className="flex flex-col gap-5">
            <div className="rounded-3xl border border-fg/10 bg-surface p-6">
              <div className="mb-4 flex items-center justify-between text-xs uppercase tracking-[0.14em] text-fg/50">
                <span>Total score</span><span className="rounded-full bg-fg/10 px-2 py-0.5 normal-case tracking-normal">Sample</span>
              </div>
              <Gauge />
              <div className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
                {[["Correct", 45, "var(--ea-ok)"], ["Wrong", 9, "var(--ea-bad)"], ["Blank", 6, "var(--ea-fg)"]].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-2xl bg-fg/5 py-2">
                    <CountUp to={v as number} className="block text-xl font-semibold" />
                    <span className="text-xs" style={{ color: c as string }}>{l}</span>
                  </div>
                ))}
              </div>
            </div>
            <motion.div
              className="flex items-center gap-4 rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/20 to-transparent p-5"
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.6, type: "spring", stiffness: 200, damping: 16 }}
            >
              <motion.div animate={{ rotate: [0, -10, 10, 0] }} transition={{ repeat: Infinity, repeatDelay: 2.5, duration: 0.7 }} className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg">
                <Trophy className="h-6 w-6" aria-hidden />
              </motion.div>
              <div>
                <div className="text-2xl font-semibold text-fg">#<CountUp to={14} /> <span className="text-base font-normal text-fg/50">of 236</span></div>
                <div className="text-sm text-fg/55">Rank in this mock (sample)</div>
              </div>
            </motion.div>
          </Reveal>

          <Reveal delay={0.1} className="rounded-3xl border border-fg/10 bg-surface p-6 md:p-8">
            <div className="mb-6 text-xs uppercase tracking-[0.14em] text-fg/50">By subject</div>
            <div className="flex flex-col gap-5">
              {SECTIONS.map((s, i) => {
                const pct = (s.c / s.total) * 100;
                const wp = (s.w / s.total) * 100;
                return (
                  <div key={s.name}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="text-fg/85">{s.name}</span>
                      <span className="text-fg/50" style={{ fontVariantNumeric: "tabular-nums" }}>{s.c}/{s.total} · {Math.round(pct)}%</span>
                    </div>
                    <div className="flex h-3 overflow-hidden rounded-full bg-fg/8">
                      <motion.div className="h-full bg-ok" initial={{ width: 0 }} whileInView={{ width: `${pct}%` }} viewport={{ once: true }} transition={{ duration: 1.1, delay: 0.15 * i, ease: [0.16, 1, 0.3, 1] }} />
                      <motion.div className="h-full bg-bad" initial={{ width: 0 }} whileInView={{ width: `${wp}%` }} viewport={{ once: true }} transition={{ duration: 0.8, delay: 0.15 * i + 0.8 }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-8 border-t border-fg/10 pt-6">
              <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-fg/50"><TrendingUp className="h-4 w-4" />Your trend across mocks</div>
              <Trend />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
```

### `components/landing/closing.tsx`

```tsx
import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import { useRef, useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { Eyebrow, Magnetic, Reveal, SplitHeading } from "./motion-kit";
import { PotatoMascot } from "../brand/potato-mascot";
import { ExamAbadLogo } from "../brand/exam-abad-logo";

/* ---------------- Pricing ---------------- */
const INCLUDED = [
  "Every mock exam in your plan, in the official format",
  "Report card, rank and class average after each mock",
  "Question-by-question review with explanations",
  "Access from Iran without a VPN, and from abroad",
];

export function Pricing({ ctaHref = "/register" }: { ctaHref?: string }) {
  return (
    <section id="pricing" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
        <div>
          <Reveal><Eyebrow>Pricing</Eyebrow></Reveal>
          <SplitHeading text="Priced in euros. Paid in Toman." accent={["Toman."]} className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />
          <Reveal delay={0.1}>
            <p className="mb-0 mt-5 max-w-md text-fg/65">When you register we convert the plan price at today's free-market EUR rate and show you the exact amount to transfer card-to-card. Candidates abroad get another payment option.</p>
          </Reveal>
          <div className="mt-8 flex flex-col gap-3">
            {["Choose a plan", "Transfer the exact amount", "Upload the receipt — we activate your account"].map((t, i) => (
              <Reveal key={t} delay={0.15 + i * 0.1}>
                <div className="flex items-center gap-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-fg/20 text-sm font-semibold text-fg">{i + 1}</span>
                  <span className="text-fg/80">{t}</span>
                </div>
              </Reveal>
            ))}
          </div>
        </div>

        <Reveal delay={0.1}>
          <div className="relative rounded-[2rem] p-[1px]" style={{ background: "linear-gradient(140deg, var(--ea-accent), color-mix(in srgb, var(--ea-accent) 25%, transparent) 40%, color-mix(in srgb, var(--ea-fg) 8%, transparent))" }}>
            <div className="relative overflow-hidden rounded-[calc(2rem-1px)] bg-surface p-8 md:p-10">
              <motion.div aria-hidden className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-accent/25 blur-3xl" animate={{ scale: [1, 1.2, 1], opacity: [0.6, 1, 0.6] }} transition={{ duration: 6, repeat: Infinity }} />
              <div className="relative">
                <div className="text-sm font-semibold text-accent-strong">Mock exam plan</div>
                <div className="mt-3 flex items-end gap-2">
                  <span className="text-6xl font-medium tracking-[-0.05em] text-fg">€ —</span>
                  <span className="pb-2 text-sm text-fg/50">price set by the team</span>
                </div>
                <ul className="mb-0 mt-8 flex list-none flex-col gap-3 p-0">
                  {INCLUDED.map((t, i) => (
                    <motion.li key={t} className="flex gap-3 text-fg/80" initial={{ opacity: 0, x: 16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.3 + i * 0.1 }}>
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden />{t}
                    </motion.li>
                  ))}
                </ul>
                <Magnetic className="mt-10">
                  <a href={ctaHref} className="group inline-flex items-center gap-2 rounded-full py-1.5 pl-6 pr-1.5 font-semibold text-accent-fg no-underline" style={{ background: "var(--ea-gold-grad)" }}>
                    Register now
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]"><ArrowRight className="h-4 w-4 text-[#FFE066]" /></span>
                  </a>
                </Magnetic>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */
const FAQ = [
  ["Is it really the IMAT format?", "Yes: 60 five-option questions in 100 minutes, +1.5 for a correct answer, −0.4 for a wrong one and 0 for a blank — with the official sections. Some exams may use other modes; each exam page tells you its rules."],
  ["Do I need a VPN in Iran?", "No. The main server is hosted in Iran on a .ir address, so it keeps working even during national-internet periods."],
  ["I live in Italy or Turkey. Can I take the mocks?", "Yes. Use the international address. Your account is set to the right server so your exams run there."],
  ["What happens if my internet drops mid-exam?", "Every answer is saved on the server as you click. If you lose connection, keep answering — changes sync when you're back. You can even close the browser and resume within your remaining time."],
  ["When do I see my results?", "For main exams, report cards and ranks are published for everyone at a set time after the exam window closes. Instant exams and make-up exams show your report card right after you submit."],
  ["How do I pay?", "Card-to-card in Toman at the day's EUR rate, shown to you before you pay. Upload the receipt and we activate your account. Candidates abroad get separate instructions."],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-4xl">
        <Reveal><Eyebrow>FAQ</Eyebrow></Reveal>
        <SplitHeading text="Questions, answered." className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl" />
        <div className="mt-12 divide-y divide-fg/10 border-y border-fg/10">
          {FAQ.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <Reveal key={q} delay={i * 0.05}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full cursor-pointer items-center justify-between gap-6 border-0 bg-transparent py-6 text-left text-lg font-medium text-fg md:text-xl"
                >
                  {q}
                  <motion.span animate={{ rotate: isOpen ? 45 : 0 }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-fg/20">
                    <Plus className="h-4 w-4" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div id={`faq-${i}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                      <p className="m-0 max-w-2xl pb-6 leading-relaxed text-fg/65">{a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Final CTA + footer ---------------- */
export function FinalCta({ ctaHref = "/register" }: { ctaHref?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const potatoY = useTransform(scrollYProgress, [0.2, 0.9], ["100%", "8%"]);
  const potatoRot = useTransform(scrollYProgress, [0.2, 0.9], [-18, 0]);
  const bigX = useTransform(scrollYProgress, [0, 1], ["8%", "-18%"]);
  return (
    <section ref={ref} className="relative overflow-hidden px-5 pb-0 pt-28 md:px-10 md:pt-36">
      <motion.div aria-hidden className="pointer-events-none whitespace-nowrap text-[18vw] font-medium leading-none tracking-[-0.07em] text-fg/[0.05]" style={{ x: bigX }}>
        see you in Italy · see you in Italy
      </motion.div>
      <div className="relative mx-auto -mt-[8vw] max-w-6xl text-center">
        <SplitHeading text="Your next mock starts here." accent={["mock"]} className="text-5xl font-medium leading-[1] tracking-[-0.05em] text-fg md:text-7xl" />
        <Reveal delay={0.2}>
          <p className="mx-auto mb-0 mt-5 max-w-lg text-fg/65">Practise under real conditions, see exactly where you lose points, and walk into the IMAT knowing the drill.</p>
        </Reveal>
        <Reveal delay={0.3}>
          <Magnetic className="mt-10">
            <a href={ctaHref} className="group inline-flex items-center gap-2 rounded-full py-2 pl-7 pr-2 text-lg font-medium text-accent-fg no-underline shadow-[0_20px_60px_-20px_rgba(217,146,26,0.7)]" style={{ background: "var(--ea-gold-grad)" }}>
              Create my account
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]"><ArrowRight className="h-5 w-5 text-[#FFE066]" /></span>
            </a>
          </Magnetic>
        </Reveal>
        <div className="relative mx-auto mt-10 h-[180px] w-[220px] overflow-hidden md:h-[220px] md:w-[270px]">
          <motion.div className="absolute inset-x-0 bottom-0" style={{ y: potatoY, rotate: potatoRot }}>
            <PotatoMascot style={{ width: "100%", height: "auto", display: "block" }} />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

export function Footer({ links }: { links: { label: string; href: string }[] }) {
  return (
    <footer className="border-t border-fg/10 px-5 py-10 md:px-10">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <ExamAbadLogo />
        <nav aria-label="Footer">
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
            {links.map((l) => (
              <li key={l.href}><a href={l.href} className="text-sm text-fg/60 no-underline hover:text-fg">{l.label}</a></li>
            ))}
            <li><a href="/privacy" className="text-sm text-fg/60 no-underline hover:text-fg">Privacy</a></li>
          </ul>
        </nav>
        <div className="text-sm text-fg/40">© {new Date().getFullYear()} Exam Abad</div>
      </div>
    </footer>
  );
}
```

### `components/brand/potato-mascot.tsx`

```tsx
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";

/* ---------- optional photo mascot (client's transparent PNG/WebP) ----------
 * Wrap the app in <MascotImageProvider src="/assets/mascot/potato.webp"> to render the client's real
 * potato photo instead of the vector drawing everywhere (logo, runner, peek, cap toss, hero scene).
 * The image must be trimmed to its content (cap + potato), transparent background. */
const MascotImageCtx = createContext<string | undefined>(undefined);
export const MascotImageProvider = ({ src, children }: { src?: string; children: ReactNode }) => (
  <MascotImageCtx.Provider value={src}>{children}</MascotImageCtx.Provider>
);
export const useMascotImage = () => useContext(MascotImageCtx);

/** Where the photo sits in the 200×200 mascot space (keeps legs/arms aligned). */
export const PHOTO_BOX = { x: 27, y: 60, w: 150, h: 116 } as const;
export function PhotoBody({ src }: { src: string }) {
  return <image href={src} x={PHOTO_BOX.x} y={PHOTO_BOX.y} width={PHOTO_BOX.w} height={PHOTO_BOX.h} preserveAspectRatio="xMidYMax meet" />;
}

/**
 * Exam Abad potato mascot — pure inline SVG, no external assets.
 * viewBox is 200×200; the potato sits roughly in x 38–167, y 33–173 (+ legs to ~196 when running).
 */

export const POTATO_COLORS = {
  skin: "#D8A15F",
  shade: "#B67A3C",
  spot: "#7E4E25",
  highlight: "#EDC690",
  cap: "#161616",
  gold: "#C9A23A",
  lens: "#FFFFFF",
} as const;

const BODY =
  "M38,122 C34,90 60,72 100,71 C144,70 170,88 167,120 C165,152 140,173 101,173 C61,173 41,153 38,122 Z";
const SHADE =
  "M44,140 C60,166 92,174 120,170 C146,166 162,148 166,126 C160,150 138,165 104,166 C74,167 54,158 44,140 Z";
const SPOTS: [number, number, number, number][] = [
  [62, 110, 2.2, 1.6], [80, 148, 2.6, 1.8], [120, 152, 2.2, 1.6], [150, 112, 2.4, 1.7],
  [140, 138, 1.8, 1.4], [98, 160, 1.8, 1.3], [56, 136, 1.7, 1.3], [152, 96, 1.6, 1.2], [110, 86, 1.6, 1.2],
];

/** Pixel "deal with it" sunglasses on a 22×4 grid. */
const GLASSES: [number, number][] = (() => {
  const c: [number, number][] = [];
  for (let x = 0; x < 22; x++) c.push([x, 0]);
  for (let x = 2; x < 10; x++) c.push([x, 1]);
  for (let x = 3; x < 10; x++) c.push([x, 2]);
  for (let x = 4; x < 9; x++) c.push([x, 3]);
  for (let x = 12; x < 20; x++) c.push([x, 1]);
  for (let x = 12; x < 19; x++) c.push([x, 2]);
  for (let x = 13; x < 18; x++) c.push([x, 3]);
  return c;
})();
const GLINT = new Set(["4,1", "5,2", "6,1", "7,2", "14,1", "15,2", "16,1", "17,2"]);

export function PixelGlasses({ x = 57, y = 100, unit = 4, color = POTATO_COLORS.cap }: { x?: number; y?: number; unit?: number; color?: string }) {
  return (
    <g shapeRendering="crispEdges">
      {GLASSES.map(([gx, gy]) => (
        <rect
          key={`${gx}-${gy}`}
          x={x + gx * unit}
          y={y + gy * unit}
          width={unit + 0.05}
          height={unit + 0.05}
          fill={GLINT.has(`${gx},${gy}`) ? POTATO_COLORS.lens : color}
        />
      ))}
    </g>
  );
}

export function GradCap({ tassel = true, color = POTATO_COLORS.cap, swing = false }: { tassel?: boolean; color?: string; swing?: boolean }) {
  return (
    <g>
      <path d="M68,82 L68,62 Q100,53 132,62 L132,82 Q100,73 68,82 Z" fill={color} />
      <polygon points="100,33 160,52 100,71 40,52" fill={color} />
      {tassel && (
        <g>
          {swing && <Swing deg={-8} cx={100} cy={52} dur={0.35} />}
          <path d="M100,52 L48,58 L48,86" fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
          <rect x={45.5} y={84} width={5} height={4} fill={POTATO_COLORS.gold} />
          <path d="M44,88 L52,88 L55,112 L41,112 Z" fill={color} />
        </g>
      )}
      <circle cx={100} cy={52} r={3.4} fill="#3A3A3A" />
    </g>
  );
}

/** Native SVG (SMIL) rotation around a point in viewBox units — exact pivots, no layout cost. */
function Swing({ deg, cx, cy, dur }: { deg: number; cx: number; cy: number; dur: number }) {
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      values={`${deg} ${cx} ${cy}; ${-deg} ${cx} ${cy}; ${deg} ${cx} ${cy}`}
      keyTimes="0; 0.5; 1"
      calcMode="spline"
      keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
      dur={`${dur}s`}
      repeatCount="indefinite"
    />
  );
}

function Leg({ hipX, phase, speed, hipY = 164 }: { hipX: number; phase: number; speed: number; hipY?: number }) {
  return (
    <g>
      <Swing deg={phase === 0 ? 28 : -28} cx={hipX} cy={hipY} dur={speed} />
      <line x1={hipX} y1={hipY} x2={hipX} y2={hipY + 24} stroke="#3B2614" strokeWidth={5} strokeLinecap="round" />
      <ellipse cx={hipX + 5} cy={hipY + 26} rx={9} ry={4.5} fill={POTATO_COLORS.cap} />
    </g>
  );
}

function Arm({ shoulderX, phase, speed, shoulderY = 128 }: { shoulderX: number; phase: number; speed: number; shoulderY?: number }) {
  return (
    <g>
      <Swing deg={phase === 0 ? -38 : 38} cx={shoulderX} cy={shoulderY} dur={speed} />
      <line x1={shoulderX} y1={shoulderY} x2={shoulderX + 4} y2={shoulderY + 22} stroke="#3B2614" strokeWidth={4} strokeLinecap="round" />
      <circle cx={shoulderX + 4} cy={shoulderY + 24} r={4} fill="#3B2614" />
    </g>
  );
}

export type PotatoPose = "idle" | "run";

export interface PotatoMascotProps {
  pose?: PotatoPose;
  /** seconds per stride when running */
  stride?: number;
  showCap?: boolean;
  showGlasses?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

export function PotatoMascot({ pose = "idle", stride = 0.32, showCap = true, showGlasses = true, className, style, title }: PotatoMascotProps) {
  const running = pose === "run";
  const photo = useMascotImage();
  // limb anchors differ slightly between the vector drawing and the photo
  const L = photo
    ? { hipA: 90, hipB: 132, hipY: 166, shA: 40, shB: 172, shY: 132, vbIdle: "24 56 156 124", vbRun: "16 52 172 150" }
    : { hipA: 84, hipB: 118, hipY: 164, shA: 44, shB: 160, shY: 128, vbIdle: "30 28 142 150", vbRun: "28 26 150 172" };
  return (
    <svg
      viewBox={running ? L.vbRun : L.vbIdle}
      className={className}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {running && (
        <>
          <Leg hipX={L.hipA} hipY={L.hipY} phase={0} speed={stride} />
          <Arm shoulderX={L.shA} shoulderY={L.shY} phase={1} speed={stride} />
        </>
      )}
      <g>
        {running && (
          <animateTransform attributeName="transform" type="translate" values="0 0; 0 -5; 0 0" dur={`${stride / 2}s`} repeatCount="indefinite" />
        )}
        {photo ? (
          <PhotoBody src={photo} />
        ) : (
          <>
            <path d={BODY} fill={POTATO_COLORS.skin} />
            <path d={SHADE} fill={POTATO_COLORS.shade} />
            <path d="M60,92 C72,80 92,77 108,78 C90,82 74,88 64,100 Z" fill={POTATO_COLORS.highlight} opacity={0.8} />
            {SPOTS.map(([cx, cy, rx, ry]) => (
              <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} fill={POTATO_COLORS.spot} />
            ))}
            {showCap && <GradCap swing={running} />}
            {showGlasses && <PixelGlasses />}
          </>
        )}
      </g>
      {running && (
        <>
          <Leg hipX={L.hipB} hipY={L.hipY} phase={1} speed={stride} />
          <Arm shoulderX={L.shB} shoulderY={L.shY} phase={0} speed={stride} />
        </>
      )}
    </svg>
  );
}
```

### `components/brand/exam-abad-logo.tsx`

```tsx
import { PotatoMascot } from "./potato-mascot";
import { useEasterEggs } from "../easter-eggs/easter-eggs";

/** Logo lockup: mascot head + wordmark. Hover = potato sprint, 5 quick clicks = cap toss. */
export function ExamAbadLogo({ href = "/", className = "" }: { href?: string; className?: string }) {
  const { logoHandlers } = useEasterEggs();
  return (
    <a
      href={href}
      aria-label="Exam Abad — home"
      {...logoHandlers}
      onClick={(e) => {
        // stay on the page when already home so the 5-click egg can count
        const target = new URL(href, window.location.href);
        if (target.pathname === window.location.pathname) e.preventDefault();
        logoHandlers.onClick(e);
      }}
      className={`group inline-flex select-none items-center gap-2 ${className}`}
    >
      <PotatoMascot className="h-7 w-7 shrink-0 transition-transform duration-300 ease-out group-hover:-rotate-12 group-hover:scale-110 md:h-8 md:w-8" />
      <span className="whitespace-nowrap text-sm font-semibold tracking-[-0.02em] text-fg md:text-base">Exam Abad</span>
    </a>
  );
}
```

### `components/easter-eggs/easter-eggs.tsx`

```tsx
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PotatoMascot, GradCap, POTATO_COLORS, useMascotImage } from "../brand/potato-mascot";

/* ============================================================
 * Exam Abad easter eggs
 *  1. Hover / tap the logo      → a potato in a grad cap sprints across the screen
 *  2. Click the logo 5× fast    → cap toss: confetti + flying grad caps + "Dr. Potato"
 *  3. Type "potato" (or "imat") → potato peeks from the bottom corner with an IMAT tip
 *  4. Konami code ↑↑↓↓←→←→BA    → potato stampede
 *  5. Open DevTools console     → ASCII greeting
 * Everything is self-contained (no assets, no network) and respects prefers-reduced-motion.
 * ============================================================ */

type RunnerVariant = "dash" | "pause";
interface Runner { id: number; dir: 1 | -1; top: number; size: number; duration: number; variant: RunnerVariant; delay: number }

interface EasterEggApi {
  runPotato: () => void;
  capToss: () => void;
  peek: (hello?: boolean) => void;
  stampede: () => void;
  /** wire to the logo: handles hover-run + 5-click cap toss */
  logoHandlers: {
    onPointerEnter: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
  };
}

const Ctx = createContext<EasterEggApi | null>(null);
const noop = () => {};
const NOOP_API: EasterEggApi = {
  runPotato: noop, capToss: noop, peek: noop, stampede: noop,
  logoHandlers: { onPointerEnter: noop, onClick: noop },
};
/** Works without a provider too (e.g. admin app): then every egg is a no-op. */
export const useEasterEggs = () => useContext(Ctx) ?? NOOP_API;

const TIPS = [
  "60 questions · 100 minutes. Breathe.",
  "Blank = 0, wrong = −0.4. Guess only if you can kill two options.",
  "Biology is the biggest section. Feed your mitochondria.",
  "+1.5 per correct answer. Collect them like fries.",
  "Read the question twice, answer once.",
  "Stay calm. Potatoes never panic.",
];

const GREETING = "Hi! I'm the Exam Abad potato. Ready for your next IMAT mock?";

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const WORDS = ["potato", "imat"];

let idSeq = 0;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function EasterEggProvider({
  children,
  hoverCooldownMs = 3500,
  disabled = false,
}: {
  children: ReactNode;
  hoverCooldownMs?: number;
  /** turn every egg off (e.g. inside the exam room) */
  disabled?: boolean;
}) {
  const reduce = useReducedMotion() ?? false;
  const [runners, setRunners] = useState<Runner[]>([]);
  const [tossKey, setTossKey] = useState<number | null>(null);
  const [peekTip, setPeekTip] = useState<string | null>(null);
  const lastRun = useRef(0);
  const clicks = useRef<number[]>([]);
  const peekTimer = useRef<number | undefined>(undefined);

  const addRunner = useCallback((r: Partial<Runner> = {}) => {
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const size = r.size ?? Math.round(Math.min(150, Math.max(90, vh * 0.14)));
    const runner: Runner = {
      id: ++idSeq,
      dir: r.dir ?? (Math.random() < 0.5 ? 1 : -1),
      top: r.top ?? rand(vh * 0.3, vh * 0.72 - size),
      size,
      duration: r.duration ?? rand(2.4, 3.1),
      variant: r.variant ?? (Math.random() < 0.35 ? "pause" : "dash"),
      delay: r.delay ?? 0,
    };
    setRunners((rs) => [...rs, runner]);
  }, []);

  const removeRunner = useCallback((id: number) => setRunners((rs) => rs.filter((r) => r.id !== id)), []);

  const greeted = useRef(false);
  const peek = useCallback((hello = false) => {
    window.clearTimeout(peekTimer.current);
    const first = hello && !greeted.current;
    if (hello) greeted.current = true;
    setPeekTip(first ? GREETING : TIPS[Math.floor(Math.random() * TIPS.length)]);
    peekTimer.current = window.setTimeout(() => setPeekTip(null), 6000);
  }, []);

  const runPotato = useCallback(() => {
    if (disabled) return;
    const now = Date.now();
    if (now - lastRun.current < hoverCooldownMs) return;
    lastRun.current = now;
    peek(true); // logo hover: the potato pops up from the corner and says hi
  }, [disabled, hoverCooldownMs, peek]);

  const capToss = useCallback(() => { if (!disabled) setTossKey(Date.now()); }, [disabled]);

  const stampede = useCallback(() => {
    if (disabled) return;
    if (reduce) return peek();
    const vh = window.innerHeight;
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 14; i++) {
      const size = Math.round(rand(60, 140));
      addRunner({ dir, size, top: rand(vh * 0.08, vh - size - 20), duration: rand(1.8, 3.4), delay: rand(0, 1.6), variant: "dash" });
    }
  }, [addRunner, disabled, peek, reduce]);

  // keyboard: Konami + typed words (ignored while typing in form fields)
  useEffect(() => {
    if (disabled) return;
    let keys: string[] = [];
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      keys = [...keys, k].slice(-KONAMI.length);
      if (keys.join() === KONAMI.join()) { keys = []; stampede(); return; }
      if (k.length === 1) {
        typed = (typed + k).slice(-12);
        if (WORDS.some((w) => typed.endsWith(w))) { typed = ""; peek(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled, peek, stampede]);

  // console greeting (once per page load)
  useEffect(() => {
    if (disabled) return;
    const w = window as unknown as { __eaHello?: boolean };
    if (w.__eaHello) return;
    w.__eaHello = true;
    // eslint-disable-next-line no-console
    console.log(
      "%c   ▄▄▄▄▄▄▄\n ▄███████████▄\n█▀▀▀▀ ▀▀▀▀▀▀█   Exam Abad\n█ ■■  ■■    █   Snooping around? Real potatoes read the source.\n ▀█████████▀    Try the Konami code. ↑↑↓↓←→←→BA",
      "color:#D8A15F;font-family:monospace;font-size:12px",
    );
  }, [disabled]);

  const logoHandlers = useMemo<EasterEggApi["logoHandlers"]>(
    () => ({
      onPointerEnter: (e) => { if (e.pointerType === "mouse") runPotato(); },
      onClick: () => {
        const now = Date.now();
        clicks.current = [...clicks.current.filter((t) => now - t < 1600), now];
        if (clicks.current.length >= 5) { clicks.current = []; capToss(); return; }
        // touch devices have no hover: a single tap starts the sprint
        if (window.matchMedia("(hover: none)").matches) runPotato();
      },
    }),
    [capToss, runPotato],
  );

  const api = useMemo<EasterEggApi>(() => ({ runPotato, capToss, peek, stampede, logoHandlers }), [runPotato, capToss, peek, stampede, logoHandlers]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
        {runners.map((r) => <PotatoRunner key={r.id} runner={r} onDone={() => removeRunner(r.id)} />)}
        {tossKey !== null && <CapToss key={tossKey} reduce={reduce} onDone={() => setTossKey(null)} />}
      </div>
      <PotatoPeek tip={peekTip} onClose={() => setPeekTip(null)} />
    </Ctx.Provider>
  );
}

/* ---------------- 1. Runner ---------------- */
function PotatoRunner({ runner, onDone }: { runner: Runner; onDone: () => void }) {
  const { dir, top, size, duration, variant, delay } = runner;
  const vw = window.innerWidth;
  const start = dir === 1 ? -size * 1.4 : vw + size * 0.4;
  const end = dir === 1 ? vw + size * 0.4 : -size * 1.4;
  const mid = vw / 2 - size / 2;
  const isPause = variant === "pause";
  const total = isPause ? duration + 1.3 : duration;

  return (
    <motion.div
      data-testid="ea-runner"
      className="absolute left-0"
      style={{ top, width: size }}
      initial={{ x: start }}
      animate={{ x: isPause ? [start, mid, mid, end] : [start, end] }}
      transition={{ duration: total, delay, ease: isPause ? ["easeOut", "linear", "easeIn"] : "linear", times: isPause ? [0, 0.38, 0.66, 1] : undefined }}
      onAnimationComplete={onDone}
    >
      <div style={{ transform: `scaleX(${dir})` }} className="relative">
        {/* dust puffs */}
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{ left: size * 0.12 - i * size * 0.1, bottom: 0, width: size * 0.13, height: size * 0.13, background: "rgba(243,234,216,0.35)" }}
            animate={{ scale: [0.3, 1, 0.2], opacity: [0, 0.8, 0], x: [0, -size * 0.2], y: [0, -size * 0.06] }}
            transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.16, ease: "easeOut" }}
          />
        ))}
        <PotatoMascot pose="run" stride={0.28} style={{ width: size, height: size * 1.15, display: "block" }} />
      </div>
      {isPause && (
        <motion.div
          className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#F3EAD8] px-3 py-1 text-sm font-semibold text-[#0B2B21] shadow-lg"
          style={{ top: -36 }}
          initial={{ opacity: 0, y: 8, scale: 0.8 }}
          animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -6], scale: [0.8, 1, 1, 0.9] }}
          transition={{ duration: total, delay, times: [0.36, 0.42, 0.62, 0.68] }}
        >
          +1.5 ✓
        </motion.div>
      )}
    </motion.div>
  );
}

/* ---------------- 2. Cap toss ---------------- */
const CONFETTI = ["#D8A15F", "#F3EAD8", "#0E7C5A", "#7FD3B4", "#C9A23A", "#161616"];

function CapToss({ reduce, onDone }: { reduce: boolean; onDone: () => void }) {
  const pieces = useMemo(() => {
    const n = reduce ? 0 : 70;
    return Array.from({ length: n }, (_, i) => ({
      id: i,
      cap: i % 9 === 0,
      x: rand(0, 100),
      size: rand(6, 12),
      color: CONFETTI[i % CONFETTI.length],
      drift: rand(-120, 120),
      rot: rand(-540, 540),
      dur: rand(2.2, 3.6),
      delay: rand(0, 0.5),
    }));
  }, [reduce]);

  useEffect(() => {
    const t = window.setTimeout(onDone, 4300);
    return () => window.clearTimeout(t);
  }, [onDone]);

  return (
    <>
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          className="absolute top-0"
          style={{ left: `${p.x}%` }}
          initial={{ y: "-10vh", x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: "110vh", x: p.drift, rotate: p.rot, opacity: [1, 1, 0.8] }}
          transition={{ duration: p.dur, delay: p.delay, ease: [0.3, 0.1, 0.6, 1] }}
        >
          {p.cap ? (
            <svg viewBox="36 30 128 60" width={42} height={20}><GradCap /></svg>
          ) : (
            <span className="block" style={{ width: p.size, height: p.size, background: p.color }} />
          )}
        </motion.div>
      ))}
      <motion.div
        data-testid="ea-cap-toss"
        className="absolute left-1/2 top-[38%] flex -translate-x-1/2 flex-col items-center"
        initial={{ opacity: 0, scale: 0.6, y: 30 }}
        animate={{ opacity: [0, 1, 1, 0], scale: [0.6, 1.05, 1, 0.95], y: [30, 0, 0, -10] }}
        transition={{ duration: 3.6, times: [0, 0.15, 0.8, 1] }}
      >
        <motion.div animate={reduce ? undefined : { rotate: [0, -8, 8, 0] }} transition={{ duration: 0.8, repeat: 3 }}>
          <PotatoMascot style={{ width: 150, height: 158 }} />
        </motion.div>
        <div className="mt-3 rounded-full bg-[#F3EAD8] px-4 py-1.5 text-base font-semibold text-[#0B2B21] shadow-xl">
          Congratulations, Dr. Potato
        </div>
      </motion.div>
    </>
  );
}

/* ---------------- 3. Peek ---------------- */
function PotatoPeek({ tip, onClose }: { tip: string | null; onClose: () => void }) {
  const photo = useMascotImage();
  return (
    <AnimatePresence>
      {tip && (
        <motion.div
          data-testid="ea-peek"
          className="pointer-events-none fixed bottom-0 right-3 z-[95] flex flex-col items-end gap-1 sm:right-8"
          initial={{ y: "105%" }}
          animate={{ y: "4%" }}
          exit={{ y: "110%", transition: { duration: 0.35, ease: [0.7, 0, 0.84, 0] } }}
          transition={{ type: "spring", stiffness: 210, damping: 20, mass: 0.9 }}
        >
          <motion.div
            role="status"
            className="pointer-events-auto relative mr-6 max-w-[250px] rounded-2xl border border-fg/10 bg-surface px-4 py-3 text-sm leading-snug text-fg shadow-[0_18px_50px_-20px_rgba(0,0,0,0.45)]"
            initial={{ opacity: 0, y: 8, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ delay: 0.3, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            {tip}
            <span aria-hidden className="absolute -bottom-[7px] right-14 h-3.5 w-3.5 rotate-45 border-b border-r border-fg/10 bg-surface" />
          </motion.div>
          <motion.button
            type="button"
            onClick={onClose}
            aria-label="Hide the potato"
            className="pointer-events-auto cursor-pointer border-0 bg-transparent p-0"
            initial={{ rotate: 6 }}
            animate={{ rotate: [6, -3, 2, 0] }}
            transition={{ duration: 1.1, delay: 0.15, ease: "easeOut" }}
            style={{ transformOrigin: "50% 100%" }}
          >
            {photo ? (
              <img src={photo} alt="" draggable={false} className="block h-auto w-[170px] select-none drop-shadow-[0_14px_22px_rgba(0,0,0,0.35)] sm:w-[200px]" />
            ) : (
              <PotatoMascot style={{ width: 170, height: 180, display: "block" }} />
            )}
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export { POTATO_COLORS };
```

### `App.tsx`

```tsx
import { EasterEggProvider } from "@/components/easter-eggs/easter-eggs";
import { MascotImageProvider } from "@/components/brand/potato-mascot";
import { ThemeProvider } from "@/components/theme/theme";
import { LandingPage } from "@/pages/landing-page";
import potato from "@/assets/potato-hd.webp";
import { LIGHT_ISLAND, DARK_ISLAND } from "@/assets/hero/island/layers";

export default function App() {
  return (
    // storageKey={null}: the in-chat preview must not use localStorage; the real app keeps the default key.
    <ThemeProvider storageKey={null}>
      <MascotImageProvider src={potato}>
        <EasterEggProvider>
          <LandingPage
            logoHref="#"
            ctaHref="#pricing"
            loginHref="#"
            heroIsland={{ light: LIGHT_ISLAND, dark: DARK_ISLAND, alt: "A potato in a graduation cap studying on a laptop on a floating island above the clouds" }}
          />
        </EasterEggProvider>
      </MascotImageProvider>
    </ThemeProvider>
  );
}
```
