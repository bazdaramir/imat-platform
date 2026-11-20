import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  Plus,
  Search,
  Tag as TagIcon,
  Upload,
} from 'lucide-react';
import { formatDateTime, type Paginated, type TagDto, type UserDto } from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Bdi,
  Button,
  Card,
  cn,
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

type Scope = 'candidates' | 'admins';
type SortField = 'createdAt' | 'username' | 'lastName' | 'lastLoginAt';

export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: () => api<TagDto[]>('/admin/tags') });
}

function SortHeader({
  field,
  label,
  sort,
  order,
  onSort,
}: {
  field: SortField;
  label: string;
  sort: string;
  order: string;
  onSort: (f: SortField) => void;
}) {
  const active = sort === field;
  const Icon = !active ? ChevronsUpDown : order === 'asc' ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={cn(
        'inline-flex items-center gap-1 font-medium uppercase tracking-wide',
        active ? 'text-ink' : 'text-ink-muted hover:text-ink',
      )}
    >
      {label}
      <Icon className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}

export function UsersPage({ scope }: { scope: Scope }) {
  const isAdmins = scope === 'admins';
  const base = isAdmins ? '/admins' : '/users';
  useDocumentTitle(isAdmins ? t('users.adminsTitle') : t('users.title'), t('app.adminDocTitle'));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const cfg = usePublicConfig();
  const tz = cfg.data?.defaultTimeZone ?? 'Asia/Tehran';
  const tags = useTags();

  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q, 300);
  const page = Number(params.get('page') ?? 1);
  const sort = (params.get('sort') ?? 'createdAt') as SortField;
  const order = params.get('order') ?? 'desc';
  const status = params.get('status') ?? '';
  const tagId = params.get('tagId') ?? '';
  const homeRegion = params.get('homeRegion') ?? '';
  const role = params.get('role') ?? '';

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
    () => ({ scope, q: dq, page, pageSize: 25, sort, order, status, tagId, homeRegion, role }),
    [scope, dq, page, sort, order, status, tagId, homeRegion, role],
  );
  const list = useQuery({
    queryKey: ['users', query],
    queryFn: () => api<Paginated<UserDto>>(`/admin/users${qs(query)}`),
    placeholderData: keepPreviousData,
  });

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTag, setBulkTag] = useState('');
  const items = list.data?.items ?? [];
  const allSelected = items.length > 0 && items.every((u) => selected.has(u.id));
  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allSelected) items.forEach((u) => n.delete(u.id));
      else items.forEach((u) => n.add(u.id));
      return n;
    });
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const bulk = useMutation<{ affected: number }, ApiError, 'add' | 'remove'>({
    mutationFn: (action) =>
      api('/admin/users/bulk-tags', {
        method: 'POST',
        body: { userIds: [...selected], tagIds: [bulkTag], action },
      }),
    onSuccess: () => {
      toast.success(t('users.saved.toast'));
      setSelected(new Set());
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['tags'] });
    },
    onError: (e) => toast.error(e.message),
  });

  const onSort = (f: SortField) =>
    set({
      sort: f,
      order:
        sort === f && order === 'asc'
          ? 'desc'
          : sort === f
            ? 'asc'
            : f === 'createdAt' || f === 'lastLoginAt'
              ? 'desc'
              : 'asc',
    });

  return (
    <>
      <PageHeader
        title={isAdmins ? t('users.adminsTitle') : t('users.title')}
        actions={
          <>
            {!isAdmins ? (
              <Button
                variant="secondary"
                icon={<Upload className="h-4 w-4" />}
                onClick={() => navigate('/users/import')}
              >
                {t('users.import')}
              </Button>
            ) : null}
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/new`)}>
              {isAdmins ? t('users.newAdmin') : t('users.new')}
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <Input
              className="pl-9"
              placeholder={t('users.searchPlaceholder')}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                set({ q: e.target.value });
              }}
              aria-label={t('common.search')}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            {isAdmins ? (
              <Select
                value={role}
                onChange={(e) => set({ role: e.target.value })}
                aria-label={t('users.role')}
              >
                <option value="">
                  {t('users.role')}: {t('common.all')}
                </option>
                <option value="SUPER_ADMIN">{t('role.SUPER_ADMIN')}</option>
                <option value="QUESTION_DESIGNER">{t('role.QUESTION_DESIGNER')}</option>
              </Select>
            ) : null}
            <Select
              value={status}
              onChange={(e) => set({ status: e.target.value })}
              aria-label={t('users.status')}
            >
              <option value="">
                {t('users.status')}: {t('common.all')}
              </option>
              <option value="ACTIVE">{t('status.ACTIVE')}</option>
              <option value="DISABLED">{t('status.DISABLED')}</option>
            </Select>
            {!isAdmins ? (
              <>
                <Select
                  value={tagId}
                  onChange={(e) => set({ tagId: e.target.value })}
                  aria-label={t('users.tags')}
                >
                  <option value="">
                    {t('users.tags')}: {t('common.all')}
                  </option>
                  {tags.data?.map((tg) => (
                    <option key={tg.id} value={tg.id}>
                      {tg.name}
                    </option>
                  ))}
                </Select>
                <Select
                  value={homeRegion}
                  onChange={(e) => set({ homeRegion: e.target.value })}
                  aria-label={t('users.homeRegion')}
                >
                  <option value="">
                    {t('users.homeRegion')}: {t('common.all')}
                  </option>
                  <option value="IR">IR</option>
                  <option value="INTL">INTL</option>
                </Select>
              </>
            ) : null}
          </div>
        </div>

        {selected.size > 0 && !isAdmins ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-50 px-4 py-2.5 text-sm">
            <span className="tabular font-medium text-brand-ink">
              {t('users.selected', { count: selected.size })}
            </span>
            <div className="flex-1" />
            <Select
              value={bulkTag}
              onChange={(e) => setBulkTag(e.target.value)}
              className="h-8 w-48"
              aria-label="Tag"
            >
              <option value="">— Tag —</option>
              {tags.data?.map((tg) => (
                <option key={tg.id} value={tg.id}>
                  {tg.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={!bulkTag}
              loading={bulk.isPending && bulk.variables === 'add'}
              onClick={() => bulk.mutate('add')}
              icon={<TagIcon className="h-3.5 w-3.5" />}
            >
              {t('users.addTag')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!bulkTag}
              loading={bulk.isPending && bulk.variables === 'remove'}
              onClick={() => bulk.mutate('remove')}
            >
              {t('users.removeTag')}
            </Button>
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs uppercase tracking-wide">
              <tr>
                {!isAdmins ? (
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand-600"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all"
                    />
                  </th>
                ) : null}
                <th className="px-4 py-3">
                  <SortHeader
                    field="lastName"
                    label={t('users.name')}
                    sort={sort}
                    order={order}
                    onSort={onSort}
                  />
                </th>
                <th className="px-4 py-3">
                  <SortHeader
                    field="username"
                    label={t('users.username')}
                    sort={sort}
                    order={order}
                    onSort={onSort}
                  />
                </th>
                <th className="px-4 py-3 font-medium text-ink-muted">{t('users.phone')}</th>
                {isAdmins ? (
                  <th className="px-4 py-3 font-medium text-ink-muted">{t('users.role')}</th>
                ) : null}
                <th className="px-4 py-3 font-medium text-ink-muted">{t('users.status')}</th>
                {!isAdmins ? (
                  <th className="px-4 py-3 font-medium text-ink-muted">{t('users.tags')}</th>
                ) : null}
                <th className="px-4 py-3">
                  <SortHeader
                    field="lastLoginAt"
                    label={t('users.lastLogin')}
                    sort={sort}
                    order={order}
                    onSort={onSort}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((u) => (
                <tr key={u.id} className="hover:bg-surface-muted">
                  {!isAdmins ? (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-600"
                        checked={selected.has(u.id)}
                        onChange={() => toggle(u.id)}
                        aria-label={`Select ${u.username}`}
                      />
                    </td>
                  ) : null}
                  <td className="px-4 py-3">
                    <Link
                      to={`${base}/${u.id}`}
                      className="whitespace-nowrap font-medium text-ink hover:text-brand-ink"
                    >
                      <Bdi>
                        {u.firstName} {u.lastName}
                      </Bdi>
                    </Link>
                    {u.homeRegion === 'INTL' ? (
                      <Badge tone="accent" className="ml-2">
                        INTL
                      </Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-muted">{u.username}</td>
                  <td className="tabular px-4 py-3 text-ink-muted" dir="ltr">
                    {u.phone ?? '–'}
                  </td>
                  {isAdmins ? (
                    <td className="px-4 py-3">{t(`role.${u.role}` as MessageKey)}</td>
                  ) : null}
                  <td className="px-4 py-3">
                    <Badge tone={u.status === 'ACTIVE' ? 'success' : 'neutral'}>
                      {t(`status.${u.status}` as MessageKey)}
                    </Badge>
                  </td>
                  {!isAdmins ? (
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.tags.map((tg) => (
                          <Badge key={tg.id} color={tg.color}>
                            <Bdi>{tg.name}</Bdi>
                          </Badge>
                        ))}
                      </div>
                    </td>
                  ) : null}
                  <td className="tabular whitespace-nowrap px-4 py-3 text-ink-muted">
                    {u.lastLoginAt
                      ? formatDateTime(u.lastLoginAt, tz, { showTimeZone: false })
                      : t('common.never')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState title={t('users.empty')} />
        ) : null}
        {list.data && list.data.total > 0 ? (
          <div className="border-t border-line">
            <Pagination
              page={page}
              pageSize={list.data.pageSize}
              total={list.data.total}
              onPage={(p) => set({ page: p })}
            />
          </div>
        ) : null}
      </Card>
      <p className="mt-3 text-xs text-ink-faint">{t('common.timeZone', { tz })}</p>
    </>
  );
}
