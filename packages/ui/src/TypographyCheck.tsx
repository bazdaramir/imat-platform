import { formatDateTime, formatNumber, formatPercent, formatScore } from '@imat/shared';
import { Card, PageHeader } from './components/primitives';
import { Bdi } from './components/Bdi';
import { t } from './i18n';

/**
 * Fixed sample content used by the bidi / digit acceptance tests (G2) and for visual QA.
 * The very first line MUST stay exactly "I am Mani." (Playwright measures its glyphs).
 */
export function TypographyCheck() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t('typography.title')}
        description="LTR layout, punctuation, digits and isolation of user-provided names."
      />
      <Card className="space-y-4 p-6 text-base leading-relaxed">
        <p data-testid="mani">I am Mani.</p>
        <p data-testid="punctuation">
          Hello, world! (Is the question mark on the right?) Yes: it is.
        </p>
        <p data-testid="numbers">
          Score {formatScore(42.7)} · {formatPercent(0.855)} · {formatNumber(1405)} candidates ·{' '}
          {formatDateTime('2026-11-14T04:30:00Z', 'Asia/Tehran')}
        </p>
        <p data-testid="formula">
          Formula placeholder: <span className="math">f(x) = x^2 + 5x</span> and{' '}
          <span className="math">2H2 + O2 → 2H2O</span>.
        </p>
        <p data-testid="mixed">
          Candidate <Bdi>مانی احمدی</Bdi> finished the exam. Next candidate:{' '}
          <Bdi>Giulia Bianchi</Bdi>.
        </p>
      </Card>
    </div>
  );
}
