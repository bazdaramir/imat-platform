import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareWarning } from 'lucide-react';
import { formatDateTime, type ProblemReportDto } from '@imat/shared';
import { api, ApiError, Badge, Button, Field, Input, Modal, t, Textarea, useToast } from '@imat/ui';
import type { MessageKey } from '@imat/ui';

const KEY = ['candidate', 'reports'];
const TZ = 'Asia/Tehran';

export function useMyReports() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api<{ items: ProblemReportDto[] }>('/me/reports'),
  });
}

/** "Report a problem" for one finished exam: question number and message, plus the earlier reports and answers. */
export function ReportProblemButton({ examId, title }: { examId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [message, setMessage] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const mine = useMyReports();
  const here = (mine.data?.items ?? []).filter((r) => r.examId === examId);
  const answered = here.filter((r) => r.status === 'ANSWERED').length;
  const send = useMutation<ProblemReportDto, ApiError>({
    mutationFn: () =>
      api(`/me/exams/${examId}/reports`, {
        method: 'POST',
        body: { questionNumber: Number(question), message },
      }),
    onSuccess: () => {
      setQuestion('');
      setMessage('');
      toast.success(t('report.problem.sent'));
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<MessageSquareWarning className="h-4 w-4" />}
        onClick={() => setOpen(true)}
        data-testid="report-problem"
      >
        {t('report.problem.button')}
        {answered ? <Badge tone="success">{answered}</Badge> : null}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${t('report.problem.button')}: ${title}`}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          <Field
            label={t('report.problem.question')}
            error={send.error?.fieldError('questionNumber')}
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={500}
                inputMode="numeric"
                dir="ltr"
                className="w-32"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                data-testid="problem-question"
              />
            )}
          </Field>
          <Field label={t('report.problem.message')} error={send.error?.fieldError('message')}>
            {(id) => (
              <Textarea
                id={id}
                rows={4}
                maxLength={2000}
                dir="auto"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                data-testid="problem-message"
              />
            )}
          </Field>
          {send.error && !send.error.issues.length ? (
            <p role="alert" className="text-sm text-danger-ink">
              {send.error.message}
            </p>
          ) : null}
          <Button
            type="submit"
            loading={send.isPending}
            disabled={!question || message.trim().length < 3}
            data-testid="problem-send"
          >
            {t('report.problem.send')}
          </Button>
        </form>
        {here.length ? (
          <ul className="mt-5 space-y-3 border-t border-line pt-4" data-testid="my-reports">
            {here.map((r) => (
              <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">
                    {t('results.questionN', { n: r.questionNumber })}
                  </span>
                  <Badge tone={r.status === 'ANSWERED' ? 'success' : 'neutral'}>
                    {t(`report.problem.status.${r.status}` as MessageKey)}
                  </Badge>
                  <span className="tabular text-xs text-ink-faint">
                    {formatDateTime(r.createdAt, TZ)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-line text-ink" dir="auto">
                  {r.message}
                </p>
                {r.reply ? (
                  <p
                    className="mt-2 whitespace-pre-line rounded-md bg-surface-muted p-2 text-ink"
                    dir="auto"
                  >
                    <b>{t('report.problem.reply')}:</b> {r.reply}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Modal>
    </>
  );
}
