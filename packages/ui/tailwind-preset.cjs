/**
 * Shared Tailwind preset. All brand colors are CSS variables (see src/styles.css) so the
 * client's visual identity can be dropped in by editing ONE file (src/theme.css) — no rebuild of
 * component code needed.
 */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: v('brand-50'),
          100: v('brand-100'),
          200: v('brand-200'),
          300: v('brand-300'),
          400: v('brand-400'),
          500: v('brand-500'),
          600: v('brand-600'),
          700: v('brand-700'),
          900: v('brand-900'),
          ink: v('brand-ink'),
          on: v('on-brand'),
          deep: v('brand-deep'),
          DEFAULT: v('brand-600'),
        },
        'on-brand': v('on-brand'),
        hero: { from: v('hero-from'), to: v('hero-to') },
        accent: {
          100: v('accent-100'),
          500: v('accent-500'),
          700: v('accent-700'),
          DEFAULT: v('c-accent'),
          strong: v('c-accent-strong'),
          fg: v('c-accent-fg'),
        },
        bg: { DEFAULT: v('c-bg'), 2: v('c-bg-2') },
        fg: v('c-fg'),
        ok: v('c-ok'),
        bad: v('c-bad'),
        surface: { DEFAULT: v('surface'), muted: v('surface-muted'), sunken: v('surface-sunken') },
        ink: { DEFAULT: v('ink'), muted: v('ink-muted'), faint: v('ink-faint') },
        line: v('line'),
        success: { DEFAULT: v('success'), ink: v('success-ink') },
        warning: { DEFAULT: v('warning'), ink: v('warning-ink') },
        danger: { DEFAULT: v('danger'), ink: v('danger-ink') },
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          'Inter',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem' },
      boxShadow: {
        card: '0 1px 2px rgb(15 23 42 / 0.06), 0 1px 3px rgb(15 23 42 / 0.08)',
        pop: '0 10px 30px -10px rgb(15 23 42 / 0.35)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: { 'fade-in': 'fade-in 160ms ease-out' },
    },
  },
};
