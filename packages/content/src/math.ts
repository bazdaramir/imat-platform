import katex from 'katex';
// Registers \ce and \pu on the same katex instance (chemistry, A5).
import 'katex/contrib/mhchem';

/** KaTeX options decided in §3.1. `trust: false` disables \href, \url, \includegraphics, \htmlClass… */
export const KATEX_OPTIONS = {
  trust: false,
  strict: 'warn',
  maxExpand: 1000,
  maxSize: 10,
  throwOnError: false,
  output: 'html',
} as const;

const cache = new Map<string, string>();
const MAX_CACHE = 2000;

/**
 * LaTeX → KaTeX HTML. Never throws: invalid input renders as a red error span (KaTeX).
 * Output is wrapped by callers in a `dir="ltr"` isolate (§3.5).
 */
export function renderMath(latex: string, displayMode = false): string {
  const key = `${displayMode ? 'D' : 'I'}${latex}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let html: string;
  try {
    html = katex.renderToString(latex, { ...KATEX_OPTIONS, displayMode });
  } catch {
    html = `<span class="math-error">${escapeHtml(latex)}</span>`;
  }
  if (cache.size >= MAX_CACHE) cache.clear();
  cache.set(key, html);
  return html;
}

/** Returns an error message if the LaTeX does not parse, else null (used by the editor preview). */
export function mathError(latex: string): string | null {
  try {
    katex.renderToString(latex, { ...KATEX_OPTIONS, throwOnError: true, strict: 'ignore' });
    return null;
  } catch (e) {
    return (e as Error).message.replace(/^KaTeX parse error: /, '');
  }
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
