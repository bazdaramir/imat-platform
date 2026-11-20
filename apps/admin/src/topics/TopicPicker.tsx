import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { formatNumber } from '@imat/shared';
import { cn, t } from '@imat/ui';
import { topicPathNames, useTopicTree } from './hooks';

interface Props {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Adds a first row that clears the choice (e.g. "All topics" in a filter, "No topic" in a section). */
  emptyLabel?: string;
  /** Show the number of questions under each node. */
  showCounts?: boolean;
  /** Topics that cannot be chosen (e.g. the moved topic and everything below it). */
  disabledPrefix?: string;
  disabled?: boolean;
  placeholder?: string;
  'aria-label'?: string;
  'data-testid'?: string;
  className?: string;
}

/** Searchable tree select. Archived topics are hidden unless one is the current value. */
export function TopicPicker({
  value,
  onChange,
  emptyLabel,
  showCounts,
  disabledPrefix,
  disabled,
  placeholder,
  className,
  ...rest
}: Props) {
  const tree = useTopicTree({ keep: value });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();
  const testId = rest['data-testid'];

  useEffect(() => {
    if (!open) return;
    setQ('');
    search.current?.focus();
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return tree.flat;
    // Matches keep their ancestors so the position in the tree stays readable.
    const show = new Set<string>();
    for (const n of tree.flat) {
      if (n.name.toLowerCase().includes(needle)) for (const id of n.path.split('/')) show.add(id);
    }
    return tree.flat.filter((n) => show.has(n.id));
  }, [tree.flat, q]);

  const current = value ? tree.byId.get(value) : undefined;
  const label = current
    ? topicPathNames(tree.byId, current.id).join(' › ')
    : (emptyLabel ?? placeholder ?? t('topics.choose'));

  const choose = (id: string | null) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={
          typeof label === 'string' && label.startsWith(rest['aria-label'] ?? t('bank.topic'))
            ? label
            : `${rest['aria-label'] ?? t('bank.topic')}: ${typeof label === 'string' ? label : ''}`
        }
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-left text-sm text-ink',
          'hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-60',
          !current && !emptyLabel && 'text-ink-faint',
        )}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
      </button>
      {open ? (
        <div
          className="absolute z-30 mt-1 w-full min-w-64 rounded-xl border border-line bg-surface shadow-card"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="h-4 w-4 text-ink-faint" aria-hidden />
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('topics.search')}
              aria-label={t('topics.search')}
              data-testid={testId ? `${testId}-search` : undefined}
              className="h-10 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-72 overflow-auto py-1">
            {emptyLabel ? (
              <li role="option" aria-selected={value === null}>
                <button
                  type="button"
                  onClick={() => choose(null)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-ink-muted hover:bg-surface-sunken"
                >
                  <span className="w-4">
                    {value === null ? <Check className="h-4 w-4" /> : null}
                  </span>
                  {emptyLabel}
                </button>
              </li>
            ) : null}
            {rows.map((n) => {
              const blocked =
                !!disabledPrefix &&
                (n.path === disabledPrefix || n.path.startsWith(`${disabledPrefix}/`));
              return (
                <li key={n.id} role="option" aria-selected={n.id === value} aria-disabled={blocked}>
                  <button
                    type="button"
                    disabled={blocked}
                    data-testid="topic-option"
                    data-topic-name={n.name}
                    onClick={() => choose(n.id)}
                    style={{ paddingInlineStart: 12 + n.depth * 16 }}
                    className={cn(
                      'flex w-full items-center gap-2 py-1.5 pe-3 text-left text-sm hover:bg-surface-sunken disabled:opacity-40',
                      n.id === value && 'bg-brand-50 font-medium',
                      n.archived && 'italic text-ink-faint',
                    )}
                  >
                    <span className="w-4 shrink-0">
                      {n.id === value ? <Check className="h-4 w-4 text-brand-ink" /> : null}
                    </span>
                    <span className="truncate">{n.name}</span>
                    {n.archived ? (
                      <span className="text-xs text-ink-faint">({t('topics.archived')})</span>
                    ) : null}
                    {showCounts ? (
                      <span className="tabular ms-auto text-xs text-ink-faint">
                        {formatNumber(n.questionCount)}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {!rows.length ? (
              <li className="px-3 py-3 text-center text-sm text-ink-muted">{t('topics.none')}</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
