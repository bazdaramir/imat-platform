import { useQuery } from '@tanstack/react-query';
import {
  api,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  type MessageKey,
} from '@imat/ui';

function Placeholder({
  path,
  title,
  empty,
  emptyBody,
  mascot,
}: {
  path: string;
  title: MessageKey;
  empty: MessageKey;
  emptyBody: MessageKey;
  mascot: 'empty' | 'results';
}) {
  useDocumentTitle(t(title), t('app.candidateTitle'));
  // Real endpoints (candidate-only) — filled by Stage 3 (exams) and Stage 5 (results/archive).
  const q = useQuery({
    queryKey: ['candidate', path],
    queryFn: () => api<{ items: unknown[] }>(`/me/${path}`),
  });
  return (
    <>
      <PageHeader title={t(title)} />
      <Card>
        {q.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : (
          <EmptyState mascot={mascot} title={t(empty)} body={t(emptyBody)} />
        )}
      </Card>
    </>
  );
}

export const MyExamsPage = () => (
  <Placeholder
    path="exams"
    title="nav.myExams"
    empty="candidate.myExamsEmpty"
    emptyBody="candidate.myExamsEmptyBody"
    mascot="empty"
  />
);
export const ResultsPage = () => (
  <Placeholder
    path="results"
    title="nav.results"
    empty="candidate.resultsEmpty"
    emptyBody="candidate.resultsEmptyBody"
    mascot="results"
  />
);
export const ArchivePage = () => (
  <Placeholder
    path="archive"
    title="nav.archive"
    empty="candidate.archiveEmpty"
    emptyBody="candidate.archiveEmptyBody"
    mascot="empty"
  />
);
