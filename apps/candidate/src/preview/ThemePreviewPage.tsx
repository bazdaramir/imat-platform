import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Moon,
  Save,
  ShieldCheck,
  Sun,
  SunMoon,
  Timer,
} from 'lucide-react';
import { useDocumentTitle } from '@imat/ui';
import { cssVars, PALETTES, type Mode } from './palette';
import './preview.css';

const STORE = 'ea-theme'; // same key as the app's own Light / Dark toggle
const BRAND = 'Exam Abad';

const readMode = (): Mode => {
  try {
    const s = localStorage.getItem(STORE);
    if (s === 'light' || s === 'dark') return s;
  } catch {
    /* storage unavailable */
  }
  return typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
};

const TABS = [
  { id: 'exams', label: 'Exams', target: 'top' },
  { id: 'how', label: 'How It Works', target: 'exam-preview' },
  { id: 'features', label: 'Features', target: 'highlights' },
  { id: 'leaderboard', label: 'Leaderboard', target: 'highlights' },
] as const;

const QUESTIONS = [
  {
    q: 'Which organelle produces most of a eukaryotic cell’s ATP?',
    o: ['Golgi apparatus', 'Mitochondrion', 'Ribosome', 'Lysosome'],
  },
  {
    q: 'A 12 V battery is connected to a 4 Ω resistor. What current flows?',
    o: ['0.33 A', '3 A', '8 A', '48 A'],
  },
  {
    q: 'What is the pH of a 0.001 mol/L solution of the strong acid HCl?',
    o: ['1', '2', '3', '11'],
  },
  {
    q: 'A price rises by 20% and then falls by 20%. Compared with the original, the final price is…',
    o: ['the same', '4% lower', '4% higher', '20% lower'],
  },
] as const;

const FIRST_NUMBER = 3; // "Question 3 of 20"
const TOTAL = 20;

const pad = (n: number) => String(n).padStart(2, '0');

function Logo({ size = 30 }: { size?: number }) {
  return (
    <a href="#top" className="inline-flex items-center gap-2.5" aria-label={`${BRAND} home`}>
      <img
        src="/assets/logo.png"
        alt=""
        width={size}
        height={size}
        draggable={false}
        style={{ width: size, height: size }}
        className="select-none object-contain"
      />
      <span className="text-[1.05rem] font-bold tracking-tight">{BRAND}</span>
    </a>
  );
}

/** Light / Dark prototype page: theme, type, logo placement and a working mini exam, for client approval. */
export function ThemePreviewPage() {
  useDocumentTitle('Theme preview', BRAND);
  const [mode, setMode] = useState<Mode>(readMode);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('exams');
  const palette = useMemo(() => cssVars(PALETTES[mode]), [mode]);

  const toggle = useCallback(() => {
    setMode((m) => {
      const next = m === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(STORE, next);
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  // Follow the system setting until the visitor chooses.
  useEffect(() => {
    let chosen = false;
    try {
      chosen = !!localStorage.getItem(STORE);
    } catch {
      /* ignore */
    }
    if (chosen || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = (e: MediaQueryListEvent) => setMode(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  useEffect(() => {
    document.documentElement.style.colorScheme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', PALETTES[mode].bg);
    return () => {
      document.documentElement.style.colorScheme = '';
    };
  }, [mode]);

  const go = (t: (typeof TABS)[number]) => {
    setTab(t.id);
    document.getElementById(t.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className="xp min-h-screen"
      data-mode={mode}
      data-testid="xp"
      style={palette as CSSProperties}
      id="top"
    >
      {/* ───── Navigation ───── */}
      <header className="xp-header sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Logo />
          <nav aria-label="Main" className="mx-auto hidden h-16 items-end gap-7 md:flex">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="xp-tab"
                aria-current={tab === t.id}
                data-testid={`tab-${t.id}`}
                onClick={() => go(t)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            <button
              type="button"
              onClick={toggle}
              className="xp-btn xp-btn-ghost !px-2.5"
              aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={mode === 'dark'}
              data-testid="mode-toggle"
            >
              <span className="relative block h-5 w-5">
                <Sun
                  className="xp-sun-moon absolute inset-0 h-5 w-5"
                  style={{
                    opacity: mode === 'dark' ? 0 : 1,
                    transform: mode === 'dark' ? 'rotate(-90deg) scale(.5)' : 'none',
                  }}
                  aria-hidden
                />
                <Moon
                  className="xp-sun-moon absolute inset-0 h-5 w-5"
                  style={{
                    opacity: mode === 'dark' ? 1 : 0,
                    transform: mode === 'dark' ? 'none' : 'rotate(90deg) scale(.5)',
                  }}
                  aria-hidden
                />
              </span>
            </button>
            <Link to="/login" className="xp-btn xp-btn-ghost hidden sm:inline-flex">
              Sign In
            </Link>
            <a href="#exam-preview" className="xp-btn xp-btn-primary" onClick={() => setTab('how')}>
              <span className="hidden sm:inline">Start Demo Exam</span>
              <span className="sm:hidden">Demo</span>
            </a>
          </div>
        </div>
        {/* tabs on small screens */}
        <nav
          aria-label="Main (mobile)"
          className="mx-auto flex max-w-6xl gap-6 overflow-x-auto px-4 md:hidden"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="xp-tab shrink-0"
              aria-current={tab === t.id}
              onClick={() => go(t)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main>
        <Hero onSample={() => setTab('how')} />
        <ExamPreview />
        <Highlights />
      </main>

      {/* ───── Footer ───── */}
      <footer className="border-t" style={{ borderColor: 'var(--xp-border)' }}>
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
          <Logo size={24} />
          <nav aria-label="Footer" className="xp-muted flex flex-wrap gap-x-6 gap-y-2">
            {['Exams', 'Features', 'Privacy', 'Terms', 'Contact'].map((l) => (
              <a key={l} href="#top" className="hover:underline">
                {l}
              </a>
            ))}
          </nav>
          <p className="xp-muted">
            © {new Date().getFullYear()} {BRAND}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}

// ─────────────────────────── Hero ───────────────────────────

function Hero({ onSample }: { onSample: () => void }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const join = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    setNote(
      /^[A-Z0-9-]{6,12}$/.test(c)
        ? {
            ok: true,
            text: `Code ${c} looks good — in the real product you would enter the exam now.`,
          }
        : { ok: false, text: 'Enter a 6–12 character exam code, e.g. IMAT-2026.' },
    );
  };
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[46rem] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, var(--xp-tint), transparent)' }}
      />
      <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-16 text-center sm:pt-24">
        <span className="xp-chip">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Smart assessments, calmly delivered
        </span>
        <h1 className="mt-6 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-6xl">
          Exams that let people <span className="xp-gold-text">think clearly</span>.
        </h1>
        <p className="xp-muted mx-auto mt-5 max-w-2xl text-lg">
          Timed, auto-saved and instantly scored online exams — a focused interface for candidates
          and a precise breakdown for everyone who needs the results.
        </p>
        <div className="mx-auto mt-9 flex max-w-xl flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
          <a
            href="#exam-preview"
            className="xp-btn xp-btn-primary !px-6 !py-3 !text-base"
            onClick={onSample}
            data-testid="sample-cta"
          >
            Take a Sample Test <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
          <form onSubmit={join} className="flex flex-1 gap-2" aria-label="Join with an exam code">
            <input
              className="xp-input"
              placeholder="Enter Exam Code"
              aria-label="Exam code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={12}
              data-testid="code-input"
            />
            <button type="submit" className="xp-btn xp-btn-outline" data-testid="code-join">
              Join
            </button>
          </form>
        </div>
        <p
          role="status"
          aria-live="polite"
          className="mt-3 min-h-6 text-sm"
          style={{ color: note?.ok ? 'var(--xp-tint-text)' : 'var(--xp-text-2)' }}
          data-testid="code-note"
        >
          {note?.text}
        </p>
      </div>
    </section>
  );
}

// ─────────────────────────── Interactive exam ───────────────────────────

function ExamPreview() {
  const [index, setIndex] = useState(0); // 0..3 → question 3..6
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [left, setLeft] = useState(14 * 60 + 58);
  const q = QUESTIONS[index]!;
  const number = FIRST_NUMBER + index;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 15 * 60)), 1000);
    return () => clearInterval(id);
  }, []);

  const choose = (i: number) => setPicked((p) => ({ ...p, [index]: i }));
  const onKey = (e: React.KeyboardEvent) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 4) choose(n - 1);
    if (e.key === 'ArrowRight') setIndex((i) => Math.min(QUESTIONS.length - 1, i + 1));
    if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
  };

  return (
    <section id="exam-preview" className="xp-alt scroll-mt-20 py-14">
      <div className="mx-auto max-w-3xl px-4">
        <div className="mb-6 text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">The exam room, up close</h2>
          <p className="xp-muted mt-2">
            Click an answer, flag a question, move around — this is the real layout, in the theme
            you are looking at.
          </p>
        </div>

        <div
          className="xp-card overflow-hidden"
          ref={root}
          onKeyDown={onKey}
          data-testid="exam-card"
        >
          {/* top bar */}
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--xp-border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">Mock Exam 2 — Sciences & Reasoning</p>
                <p className="xp-muted text-sm tabular-nums" data-testid="counter">
                  Question {number} of {TOTAL}
                </p>
              </div>
              <div
                className="xp-chip !text-sm tabular-nums"
                aria-label="Time left"
                role="timer"
                data-testid="timer"
              >
                <Timer className="h-4 w-4" aria-hidden /> {pad(Math.floor(left / 60))}:
                {pad(left % 60)}
              </div>
            </div>
            <div
              className="xp-progress mt-4"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={TOTAL}
              aria-valuenow={number}
              aria-label="Exam progress"
            >
              <span style={{ width: `${(number / TOTAL) * 100}%` }} data-testid="progress" />
            </div>
          </div>

          {/* question */}
          <div className="px-5 py-6 sm:px-7">
            <p className="text-xs font-semibold uppercase tracking-wider xp-muted tabular-nums">
              Question {number}
            </p>
            <h3
              className="mt-2 text-lg font-semibold leading-snug sm:text-xl"
              data-testid="question"
            >
              {q.q}
            </h3>
            <div role="radiogroup" aria-label="Answers" className="mt-5 space-y-2.5">
              {q.o.map((text, i) => (
                <button
                  key={text}
                  type="button"
                  role="radio"
                  aria-checked={picked[index] === i}
                  className="xp-option"
                  onClick={() => choose(i)}
                  data-testid={`option-${'ABCD'[i]}`}
                >
                  <span className="xp-key">
                    {picked[index] === i ? <Check className="h-4 w-4" aria-hidden /> : 'ABCD'[i]}
                  </span>
                  <span className="flex-1">{text}</span>
                </button>
              ))}
            </div>
          </div>

          {/* actions */}
          <div
            className="flex flex-wrap items-center gap-2 border-t px-5 py-4"
            style={{ borderColor: 'var(--xp-border)' }}
          >
            <button
              type="button"
              className="xp-btn xp-btn-ghost"
              aria-pressed={!!flagged[index]}
              onClick={() => setFlagged((f) => ({ ...f, [index]: !f[index] }))}
              style={
                flagged[index]
                  ? { background: 'var(--xp-tint)', color: 'var(--xp-tint-text)' }
                  : undefined
              }
              data-testid="flag"
            >
              <Flag
                className="h-4 w-4"
                aria-hidden
                fill={flagged[index] ? 'currentColor' : 'none'}
              />{' '}
              {flagged[index] ? 'Flagged' : 'Flag for Review'}
            </button>
            <span className="flex-1" />
            <button
              type="button"
              className="xp-btn xp-btn-outline"
              disabled={index === 0}
              onClick={() => setIndex((i) => i - 1)}
              data-testid="prev"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
            </button>
            <button
              type="button"
              className="xp-btn xp-btn-primary"
              disabled={index === QUESTIONS.length - 1}
              onClick={() => setIndex((i) => i + 1)}
              data-testid="next"
            >
              Next Question <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
        <p className="xp-muted mt-3 text-center text-xs">
          Tip: press 1–4 to answer and ← → to move.
        </p>
      </div>
    </section>
  );
}

// ─────────────────────────── Highlights ───────────────────────────

const HIGHLIGHTS = [
  {
    icon: Timer,
    title: 'Timed & Proctored Flow',
    body: 'A server-kept clock, one question at a time and a calm, distraction-free room that keeps everyone on the same footing.',
  },
  {
    icon: BarChart3,
    title: 'Instant Score & Breakdown',
    body: 'Score, rank and percentile the moment results are released — by section and by topic, against the average.',
  },
  {
    icon: Save,
    title: 'Auto-Saved Progress',
    body: 'Every answer is saved as you go. A dropped connection or a closed tab never costs you your place.',
  },
  {
    icon: SunMoon,
    title: 'Eye-Friendly Light & Dark Modes',
    body: 'A warm white theme for daytime and an obsidian one for late sessions, both tuned for comfortable reading.',
  },
] as const;

function Highlights() {
  return (
    <section id="highlights" className="scroll-mt-20 py-16">
      <div className="mx-auto max-w-6xl px-4">
        <div className="mb-10 text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Built for the moments that matter
          </h2>
          <p className="xp-muted mx-auto mt-2 max-w-xl">
            Four things candidates and examiners notice first.
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {HIGHLIGHTS.map((h) => (
            <article key={h.title} className="xp-card xp-lift p-6">
              <span className="xp-icon">
                <h.icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="mt-4 font-semibold">{h.title}</h3>
              <p className="xp-muted mt-1.5 text-sm leading-relaxed">{h.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
