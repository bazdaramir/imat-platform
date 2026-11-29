import { formatNumber, formatScore, type ReportTableRowDto, type StatusLevel } from '@imat/shared';
import { t, type MessageKey } from '../i18n';
import { cn } from '../cn';
import { Badge } from './primitives';

const TONE: Record<StatusLevel, 'danger' | 'warning' | 'brand' | 'success'> = {
  WEAK: 'danger',
  FAIR: 'warning',
  GOOD: 'brand',
  EXCELLENT: 'success',
};

const num = (v: number | null, digits = 2) => (v === null ? '–' : formatNumber(v, digits));

/**
 * The per-subject table of the report card (CR-03 §6.2): your performance, your answers, the other participants and
 * the IMAT points. Numbers stay left-to-right with Latin digits; on a phone the table scrolls sideways and the
 * subject column stays put.
 */
export function ReportTable({ rows }: { rows: ReportTableRowDto[] }) {
  const groups: { label: MessageKey; columns: MessageKey[] }[] = [
    {
      label: 'report.group.you',
      columns: [
        'report.weight',
        'report.percent',
        'report.outOf20',
        'report.rank',
        'report.standing',
        'report.status',
      ],
    },
    {
      label: 'report.group.answers',
      columns: ['report.questions', 'results.correct', 'results.wrong', 'results.blank'],
    },
    {
      label: 'report.group.others',
      columns: ['report.lowest', 'report.highest', 'report.average'],
    },
  ];
  const sticky = 'sticky left-0 z-10 bg-surface print:static';
  return (
    <div className="overflow-x-auto" dir="ltr" data-testid="report-table">
      <table className="w-full min-w-[64rem] border-collapse text-sm print:min-w-0 print:text-[10px]">
        <thead className="text-ink-muted">
          <tr>
            <th rowSpan={2} className={cn(sticky, 'border-b border-line px-3 py-2 text-left')}>
              {t('results.subject')}
            </th>
            {groups.map((g) => (
              <th
                key={g.label}
                colSpan={g.columns.length}
                className="border-b border-l border-line px-2 py-1.5 text-center text-xs font-semibold uppercase tracking-wide"
              >
                {t(g.label)}
              </th>
            ))}
            <th rowSpan={2} className="border-b border-l border-line px-2 py-2 text-right">
              {t('report.imatPoints')}
            </th>
          </tr>
          <tr>
            {groups.flatMap((g) =>
              g.columns.map((c, i) => (
                <th
                  key={g.label + c}
                  className={cn(
                    'border-b border-line px-2 py-1.5 text-right text-xs font-medium',
                    i === 0 && 'border-l',
                  )}
                >
                  {t(c)}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody className="tabular">
          {rows.map((r) => {
            const total = r.sectionId === null;
            const cell = (v: string, first = false, strong = false) => (
              <td
                className={cn(
                  'whitespace-nowrap px-2 py-2 text-right',
                  first && 'border-l border-line',
                  strong && 'font-semibold text-ink',
                )}
              >
                {v}
              </td>
            );
            return (
              <tr
                key={r.sectionId ?? 'total'}
                className={cn('border-b border-line last:border-0', total && 'font-semibold')}
                data-testid={total ? 'report-total' : 'report-row'}
              >
                <th scope="row" className={cn(sticky, 'px-3 py-2 text-left font-medium text-ink')}>
                  {total ? t('report.total') : r.title}
                </th>
                {cell(r.weight === null ? '–' : formatScore(r.weight), true)}
                {cell(`${num(r.percent)}%`, false, true)}
                {cell(num(r.outOf20))}
                {cell(r.rank === null ? '–' : String(r.rank))}
                {cell(r.standing === null ? '–' : String(r.standing))}
                <td className="px-2 py-2 text-right">
                  <Badge tone={TONE[r.status]}>{t(`report.level.${r.status}` as MessageKey)}</Badge>
                </td>
                {cell(String(r.questions), true)}
                {cell(String(r.correct))}
                {cell(String(r.wrong))}
                {cell(String(r.blank))}
                {cell(`${num(r.others.lowest)}%`, true)}
                {cell(`${num(r.others.highest)}%`)}
                {cell(`${num(r.others.average)}%`)}
                {cell(formatScore(r.imatPoints), true, true)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
