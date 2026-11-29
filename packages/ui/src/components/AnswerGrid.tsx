import { useState, type ReactNode } from 'react';
import type { AnswerGridDto } from '@imat/shared';
import { t } from '../i18n';
import { cn } from '../cn';
import { Checkbox } from './primitives';

const LETTERS = 'ABCDEFG';

/**
 * The answer sheet as a picture (CR-03 §6.3): every question with its option boxes. The chosen box is filled; with
 * "show correct answers" on, the right one is outlined in green and a wrong choice turns red. A blank row stays empty.
 */
export function AnswerGrid({
  grid,
  questionLink,
}: {
  grid: Pick<AnswerGridDto, 'keyAvailable' | 'questions'>;
  /** Makes the question number a link (to its review); omit for plain numbers. */
  questionLink?: (n: number, children: ReactNode) => ReactNode;
}) {
  const [showKey, setShowKey] = useState(true);
  const key = grid.keyAvailable && showKey;
  return (
    <div data-testid="answer-grid">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted">
        {grid.keyAvailable ? (
          <div className="mr-auto print:hidden">
            <Checkbox
              label={t('report.showCorrect')}
              checked={showKey}
              onChange={(e) => setShowKey(e.target.checked)}
              data-testid="show-correct"
            />
          </div>
        ) : (
          <p className="mr-auto">{t('report.keyLater')}</p>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-ink bg-ink" /> {t('report.yourChoice')}
        </span>
        {key ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border-2 border-success" />{' '}
              {t('results.correctAnswer')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-danger bg-danger" />{' '}
              {t('results.wrong')}
            </span>
          </>
        ) : null}
      </div>
      <ol
        dir="ltr"
        className="columns-1 gap-x-8 sm:columns-2 lg:columns-3 print:columns-4"
        aria-label={t('report.answerSheet')}
      >
        {grid.questions.map((q) => {
          const answered = q.chosen === null ? t('results.blank') : LETTERS[q.chosen];
          const right =
            key && q.correct !== null
              ? `, ${t('results.correctAnswer')} ${LETTERS[q.correct]}`
              : '';
          const number = <span className="tabular font-semibold">{q.number}</span>;
          return (
            <li
              key={q.number}
              className="flex break-inside-avoid items-center gap-2 py-0.5"
              data-testid="grid-row"
            >
              <span className="w-8 text-right text-sm text-ink">
                {questionLink ? questionLink(q.number, number) : number}
              </span>
              <span
                role="img"
                aria-label={`${t('results.questionN', { n: q.number })}: ${answered}${right}`}
                className="flex gap-1"
              >
                {Array.from({ length: q.options }, (_, i) => {
                  const chosen = q.chosen === i;
                  const correct = key && q.correct === i;
                  const wrong = key && chosen && q.correct !== i;
                  return (
                    <span
                      key={i}
                      aria-hidden
                      data-chosen={chosen || undefined}
                      data-correct={correct || undefined}
                      className={cn(
                        'flex h-6 w-6 items-center justify-center rounded border text-[11px] font-semibold',
                        // exactly one look per box: two background classes would fight in the stylesheet
                        wrong
                          ? 'border-danger bg-danger text-white'
                          : correct
                            ? cn(
                                'border-2 border-success',
                                chosen ? 'bg-success text-white' : 'text-success-ink',
                              )
                            : chosen
                              ? 'border-ink bg-ink text-surface'
                              : 'border-line text-ink-faint',
                      )}
                    >
                      {LETTERS[i]}
                    </span>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
