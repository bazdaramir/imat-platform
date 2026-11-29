import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import type { AdminAnswerSheetDto } from '@imat/shared';
import { RichContent } from '@imat/content/react';
import { api, ApiError, Badge, Button, Card, cn, Spinner, t, type MessageKey } from '@imat/ui';

const LETTERS = 'ABCDEFG';
const FILTERS = ['all', 'wrong', 'blank', 'correct'] as const;
const mediaUrl = (id: string) => `/api/v1/media/${id}`;

/** Question by question: what the candidate chose and what was right. Loaded only when asked for. */
export function AnswerSheet({ userId, examId }: { userId: string; examId: string }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const q = useQuery<AdminAnswerSheetDto, ApiError>({
    queryKey: ['answer-sheet', userId, examId],
    queryFn: () => api(`/admin/users/${userId}/results/${examId}/answers`),
    enabled: open,
  });
  const shown = (q.data?.questions ?? []).filter((x) => filter === 'all' || x.status === filter);
  return (
    <Card className="mt-4 p-6" data-testid="answer-sheet">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold text-ink">{t('users.results.answers')}</h2>
        {open ? (
          <div className="flex gap-1" role="group" aria-label={t('results.reviewFilter')}>
            {FILTERS.map((f) => (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? 'primary' : 'secondary'}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {t(`results.filter.${f}` as MessageKey)}
              </Button>
            ))}
          </div>
        ) : (
          <Button size="sm" onClick={() => setOpen(true)} data-testid="show-answers">
            {t('users.results.showAnswers')}
          </Button>
        )}
      </div>
      {open && q.isLoading ? <Spinner /> : null}
      {q.error ? <p className="mt-3 text-sm text-danger-ink">{q.error.message}</p> : null}
      <ol className="mt-4 space-y-4">
        {shown.map((x) => (
          <li key={x.number} className="rounded-xl border border-line p-4" data-testid="answer-row">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">
                {t('results.questionN', { n: x.number })}
              </span>
              <span className="text-sm text-ink-muted">{x.section}</span>
              <Badge
                tone={
                  x.status === 'correct' ? 'success' : x.status === 'wrong' ? 'danger' : 'neutral'
                }
              >
                {t(`results.status.${x.status}` as MessageKey)}
              </Badge>
            </div>
            <RichContent doc={x.stem} mediaUrl={mediaUrl} />
            <ul className="mt-3 space-y-1.5" dir="ltr">
              {x.options.map((o, i) => {
                const chosen = o.id === x.chosenOptionId;
                const right = o.id === x.correctOptionId;
                return (
                  <li
                    key={o.id}
                    className={cn(
                      'flex items-start gap-2 rounded-lg border px-3 py-1.5',
                      right ? 'border-success bg-success/10' : 'border-line',
                      chosen && !right && 'border-danger bg-danger/10',
                    )}
                  >
                    <span className="font-semibold">{LETTERS[i]}</span>
                    <div className="min-w-0 flex-1">
                      <RichContent doc={o.body} mediaUrl={mediaUrl} inline />
                    </div>
                    {chosen ? (
                      <span className="whitespace-nowrap text-xs font-semibold text-ink">
                        {t('users.results.chosen')}
                      </span>
                    ) : null}
                    {right ? (
                      <Check
                        className="h-4 w-4 text-success-ink"
                        aria-label={t('results.correctAnswer')}
                      />
                    ) : chosen ? (
                      <X className="h-4 w-4 text-danger-ink" aria-label={t('results.wrong')} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </Card>
  );
}
