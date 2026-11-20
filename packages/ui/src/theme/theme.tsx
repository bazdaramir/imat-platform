import { AnimatePresence, motion } from 'framer-motion';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';

/* Light / dark theme for Exam Abad.
 * - Light: warm paper + yellow→gold. Dark: warm near-black + gold. Tokens live in index.css.
 * - Default follows the OS (prefers-color-scheme) until the user picks one.
 * - Persistence is optional (storageKey); the choice is applied as <html data-theme="…">.
 * - Switching uses a circular reveal from the toggle (View Transitions API) when supported. */

export type Theme = 'light' | 'dark';
interface ThemeApi {
  theme: Theme;
  setTheme: (t: Theme, origin?: { x: number; y: number }) => void;
  toggle: (origin?: { x: number; y: number }) => void;
}
const Ctx = createContext<ThemeApi | null>(null);
export const useTheme = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside <ThemeProvider>');
  return v;
};

function readStored(key: string | null): Theme | null {
  if (!key) return null;
  try {
    const v = window.localStorage.getItem(key);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({
  children,
  defaultTheme,
  storageKey = 'ea-theme',
}: {
  children: ReactNode;
  defaultTheme?: Theme;
  storageKey?: string | null;
}) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = typeof window !== 'undefined' ? readStored(storageKey) : null;
    if (stored) return stored;
    if (defaultTheme) return defaultTheme;
    return typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // follow the OS while the user has not chosen
  useEffect(() => {
    if (readStored(storageKey)) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setThemeState(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [storageKey]);

  const setTheme = useCallback<ThemeApi['setTheme']>(
    (t, origin) => {
      if (storageKey) {
        try {
          window.localStorage.setItem(storageKey, t);
        } catch {
          /* storage unavailable */
        }
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      const apply = () => {
        document.documentElement.dataset.theme = t;
        setThemeState(t);
      };
      if (!doc.startViewTransition || reduce) {
        document.documentElement.classList.add('ea-theme-anim');
        apply();
        window.setTimeout(() => document.documentElement.classList.remove('ea-theme-anim'), 500);
        return;
      }
      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? 0;
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const vt = doc.startViewTransition(apply);
      vt.ready
        .then(() => {
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
            {
              duration: 650,
              easing: 'cubic-bezier(.16,1,.3,1)',
              pseudoElement: '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {});
    },
    [storageKey],
  );

  const toggle = useCallback<ThemeApi['toggle']>(
    (origin) => setTheme(theme === 'dark' ? 'light' : 'dark', origin),
    [setTheme, theme],
  );

  return <Ctx.Provider value={{ theme, setTheme, toggle }}>{children}</Ctx.Provider>;
}

/** Sun/moon switch. `tone="onDark"` for use on the always-dark hero tab. */
export function ThemeToggle({
  className = '',
  tone = 'auto',
}: {
  className?: string;
  tone?: 'auto' | 'onDark';
}) {
  const { theme, toggle } = useTheme();
  const isDark = theme === 'dark';
  const color =
    tone === 'onDark'
      ? 'border-white/20 text-[#F5EDD8] hover:bg-white/10'
      : 'border-fg/15 text-fg hover:bg-fg/5';
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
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
          {isDark ? (
            <Moon className="h-4 w-4" aria-hidden />
          ) : (
            <Sun className="h-4 w-4" aria-hidden />
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
