import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { t } from '../i18n';
import { Button } from './primitives';

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Fallback for non-secure contexts.
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={copy}
      icon={done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
    >
      {done ? t('common.copied') : (label ?? t('common.copy'))}
    </Button>
  );
}

/** Shows a one-time secret (generated password) with a copy button. */
export function SecretReveal({ value, note }: { value: string; note: string }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">{note}</p>
      <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-sunken p-3">
        <code
          className="flex-1 select-all font-mono text-base tracking-wide text-ink"
          dir="ltr"
          data-testid="secret-value"
        >
          {value}
        </code>
        <CopyButton value={value} />
      </div>
    </div>
  );
}
