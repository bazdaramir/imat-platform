import { Fragment, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatDateTime, type AuditEntryDto, type Paginated, type UserDto } from '@imat/shared';
import {
  api,
  Bdi,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Pagination,
  qs,
  Select,
  Spinner,
  t,
  useDocumentTitle,
  usePublicConfig,
} from '@imat/ui';

/** `<input type="date">` value (YYYY-MM-DD) → ISO at local midnight / end of day. */
const dayStart = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : undefined);
const dayEnd = (d: string) => (d ? new Date(`${d}T23:59:59.999`).toISOString() : undefined);

export function AuditPage() {
  useDocumentTitle(t('audit.title'), t('app.adminDocTitle'));
  const cfg = usePublicConfig();
  const tz = cfg.data?.defaultTimeZone ?? 'Asia/Tehran';
  const [page, setPage] = useState(1);
  const [actorId, setActorId] = useState('');
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const admins = useQuery({
    queryKey: ['users', 'audit-actors'],
    queryFn: () =>
      api<Paginated<UserDto>>(
        `/admin/users${qs({ scope: 'admins', pageSize: 200, sort: 'lastName', order: 'asc' })}`,
      ),
  });
  const entities = useQuery({
    queryKey: ['audit-entities'],
    queryFn: () => api<string[]>('/admin/audit/entities'),
  });
  const params = {
    page,
    pageSize: 50,
    actorId,
    entity,
    action,
    from: dayStart(from),
    to: dayEnd(to),
  };
  const list = useQuery({
    queryKey: ['audit', params],
    queryFn: () => api<Paginated<AuditEntryDto>>(`/admin/audit${qs(params)}`),
    placeholderData: keepPreviousData,
  });
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader title={t('audit.title')} description={t('common.timeZone', { tz })} />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={t('audit.actor')}>
            {(id) => (
              <Select id={id} value={actorId} onChange={(e) => reset(setActorId)(e.target.value)}>
                <option value="">{t('common.all')}</option>
                {admins.data?.items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.firstName} {a.lastName} ({a.username})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('audit.entity')}>
            {(id) => (
              <Select id={id} value={entity} onChange={(e) => reset(setEntity)(e.target.value)}>
                <option value="">{t('common.all')}</option>
                {entities.data?.map((en) => (
                  <option key={en} value={en}>
                    {en}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('audit.action')}>
            {(id) => (
              <Input
                id={id}
                value={action}
                placeholder="user.create"
                onChange={(e) => reset(setAction)(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('audit.from')}>
            {(id) => (
              <Input
                id={id}
                type="date"
                value={from}
                onChange={(e) => reset(setFrom)(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('audit.to')}>
            {(id) => (
              <Input
                id={id}
                type="date"
                value={to}
                onChange={(e) => reset(setTo)(e.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line bg-surface-muted text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-4 py-3">{t('audit.time')}</th>
                <th className="px-4 py-3">{t('audit.actor')}</th>
                <th className="px-4 py-3">{t('audit.action')}</th>
                <th className="px-4 py-3">{t('audit.entity')}</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.data?.items.map((a) => (
                <Fragment key={a.id}>
                  <tr
                    className="cursor-pointer hover:bg-surface-muted"
                    onClick={() => setOpen(open === a.id ? null : a.id)}
                  >
                    <td className="tabular whitespace-nowrap px-4 py-2.5 text-ink-muted">
                      {formatDateTime(a.at, tz, { showTimeZone: false })}
                    </td>
                    <td className="px-4 py-2.5">
                      {a.actor ? (
                        <>
                          <Bdi>
                            {a.actor.firstName} {a.actor.lastName}
                          </Bdi>{' '}
                          <span className="font-mono text-xs text-ink-faint">
                            {a.actor.username}
                          </span>
                        </>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{a.action}</td>
                    <td className="px-4 py-2.5 text-ink-muted">
                      {a.entity}
                      {a.entityId ? (
                        <span className="ml-1 font-mono text-xs text-ink-faint">
                          {a.entityId.slice(0, 8)}
                        </span>
                      ) : null}
                    </td>
                    <td className="tabular px-4 py-2.5 text-ink-faint">{a.ip ?? '–'}</td>
                  </tr>
                  {open === a.id ? (
                    <tr>
                      <td colSpan={5} className="bg-surface-sunken px-4 py-3">
                        <pre
                          className="max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-ink-muted"
                          dir="ltr"
                        >
                          {JSON.stringify(a.diff, null, 2) ?? 'null'}
                        </pre>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {list.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : !list.data?.items.length ? (
          <EmptyState title={t('audit.empty')} mascot={null} />
        ) : (
          <div className="border-t border-line">
            <Pagination page={page} pageSize={50} total={list.data.total} onPage={setPage} />
          </div>
        )}
      </Card>
    </>
  );
}
