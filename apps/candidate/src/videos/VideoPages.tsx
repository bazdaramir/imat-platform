import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, PlayCircle, ShieldCheck } from 'lucide-react';
import type { VideoListItemDto } from '@imat/shared';
import {
  api,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  VideoPlayer,
} from '@imat/ui';

export function VideosPage() {
  useDocumentTitle(t('video.title'), t('app.candidateDocTitle'));
  const q = useQuery({
    queryKey: ['candidate', 'videos'],
    queryFn: () => api<VideoListItemDto[]>('/me/videos'),
  });
  return (
    <>
      <PageHeader title={t('video.title')} description={t('video.description')} />
      {q.isLoading ? (
        <Spinner />
      ) : !q.data?.length ? (
        <Card>
          <EmptyState title={t('video.empty')} body={t('video.emptyBody')} mascot="empty" />
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="video-list">
          {q.data.map((v) => (
            <li key={v.id}>
              <Link
                to={`/videos/${v.id}`}
                data-testid="video-card"
                className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 shadow-card hover:border-brand-300"
              >
                <PlayCircle className="mt-0.5 h-8 w-8 shrink-0 text-brand-ink" aria-hidden />
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{v.title}</p>
                  {v.examTitle ? (
                    <p className="text-sm text-ink-muted">
                      {t('video.forExam', { title: v.examTitle })}
                    </p>
                  ) : null}
                  {v.durationS ? (
                    <p className="tabular text-xs text-ink-faint">
                      {t('video.minutes', { n: Math.max(1, Math.round(v.durationS / 60)) })}
                    </p>
                  ) : null}
                  {v.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{v.description}</p>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function VideoWatchPage() {
  const { id = '' } = useParams();
  const q = useQuery({
    queryKey: ['candidate', 'videos'],
    queryFn: () => api<VideoListItemDto[]>('/me/videos'),
  });
  const v = q.data?.find((x) => x.id === id);
  useDocumentTitle(v?.title ?? t('video.title'), t('app.candidateDocTitle'));
  return (
    <>
      <Link
        to="/videos"
        className="mb-4 inline-flex items-center gap-1 text-sm text-brand-ink hover:text-brand-ink"
      >
        <ChevronLeft className="h-4 w-4" /> {t('video.title')}
      </Link>
      {q.isLoading ? (
        <Spinner />
      ) : !v ? (
        <p className="text-danger-ink">{t('video.notAvailable')}</p>
      ) : (
        <div className="space-y-4">
          <PageHeader title={v.title} description={v.description ?? undefined} />
          <VideoPlayer videoId={v.id} />
          <p className="flex items-start gap-2 text-sm text-ink-muted" data-testid="video-notice">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              {t('video.notice')} {t('video.noticePhone')}
            </span>
          </p>
        </div>
      )}
    </>
  );
}
