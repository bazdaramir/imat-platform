import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  utcToZonedWallTime,
  zonedWallTimeToUtc,
  formatWindow,
  type ExamDetailDto,
} from '@imat/shared';
import { api, ApiError, Button, Card, Field, Input, t, useMe } from '@imat/ui';
import { ExamStatusBadge } from './common';

export function MakeupTab({ exam }: { exam: ExamDetailDto }) {
  const navigate = useNavigate();
  const me = useMe();
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const tz = exam.displayTz;
  const [start, setStart] = useState(utcToZonedWallTime(exam.windowEnd, tz));
  const [end, setEnd] = useState(
    utcToZonedWallTime(new Date(new Date(exam.windowEnd).getTime() + 7 * 24 * 3600_000), tz),
  );
  const create = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () =>
      api<ExamDetailDto>(`/admin/exams/${exam.id}/makeups`, {
        method: 'POST',
        body: {
          windowStart: zonedWallTimeToUtc(start, tz).toISOString(),
          windowEnd: zonedWallTimeToUtc(end, tz).toISOString(),
        },
      }),
    onSuccess: (m) => navigate(`/exams/${m.id}`),
  });

  if (exam.kind === 'MAKEUP') {
    return (
      <Card className="space-y-2 p-5 text-sm">
        <p className="text-ink-muted">{t('exams.makeup.isMakeup')}</p>
        {exam.parent ? (
          <p>
            {t('exams.makeup.of')}{' '}
            <Link
              to={`/exams/${exam.parent.id}`}
              className="font-medium text-brand-ink hover:text-brand-ink"
            >
              {exam.parent.title}
            </Link>
          </p>
        ) : null}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        {exam.makeups.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-muted">{t('exams.makeup.none')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {exam.makeups.map((m) => (
              <li key={m.id}>
                <Link
                  to={`/exams/${m.id}`}
                  className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-muted"
                  data-testid="makeup-row"
                >
                  <span className="font-medium text-ink">{m.title}</span>
                  <span className="tabular text-sm text-ink-muted">
                    {formatWindow(m.windowStart, m.windowEnd, m.displayTz)}
                  </span>
                  <span className="ml-auto">
                    <ExamStatusBadge status={m.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {isSuper ? (
        <Card className="space-y-4 p-5">
          <div>
            <p className="font-semibold text-ink">{t('exams.makeup.create')}</p>
            <p className="text-sm text-ink-muted">{t('exams.makeup.createHint')}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('exams.settings.windowStart')}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              )}
            </Field>
            <Field label={t('exams.settings.windowEnd')}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              )}
            </Field>
          </div>
          {create.error ? <p className="text-sm text-danger-ink">{create.error.message}</p> : null}
          <Button
            loading={create.isPending}
            onClick={() => create.mutate()}
            data-testid="create-makeup"
          >
            {t('exams.makeup.create')}
          </Button>
        </Card>
      ) : null}
    </div>
  );
}
