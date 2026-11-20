import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { mathError, renderMath } from '@imat/content';
import { Button, cn, Modal, t } from '@imat/ui';
import { setupMathLive } from './mathlive';

type Tab = 'visual' | 'latex';

/** Quick inserts for the raw tab — chemistry (mhchem) is LaTeX-only, MathLive cannot edit \ce. */
const SNIPPETS: { label: string; latex: string }[] = [
  { label: 'x²', latex: 'x^{2}' },
  { label: 'a/b', latex: '\\frac{a}{b}' },
  { label: '√x', latex: '\\sqrt{x}' },
  { label: 'Σ', latex: '\\sum_{i=1}^{n}' },
  { label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx' },
  { label: 'vector', latex: '\\vec{F}' },
  { label: 'units', latex: '\\pu{9.81 m/s^2}' },
  { label: 'H₂O', latex: '\\ce{H2O}' },
  { label: 'reaction', latex: '\\ce{2H2 + O2 -> 2H2O}' },
  { label: 'equilibrium', latex: '\\ce{N2 + 3H2 <=> 2NH3}' },
  { label: 'ion', latex: '\\ce{SO4^2-}' },
];

/**
 * Word-like formula editor (A5): "Visual" = MathLive with virtual keyboard, "LaTeX" = raw source.
 * Both edit the same LaTeX string; the KaTeX preview is what candidates will see.
 */
export function MathDialog({
  open,
  initialLatex,
  initialDisplay,
  onSave,
  onClose,
}: {
  open: boolean;
  initialLatex: string;
  initialDisplay: boolean;
  onSave: (latex: string, display: boolean) => void;
  onClose: () => void;
}) {
  const [latex, setLatex] = useState(initialLatex);
  const [display, setDisplay] = useState(initialDisplay);
  const [tab, setTab] = useState<Tab>(/\\(ce|pu)\{/.test(initialLatex) ? 'latex' : 'visual');
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<InstanceType<ReturnType<typeof setupMathLive>> | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex);
    setDisplay(initialDisplay);
    setTab(/\\(ce|pu)\{/.test(initialLatex) ? 'latex' : 'visual');
  }, [open, initialLatex, initialDisplay]);

  // Mount the MathLive field once per open.
  useEffect(() => {
    if (!open || !host.current) return;
    const MathfieldElement = setupMathLive();
    const mf = new MathfieldElement();
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.smartFence = true;
    mf.value = initialLatex;
    mf.setAttribute('aria-label', 'Formula');
    mf.dataset.testid = 'mathfield';
    mf.className = 'block w-full rounded-lg border border-line bg-surface px-3 py-2 text-xl';
    const onInput = () => setLatex(mf.value);
    mf.addEventListener('input', onInput);
    host.current.appendChild(mf);
    field.current = mf;
    if (!/\\(ce|pu)\{/.test(initialLatex)) setTimeout(() => mf.focus(), 50);
    return () => {
      mf.removeEventListener('input', onInput);
      window.mathVirtualKeyboard?.hide();
      mf.remove();
      field.current = null;
    };
  }, [open, initialLatex]);

  // Keep the visual field in sync with edits made in the raw tab.
  useEffect(() => {
    const mf = field.current;
    if (mf && mf.value !== latex && tab === 'latex') mf.value = latex;
  }, [latex, tab]);

  const preview = useMemo(() => (latex.trim() ? renderMath(latex, display) : ''), [latex, display]);
  const error = useMemo(() => (latex.trim() ? mathError(latex) : null), [latex]);

  const insertSnippet = (s: string) => {
    const ta = textarea.current;
    if (tab !== 'latex' || !ta) {
      setTab('latex');
      setLatex((l) => (l ? `${l} ${s}` : s));
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const next = latex.slice(0, start) + s + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + s.length, start + s.length);
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('editor.formula')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!latex.trim()}
            onClick={() => onSave(latex.trim(), display)}
            data-testid="math-save"
          >
            {t('editor.insertFormula')}
          </Button>
        </>
      }
    >
      <div className="space-y-4" dir="ltr">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-line p-0.5" role="tablist">
            {(['visual', 'latex'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium',
                  tab === k ? 'bg-brand-600 text-on-brand' : 'text-ink-muted hover:text-ink',
                )}
              >
                {k === 'visual' ? t('editor.visual') : t('editor.rawLatex')}
              </button>
            ))}
          </div>
          <label className="ml-auto inline-flex items-center gap-2 text-sm text-ink-muted">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={display}
              onChange={(e) => setDisplay(e.target.checked)}
            />
            {t('editor.displayMode')}
          </label>
        </div>

        <div className={tab === 'visual' ? 'space-y-2' : 'hidden'}>
          <div ref={host} />
          <Button
            variant="ghost"
            size="sm"
            icon={<Keyboard className="h-4 w-4" />}
            onClick={() => {
              field.current?.focus();
              window.mathVirtualKeyboard?.show();
            }}
          >
            {t('editor.keyboard')}
          </Button>
        </div>

        <div className={tab === 'latex' ? 'block' : 'hidden'}>
          <textarea
            ref={textarea}
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            dir="ltr"
            spellCheck={false}
            data-testid="latex-input"
            aria-label="LaTeX"
            className="block min-h-[96px] w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            placeholder="e.g. f(x) = x^2 + 5x   or   \ce{2H2 + O2 -> 2H2O}"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SNIPPETS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => insertSnippet(s.latex)}
              className="rounded-md border border-line px-2 py-1 text-xs text-ink-muted hover:border-brand-200 hover:text-ink"
            >
              {s.label}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
            {t('editor.preview')}
          </p>
          <div
            className="min-h-[56px] overflow-x-auto rounded-lg border border-dashed border-line bg-surface-muted px-4 py-3 text-lg"
            dir="ltr"
            data-testid="math-preview"
            // KaTeX output (trust:false) — same renderer candidates see.
            dangerouslySetInnerHTML={{ __html: preview }}
          />
          {error ? (
            <p className="mt-1 text-xs text-danger-ink" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
