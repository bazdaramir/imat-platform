# Front page and single sign-in

## What was built

- **Front page at `/`** for visitors who are not signed in (`apps/candidate/src/pages/LandingPage.tsx`): header
  with _Sign in_ and _Create an account_, a hero with **the site's sign-in box**, how it works (3 steps), what
  candidates get, **plans straight from the registration settings** (euro prices, up to 6; replaced by a short note when
  registration is closed or the site is the international one), questions, and a footer with Terms and Privacy.
  The "studying from abroad / in Iran" link to the other server sits under the sign-in box.
- **One sign-in for everyone.** The same `SignInForm` (in `@imat/ui`) is used on the front page and on `/login`.
  Candidates go to the exam section, staff to `/admin/`; a `?next=` destination is honoured only inside the
  user's own section. `/admin/login` still hands over to `/login`.
- **Signed-in users never see the front page**: `/` is My Exams for candidates and a redirect to the admin area for staff.
  **Signing out** returns to the front page.
- Page copy is English only, LTR, Latin digits, no third-party requests (checked by the crawl test). It makes no claims the system
  does not back up (no invented statistics).

## Two entrances in the one sign-in

The sign-in form (front page and `/login`) has a **Candidate / Admin** switch. The chosen entrance is sent to the server (`app`), which turns an account of the other kind away with a clear message. "Create an account" shows on the candidate entrance only. `/login?as=admin` (or any `next` inside `/admin`) opens the admin entrance first; `/admin/login` hands over to it.

## Fix found on the way

`useMe` now has `retryOnMount: false`: a 401 means "signed out", and another component mounting must not restart
that request (it made gate and page flip between spinner and content forever).

## Tests

`e2e/landing.spec.ts` (sign in from the front page as candidate and as staff, wrong password, sign out, sign-up and
privacy links, protected pages still go to `/login`), `e2e/responsive.spec.ts` (screenshots at 375/768/1440, no
horizontal scroll), `e2e/auth.spec.ts`, `e2e/crawl.spec.ts` (`/` is signed-out in that crawl).

## Not done

- No "forgot password" self-service: the FAQ says to ask the exam team (Super Admins can issue a temporary password).
- The mascot slot on the sign-in card stays empty until the client supplies artwork (`public/assets/mascot/login.svg`).
- Wording, colours and the brand name are placeholders until the client's identity arrives (`theme.css`).
