import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, ImageIcon, MessageSquareText, Plus, Search, Settings2 } from 'lucide-react';
import { formatDateTime, type Paginated, type QuestionListItemDto } from '@imat/shared';
import { RichContent } from '@imat/content/react';
import {
  api,
  Badge,
  Bdi,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  qs,
  Select,
  Spinner,
  t,
  useDebounced,
  useDocumentTitle,
  usePublicConfig,
  type MessageKey,
} from '@imat/ui';
import { TopicPicker } from '../topics/TopicPicker';
import { mediaUrl, sourceLabel, useQuestionTags, useSources } from './hooks';

export function QuestionBankPage() {
  useDocumentTitle(t('nav.questionBank'), t('app.adminTitle'));
  const navigate = useNavigate();
  const cfg = usePublicConfig();
  const tz = cfg.data?.defaultTimeZone ?? 'Asia/Tehran';
  const sources = useSources();
  const tags = useQuestionTags();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q, 300);
  const get = (k: string) => params.get(k) ?? '';
  const page = Number(params.get('page') ?? 1);

  const set = (patch: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const query = useMemo(
    () => ({
      q: dq,
      page,
      pageSize: 20,
      topicId: get('topicId'),
      sourceExamId: get('sourceExamId'),
      tag: get('tag'),
      status: get('status'),
      hasImage: get('hasImage'),
      hasExplanation: get('hasExplanation'),
      from: get('from') ? new Date(`${get('from')}T00:00:00`).toISOString() : '',
      to: get('to') ? new Date(`${get('to')}T23:59:59.999`).toISOString() : '',
      sort: get('sort') || 'updatedAt',
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dq, page, params],
  );
  const list = useQuery({
    queryKey: ['questions', query],
    queryFn: () => api<Paginated<QuestionListItemDto>>(`/admin/questions${qs(query)}`),
    placeholderData: keepPreviousData,
  });
  const items = list.data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('nav.questionBank')}
        description={t('bank.description')}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Settings2 className="h-4 w-4" />}
              onClick={() => navigate('/question-bank/catalog')}
            >
              {t('bank.catalog')}
            </Button>
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/question-bank/new')}
            >
              {t('bank.new')}
            </Button>
          </>
        }
      />
      <Card>
        <div className="space-y-3 border-b border-line p-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <Input
              className="pl-9"
              placeholder={t('bank.searchPlaceholder')}
              aria-label={t('common.search')}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                set({ q: e.target.value });
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <TopicPicker
              value={get('topicId') || null}
              onChange={(id) => set({ topicId: id ?? undefined })}
              emptyLabel={`${t('bank.topic')}: ${t('common.all')}`}
              showCounts
              data-testid="filter-topic"
              aria-label={t('bank.topic')}
            />
            <Select
              value={get('sourceExamId')}
              onChange={(e) => set({ sourceExamId: e.target.value })}
              aria-label={t('bank.source')}
            >
              <option value="">
                {t('bank.source')}: {t('common.all')}
              </option>
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {sourceLabel(s)}
                </option>
              ))}
            </Select>
            <Select
              value={get('tag')}
              onChange={(e) => set({ tag: e.target.value })}
              aria-label={t('bank.tags')}
            >
              <option value="">
                {t('bank.tags')}: {t('common.all')}
              </option>
              {tags.data?.map((x) => (
                <option key={x.tag} value={x.tag}>
                  {x.tag} ({x.count})
                </option>
              ))}
            </Select>
            <Select
              value={get('status')}
              onChange={(e) => set({ status: e.target.value })}
              aria-label={t('bank.status')}
            >
              <option value="">
                {t('bank.status')}: {t('common.all')}
              </option>
              {(['DRAFT', 'READY', 'ARCHIVED'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`qstatus.${s}` as MessageKey)}
                </option>
              ))}
            </Select>
            <Select
              value={get('hasImage')}
              onChange={(e) => set({ hasImage: e.target.value })}
              aria-label={t('bank.hasImage')}
            >
              <option value="">
                {t('bank.hasImage')}: {t('common.all')}
              </option>
              <option value="true">{t('common.yes')}</option>
              <option value="false">{t('common.no')}</option>
            </Select>
            <Select
              value={get('hasExplanation')}
              onChange={(e) => set({ hasExplanation: e.target.value })}
              aria-label={t('bank.hasExplanation')}
            >
              <option value="">
                {t('bank.hasExplanation')}: {t('common.all')}
              </option>
              <option value="true">{t('common.yes')}</option>
              <option value="false">{t('common.no')}</option>
            </Select>
            <Input
              type="date"
              value={get('from')}
              onChange={(e) => set({ from: e.target.value })}
              aria-label={t('audit.from')}
            />
            <Input
              type="date"
              value={get('to')}
              onChange={(e) => set({ to: e.target.value })}
              aria-label={t('audit.to')}
            />
          </div>
        </div>

        {list.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title={t('bank.empty')}
            action={
              <Button
                icon={<Plus className="h-4 w-4" />}
                onClick={() => navigate('/question-bank/new')}
              >
                {t('bank.new')}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/question-bank/${item.id}`}
                  className="block px-4 py-4 transition-colors hover:bg-surface-muted"
                  data-testid="question-row"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                    <Badge color={item.topic.color}>
                      {item.topic.breadcrumb.length > 1
                        ? `${item.topic.breadcrumb[item.topic.breadcrumb.length - 2]} › ${item.topic.name}`
                        : item.topic.name}
                    </Badge>
                    {item.sourceExam ? (
                      <Badge tone="neutral">{sourceLabel(item.sourceExam)}</Badge>
                    ) : null}
                    <Badge
                      tone={
                        item.status === 'READY'
                          ? 'success'
                          : item.status === 'DRAFT'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {t(`qstatus.${item.status}` as MessageKey)}
                    </Badge>
                    {item.hasImage ? (
                      <ImageIcon
                        className="h-3.5 w-3.5 text-ink-faint"
                        aria-label={t('bank.hasImage')}
                      />
                    ) : null}
                    {item.hasExplanation ? (
                      <MessageSquareText
                        className="h-3.5 w-3.5 text-ink-faint"
                        aria-label={t('bank.hasExplanation')}
                      />
                    ) : null}
                    {item.tags.map((tg) => (
                      <span key={tg} className="text-ink-faint">
                        #<Bdi>{tg}</Bdi>
                      </span>
                    ))}
                    <span className="tabular ml-auto text-ink-faint">
                      v{item.version} ·{' '}
                      {formatDateTime(item.updatedAt, tz, { showTimeZone: false })} ·{' '}
                      <Bdi>
                        {item.createdBy.firstName} {item.createdBy.lastName}
                      </Bdi>
                    </span>
                  </div>
                  <div className="line-clamp-3 text-sm text-ink">
                    <RichContent
                      doc={item.stem}
                      mediaUrl={mediaUrl}
                      className="rich-content-compact"
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {list.data && list.data.total > 0 ? (
          <div className="border-t border-line">
            <Pagination
              page={page}
              pageSize={20}
              total={list.data.total}
              onPage={(p) => set({ page: p })}
            />
          </div>
        ) : null}
      </Card>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-faint">
        <BookOpen className="h-3.5 w-3.5" /> {t('bank.staffOnly')}
      </p>
    </>
  );
}
