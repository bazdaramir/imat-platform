# Motion (UI animation)

All animation lives in **`packages/ui/src/motion.css`** (one file, shared by the candidate and admin apps). Change
`--ease-out`, `--motion-reveal` and `--motion-fast` at the top to change the feel everywhere.

| What                                                   | How to use it                                                                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Text and boxes rise in **as they scroll into view**    | `<Reveal delay={i * 90} variant="up｜left｜right｜scale｜fade">…</Reveal>` (`as="li"`, `as="h2"` …) |
| Entrance on page load (hero, header, sign-in card)     | classes `hero-in`, `header-in`, `scale-in`; stagger with `style={{ '--d': '160ms' }}`               |
| Every screen: its top-level blocks glide in one by one | automatic: the layouts wrap pages in `.page-enter`                                                  |
| Cards that lift on hover, icons that pop               | `lift` (+ `icon-pop` on an icon inside)                                                             |
| Buttons press down, tabs and FAQ answers ease          | built in (`Button`, sign-in tabs, `<details>`)                                                      |
| Drifting colour behind the hero                        | `blob-a` / `blob-b`                                                                                 |
| Loading placeholder                                    | `skeleton`                                                                                          |

Rules: movement uses only `transform` and `opacity` (cheap, no layout jumps), each effect is under a second,
and **everything is switched off for people whose system asks for reduced motion** (and `Reveal` shows its content
at once). The e2e suite runs with reduced motion for stable screenshots; `e2e/landing.spec.ts` has one test that
turns motion on and checks the scroll reveal.
