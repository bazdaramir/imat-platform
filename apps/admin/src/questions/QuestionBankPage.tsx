import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  ImageIcon,
  MessageSquareText,
  PencilLine,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  formatDateTime,
  formatNumber,
  type BulkQuestionAction,
  type Paginated,
  type QuestionCountsDto,
  type QuestionListItemDto,
} from '@imat/shared';
import { RichContent } from '@imat/content/react';
import {
  api,
  ApiError,
  Badge,
  Bdi,
  Button,
  Card,
  cn,
  ConfirmModal,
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
  useToast,
  type MessageKey,
} from '@imat/ui';
import { TopicPicker } from '../topics/TopicPicker';
import { mediaUrl, sourceLabel, useQuestionTags, useSources } from './hooks';

const TABS = ['', 'DRAFT', 'READY', 'ARCHIVED', 'ALL'] as const;

export function QuestionBankPage() {
  useDocumentTitle(t('nav.questionBank'), t('app.adminDocTitle'));
  const qc = useQueryClient();
  const toast = useToast();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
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
  const counts = useQuery({
    queryKey: ['question-counts'],
    queryFn: () => api<QuestionCountsDto>('/admin/questions/counts'),
  });
  const tab = get('status');
  const inArchive = tab === 'ARCHIVED';
  const tabCount = (id: string): number | null => {
    const c = counts.data;
    if (!c) return null;
    return id === ''
      ? c.draft + c.ready
      : id === 'DRAFT'
        ? c.draft
        : id === 'READY'
          ? c.ready
          : id === 'ARCHIVED'
            ? c.archived
            : c.draft + c.ready + c.archived;
  };
  const refresh = () => {
    setPicked(new Set());
    void qc.invalidateQueries({ queryKey: ['questions'] });
    void qc.invalidateQueries({ queryKey: ['question-counts'] });
  };
  const bulk = useMutation<
    { updated: number },
    ApiError,
    { ids: string[]; action: BulkQuestionAction }
  >({
    mutationFn: (body) => api('/admin/questions/bulk', { method: 'POST', body }),
    onSuccess: (r) => {
      toast.success(t('bank.bulkDone', { n: r.updated }));
      setConfirmDelete(false);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const run = (ids: string[], action: BulkQuestionAction) => bulk.mutate({ ids, action });
  const allPicked = items.length > 0 && items.every((i) => picked.has(i.id));
  const togglePick = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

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
        <div
          role="tablist"
          aria-label={t('bank.tabs')}
          className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-3"
        >
          {TABS.map((id) => (
            <button
              key={id || 'active'}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bank-tab-${id || 'active'}`}
              onClick={() => {
                setPicked(new Set());
                set({ status: id });
              }}
              className={cn(
                '-mb-px whitespace-nowrap rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                tab === id
                  ? 'border-brand-600 text-brand-ink'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              {t(`bank.tab.${id || 'active'}` as MessageKey)}
              {tabCount(id) !== null ? (
                <span className="tabular ml-1.5 rounded-full bg-surface-sunken px-1.5 py-0.5 text-xs text-ink-muted">
                  {formatNumber(tabCount(id)!)}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        {inArchive ? (
          <p className="border-b border-line bg-surface-muted px-4 py-2 text-xs text-ink-muted">
            {t('bank.archivedHint')}
          </p>
        ) : null}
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
            title={inArchive ? t('bank.emptyArchive') : t('bank.empty')}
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
          <>
            <div
              className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-muted px-4 py-2 text-sm"
              data-testid="bank-toolbar"
            >
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-line accent-brand-600"
                aria-label={t('bank.selectAll')}
                data-testid="bank-select-all"
                checked={allPicked}
                onChange={() => setPicked(allPicked ? new Set() : new Set(items.map((i) => i.id)))}
              />
              {picked.size === 0 ? (
                <span className="text-ink-muted">{t('bank.selectAll')}</span>
              ) : (
                <>
                  <span className="font-medium text-ink" data-testid="bank-selected">
                    {t('bank.selected', { n: picked.size })}
                  </span>
                  {inArchive ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<ArchiveRestore className="h-4 w-4" />}
                      loading={bulk.isPending}
                      data-testid="bulk-restore"
                      onClick={() => run([...picked], 'restore')}
                    >
                      {t('bank.restore')}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Archive className="h-4 w-4" />}
                      loading={bulk.isPending}
                      data-testid="bulk-archive"
                      onClick={() => run([...picked], 'archive')}
                    >
                      {t('bank.archive')}
                    </Button>
                  )}
                  {tab !== 'READY' && !inArchive ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<CheckCircle2 className="h-4 w-4" />}
                      data-testid="bulk-ready"
                      onClick={() => run([...picked], 'ready')}
                    >
                      {t('bank.markReady')}
                    </Button>
                  ) : null}
                  {tab !== 'DRAFT' && !inArchive ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<PencilLine className="h-4 w-4" />}
                      data-testid="bulk-draft"
                      onClick={() => run([...picked], 'draft')}
                    >
                      {t('bank.markDraft')}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4 text-danger-ink" />}
                    data-testid="bulk-delete"
                    onClick={() => setConfirmDelete(true)}
                  >
                    {t('common.delete')}
                  </Button>
                  <button
                    type="button"
                    className="ml-auto text-ink-muted hover:text-ink"
                    onClick={() => setPicked(new Set())}
                  >
                    {t('bank.clearSelection')}
                  </button>
                </>
              )}
            </div>
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={cn('group flex items-start', picked.has(item.id) && 'bg-brand-50/60')}
                >
                  <input
                    type="checkbox"
                    className="ml-4 mt-5 h-4 w-4 shrink-0 rounded border-line accent-brand-600"
                    aria-label={`${t('bank.selectOne')}`}
                    data-testid="bank-pick"
                    checked={picked.has(item.id)}
                    onChange={() => togglePick(item.id)}
                  />
                  <Link
                    to={`/question-bank/${item.id}`}
                    className="block min-w-0 flex-1 px-4 py-4 transition-colors hover:bg-surface-muted"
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
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mr-3 mt-3 shrink-0"
                    aria-label={`${item.status === 'ARCHIVED' ? t('bank.restore') : t('bank.archive')}`}
                    title={item.status === 'ARCHIVED' ? t('bank.restore') : t('bank.archive')}
                    data-testid={item.status === 'ARCHIVED' ? 'row-restore' : 'row-archive'}
                    onClick={() =>
                      run([item.id], item.status === 'ARCHIVED' ? 'restore' : 'archive')
                    }
                  >
                    {item.status === 'ARCHIVED' ? (
                      <ArchiveRestore className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          </>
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
      <ConfirmModal
        open={confirmDelete}
        title={t('bank.bulkDeleteTitle', { n: picked.size })}
        body={t('bank.bulkDeleteBody')}
        confirmLabel={t('common.delete')}
        danger
        loading={bulk.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => run([...picked], 'delete')}
      />
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-faint">
        <BookOpen className="h-3.5 w-3.5" /> {t('bank.staffOnly')}
      </p>
    </>
  );
}
