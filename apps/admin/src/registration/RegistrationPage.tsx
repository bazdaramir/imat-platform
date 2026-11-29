import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, X } from 'lucide-react';
import {
  formatDateTime,
  formatEur,
  formatToman,
  type AdminPaymentDetailDto,
  type AdminPaymentRowDto,
  type Paginated,
  type RateStatusDto,
  type RegistrationSettings,
  type TagDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  t,
  Textarea,
  useDocumentTitle,
  useToast,
  type MessageKey,
} from '@imat/ui';

const TABS = ['payments', 'plans', 'universities', 'rates', 'settings'] as const;
type Tab = (typeof TABS)[number];
const STATUS_TONE = {
  SUBMITTED: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  QUOTED: 'neutral',
  EXPIRED: 'neutral',
} as const;

export function RegistrationPage() {
  useDocumentTitle(t('reg.admin.title'), t('app.adminDocTitle'));
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'payments') as Tab;
  return (
    <>
      <PageHeader title={t('reg.admin.title')} description={t('reg.admin.description')} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            data-testid={`reg-tab-${k}`}
            onClick={() => setParams({ tab: k }, { replace: true })}
            className={cn(
              'whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium',
              tab === k
                ? 'border-brand-600 text-brand-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {t(`reg.admin.tab.${k}` as MessageKey)}
          </button>
        ))}
      </div>
      {tab === 'payments' ? <PaymentsTab /> : null}
      {tab === 'plans' ? <PlansTab /> : null}
      {tab === 'universities' ? <UniversitiesTab /> : null}
      {tab === 'rates' ? <RatesTab /> : null}
      {tab === 'settings' ? <SettingsTab /> : null}
    </>
  );
}

// ───────────── payments queue ─────────────

function HowItWorks() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem('ea-pay-help') === 'hidden';
    } catch {
      return false;
    }
  });
  if (hidden)
    return (
      <button
        type="button"
        className="mb-3 text-sm font-medium text-brand-ink"
        onClick={() => {
          setHidden(false);
          try {
            localStorage.removeItem('ea-pay-help');
          } catch {
            /* ignore */
          }
        }}
      >
        {t('reg.admin.help.show')}
      </button>
    );
  return (
    <Card className="mb-3 p-4 text-sm" data-testid="payment-help">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold text-ink">{t('reg.admin.help.title')}</p>
        <button
          type="button"
          className="text-ink-muted hover:text-ink"
          onClick={() => {
            setHidden(true);
            try {
              localStorage.setItem('ea-pay-help', 'hidden');
            } catch {
              /* ignore */
            }
          }}
        >
          {t('reg.admin.help.hide')}
        </button>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-ink-muted">
        <li>{t('reg.admin.help.step1')}</li>
        <li>{t('reg.admin.help.step2')}</li>
        <li>{t('reg.admin.help.step3')}</li>
        <li>{t('reg.admin.help.step4')}</li>
      </ol>
    </Card>
  );
}

function PaymentsTab() {
  const [status, setStatus] = useState('SUBMITTED');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['payments', status, page],
    queryFn: () =>
      api<Paginated<AdminPaymentRowDto>>(
        `/admin/payments?status=${status}&page=${page}&pageSize=30`,
      ),
    refetchInterval: 20_000,
  });
  const waiting = useQuery({
    queryKey: ['dashboard', 'payments'],
    queryFn: () => api<{ total: number }>('/admin/payments?status=SUBMITTED&pageSize=1'),
    refetchInterval: 20_000,
  });
  return (
    <>
      <HowItWorks />
      <Card>
        <div className="flex gap-1 border-b border-line p-3" role="tablist">
          {['SUBMITTED', 'APPROVED', 'REJECTED', 'QUOTED', 'EXPIRED'].map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={status === s}
              onClick={() => {
                setStatus(s);
                setPage(1);
              }}
              data-testid={`pay-filter-${s}`}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm font-medium',
                status === s
                  ? 'bg-brand-50 text-brand-ink'
                  : 'text-ink-muted hover:bg-surface-sunken',
              )}
            >
              {t(`reg.admin.status.${s}` as MessageKey)}
              {s === 'SUBMITTED' && (waiting.data?.total ?? 0) > 0 ? (
                <span className="tabular ml-1.5 rounded-full bg-warning px-1.5 text-xs font-semibold text-black">
                  {waiting.data?.total}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        {q.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : !q.data?.items.length ? (
          <EmptyState title={t('reg.admin.noPayments')} />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setOpen(p.id)}
                  className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
                  data-testid="payment-row"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">
                      {p.user.firstName} {p.user.lastName}{' '}
                      <span className="text-ink-muted">· {p.user.username}</span>
                    </p>
                    <p className="tabular text-sm text-ink-muted">
                      {p.plan.title} · {formatEur(p.priceEur)}
                      {p.amountPaidIrr
                        ? ` · ${formatToman(p.amountPaidIrr)}`
                        : p.amountIrr
                          ? ` · ${formatToman(p.amountIrr)}`
                          : ''}
                      {p.bankReference ? ` · ${p.bankReference}` : ''}
                    </p>
                  </div>
                  <Badge tone={STATUS_TONE[p.status]}>
                    {t(`reg.admin.status.${p.status}` as MessageKey)}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
        {q.data && q.data.total > 0 ? (
          <div className="border-t border-line">
            <Pagination page={page} pageSize={30} total={q.data.total} onPage={setPage} />
          </div>
        ) : null}
        {open ? <PaymentModal id={open} onClose={() => setOpen(null)} /> : null}
      </Card>
    </>
  );
}

function PaymentModal({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const q = useQuery({
    queryKey: ['payment', id],
    queryFn: () => api<AdminPaymentDetailDto>(`/admin/payments/${id}`),
  });
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['payments'] });
    void qc.invalidateQueries({ queryKey: ['payment', id] });
  };
  const approve = useMutation<AdminPaymentDetailDto, ApiError>({
    mutationFn: () => api(`/admin/payments/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('reg.admin.approved'));
      done();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const reject = useMutation<AdminPaymentDetailDto, ApiError>({
    mutationFn: () => api(`/admin/payments/${id}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: () => {
      toast.success(t('reg.admin.rejected'));
      done();
      onClose();
    },
  });
  const d = q.data;
  return (
    <Modal open onClose={onClose} title={t('reg.admin.paymentTitle')} size="lg">
      {!d ? (
        <Spinner />
      ) : (
        <div className="space-y-4 text-sm" data-testid="payment-detail">
          {d.warnings.map((w, i) => (
            <p
              key={i}
              className="flex items-start gap-2 rounded-lg bg-warning/15 px-3 py-2 text-warning-ink"
              data-testid="payment-warning"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {w.message}
            </p>
          ))}
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Row
              k={t('users.name')}
              v={`${d.user.firstName} ${d.user.lastName} (${d.user.username})`}
            />
            <Row k={t('reg.admin.nationalId')} v={d.nationalIdMasked ?? '–'} />
            <Row k={t('reg.university')} v={d.university ?? '–'} />
            <Row k={t('reg.email')} v={d.email ?? '–'} />
            <Row k={t('reg.admin.plan')} v={`${d.plan.title} · ${formatEur(d.priceEur)}`} />
            <Row
              k={t('reg.admin.quoted')}
              v={
                d.amountIrr
                  ? `${formatToman(d.amountIrr)} (${d.eurIrrRate?.toLocaleString('en-US')} IRR/EUR, ${d.rateSource})`
                  : '–'
              }
            />
            <Row k={t('reg.admin.paid')} v={d.amountPaidIrr ? formatToman(d.amountPaidIrr) : '–'} />
            <Row k={t('reg.admin.reference')} v={d.bankReference ?? '–'} />
            <Row k={t('reg.proof.last4')} v={d.payerCardLast4 ?? '–'} />
            <Row k={t('reg.proof.paidAt')} v={d.paidAt ? formatDateTime(d.paidAt) : '–'} />
          </dl>
          {d.receiptMediaId ? (
            <a href={`/api/v1/media/${d.receiptMediaId}`} target="_blank" rel="noopener noreferrer">
              <img
                src={`/api/v1/media/${d.receiptMediaId}`}
                alt={t('reg.admin.receipt')}
                className="max-h-80 rounded-lg border border-line"
                data-testid="receipt-image"
              />
            </a>
          ) : (
            <p className="text-ink-muted">{t('reg.admin.noReceipt')}</p>
          )}
          {d.rejectReason ? (
            <p className="text-danger-ink">
              {t('reg.admin.rejectReason')}: {d.rejectReason}
            </p>
          ) : null}
          {d.status === 'SUBMITTED' ? (
            rejecting ? (
              <div className="space-y-2">
                <Field
                  label={t('reg.admin.rejectReason')}
                  error={reject.error?.fieldError('reason')}
                >
                  {(fid) => (
                    <Textarea
                      id={fid}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      data-testid="reject-reason"
                    />
                  )}
                </Field>
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    loading={reject.isPending}
                    onClick={() => reject.mutate()}
                    data-testid="confirm-reject"
                  >
                    {t('reg.admin.reject')}
                  </Button>
                  <Button variant="secondary" onClick={() => setRejecting(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-ink-muted">{t('reg.admin.help.decide')}</p>
                <div className="flex gap-2">
                  <Button
                    icon={<Check className="h-4 w-4" />}
                    loading={approve.isPending}
                    onClick={() => approve.mutate()}
                    data-testid="approve-payment"
                  >
                    {t('reg.admin.approve')}
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<X className="h-4 w-4" />}
                    onClick={() => setRejecting(true)}
                    data-testid="reject-payment"
                  >
                    {t('reg.admin.reject')}
                  </Button>
                </div>
              </div>
            )
          ) : (
            <p className="text-ink-muted">
              {t(`reg.admin.status.${d.status}` as MessageKey)}
              {d.reviewedBy ? ` — ${d.reviewedBy}` : ''}
              {d.reviewedAt ? `, ${formatDateTime(d.reviewedAt)}` : ''}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => (
  <div>
    <dt className="text-xs uppercase tracking-wide text-ink-faint">{k}</dt>
    <dd className="tabular break-words text-ink">{v}</dd>
  </div>
);

// ───────────── plans ─────────────

interface PlanRow {
  id: string;
  title: string;
  description: string | null;
  priceEur: number;
  active: boolean;
  salesStart: string | null;
  salesEnd: string | null;
  grantsTagIds: string[];
  sortOrder: number;
  orders: number;
}

function PlansTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api<PlanRow[]>('/admin/plans') });
  const tags = useQuery({
    queryKey: ['tags-all'],
    queryFn: () => api<{ items: TagDto[] }>('/admin/tags'),
  });
  const [edit, setEdit] = useState<Partial<PlanRow> | null>(null);
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const e = edit!;
      const body = {
        title: e.title ?? '',
        description: e.description || null,
        priceEur: Number(e.priceEur),
        active: e.active ?? true,
        salesStart: e.salesStart ? new Date(e.salesStart).toISOString() : null,
        salesEnd: e.salesEnd ? new Date(e.salesEnd).toISOString() : null,
        grantsTagIds: e.grantsTagIds ?? [],
        sortOrder: e.sortOrder ?? 0,
      };
      return e.id
        ? api(`/admin/plans/${e.id}`, { method: 'PUT', body })
        : api('/admin/plans', { method: 'POST', body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['plans'] });
      setEdit(null);
      toast.success(t('users.saved.toast'));
    },
  });
  const del = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plans'] }),
  });
  const local = (iso: string | null) => (iso ? iso.slice(0, 16) : '');
  return (
    <Card>
      <div className="flex justify-end border-b border-line p-3">
        <Button
          size="sm"
          onClick={() =>
            setEdit({ title: '', priceEur: 30, active: true, grantsTagIds: [], sortOrder: 0 })
          }
          data-testid="new-plan"
        >
          {t('reg.admin.newPlan')}
        </Button>
      </div>
      {plans.isLoading ? (
        <div className="p-6">
          <Spinner />
        </div>
      ) : !plans.data?.length ? (
        <EmptyState title={t('reg.admin.noPlans')} />
      ) : (
        <ul className="divide-y divide-line">
          {plans.data.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
              data-testid="plan-row"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">
                  {p.title}{' '}
                  <span className="tabular text-ink-muted">· {formatEur(p.priceEur)}</span>
                </p>
                <p className="text-sm text-ink-muted">
                  {p.orders} {t('reg.admin.orders')}
                  {p.grantsTagIds.length
                    ? ` · ${p.grantsTagIds.length} ${t('reg.admin.grantsTags')}`
                    : ''}
                </p>
              </div>
              {p.active ? (
                <Badge tone="success">{t('reg.admin.active')}</Badge>
              ) : (
                <Badge>{t('reg.admin.inactive')}</Badge>
              )}
              <Button size="sm" variant="secondary" onClick={() => setEdit(p)}>
                {t('common.edit')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => del.mutate(p.id)}>
                {t('common.delete')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {edit ? (
        <Modal
          open
          onClose={() => setEdit(null)}
          title={edit.id ? t('reg.admin.editPlan') : t('reg.admin.newPlan')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                loading={save.isPending}
                onClick={() => save.mutate()}
                data-testid="save-plan"
              >
                {t('common.save')}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label={t('reg.admin.planTitle')} error={save.error?.fieldError('title')}>
              {(id) => (
                <Input
                  id={id}
                  value={edit.title ?? ''}
                  onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                  data-testid="plan-title"
                />
              )}
            </Field>
            <Field label={t('reg.admin.priceEur')} error={save.error?.fieldError('priceEur')}>
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  step="0.01"
                  min="0"
                  value={edit.priceEur ?? ''}
                  onChange={(e) => setEdit({ ...edit, priceEur: Number(e.target.value) })}
                  data-testid="plan-price"
                />
              )}
            </Field>
            <Field label={t('tags.description')} optional>
              {(id) => (
                <Textarea
                  id={id}
                  value={edit.description ?? ''}
                  onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                />
              )}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('reg.admin.salesStart')} optional>
                {(id) => (
                  <Input
                    id={id}
                    type="datetime-local"
                    value={local(edit.salesStart ?? null)}
                    onChange={(e) => setEdit({ ...edit, salesStart: e.target.value || null })}
                  />
                )}
              </Field>
              <Field label={t('reg.admin.salesEnd')} optional>
                {(id) => (
                  <Input
                    id={id}
                    type="datetime-local"
                    value={local(edit.salesEnd ?? null)}
                    onChange={(e) => setEdit({ ...edit, salesEnd: e.target.value || null })}
                  />
                )}
              </Field>
            </div>
            <Field label={t('reg.admin.grantsTags')} hint={t('reg.admin.grantsTagsHint')}>
              {() => (
                <div className="flex flex-wrap gap-2">
                  {(tags.data?.items ?? []).map((tg) => {
                    const on = edit.grantsTagIds?.includes(tg.id);
                    return (
                      <button
                        key={tg.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setEdit({
                            ...edit,
                            grantsTagIds: on
                              ? edit.grantsTagIds!.filter((x) => x !== tg.id)
                              : [...(edit.grantsTagIds ?? []), tg.id],
                          })
                        }
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs',
                          on
                            ? 'border-brand-600 bg-brand-50 text-brand-ink'
                            : 'border-line text-ink-muted',
                        )}
                      >
                        {tg.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>
            <Checkbox
              label={t('reg.admin.active')}
              checked={edit.active ?? true}
              onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
            />
          </div>
        </Modal>
      ) : null}
    </Card>
  );
}

// ───────────── universities ─────────────

interface UniRow {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  active: boolean;
  sortOrder: number;
  users?: number;
}

function UniversitiesTab() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['universities'],
    queryFn: () => api<UniRow[]>('/admin/universities'),
  });
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const add = useMutation<unknown, ApiError>({
    mutationFn: () =>
      api('/admin/universities', {
        method: 'POST',
        body: { name, country: country || null, active: true, sortOrder: 0 },
      }),
    onSuccess: () => {
      setName('');
      setCountry('');
      void qc.invalidateQueries({ queryKey: ['universities'] });
    },
  });
  const toggle = useMutation<unknown, ApiError, UniRow>({
    mutationFn: (u) =>
      api(`/admin/universities/${u.id}`, {
        method: 'PUT',
        body: {
          name: u.name,
          country: u.country,
          city: u.city,
          active: !u.active,
          sortOrder: u.sortOrder,
        },
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['universities'] }),
  });
  const del = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/universities/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['universities'] }),
  });
  return (
    <Card>
      <form
        className="flex flex-wrap items-end gap-3 border-b border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate();
        }}
      >
        <Field label={t('reg.admin.uniName')} className="min-w-[14rem] flex-1">
          {(id) => (
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="uni-name"
            />
          )}
        </Field>
        <Field label={t('reg.admin.country')}>
          {(id) => <Input id={id} value={country} onChange={(e) => setCountry(e.target.value)} />}
        </Field>
        <Button type="submit" loading={add.isPending} data-testid="add-uni">
          {t('common.create')}
        </Button>
      </form>
      {list.isLoading ? (
        <div className="p-6">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {(list.data ?? []).map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-2.5" data-testid="uni-row">
              <span className="min-w-0 flex-1 text-ink">
                {u.name}
                {u.country ? <span className="text-ink-muted"> · {u.country}</span> : null}
              </span>
              <Button size="sm" variant="ghost" onClick={() => toggle.mutate(u)}>
                {u.active ? t('reg.admin.hide') : t('reg.admin.show')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => del.mutate(u.id)}>
                {t('common.delete')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ───────────── exchange rate ─────────────

function RatesTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const st = useQuery({
    queryKey: ['rates'],
    queryFn: () => api<RateStatusDto>('/admin/rates'),
    refetchInterval: 30_000,
  });
  const [toman, setToman] = useState('');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['rates'] });
  const manual = useMutation<RateStatusDto, ApiError>({
    mutationFn: () =>
      api('/admin/rates/manual', {
        method: 'POST',
        body: { rateIrr: Math.round(Number(toman.replace(/[,\s]/g, '')) * 10) },
      }),
    onSuccess: () => {
      toast.success(t('users.saved.toast'));
      setToman('');
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const pin = useMutation<RateStatusDto, ApiError, boolean>({
    mutationFn: (pinned) => api('/admin/rates/pin', { method: 'POST', body: { pinned } }),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const pull = useMutation<RateStatusDto, ApiError>({
    mutationFn: () => api('/admin/rates/refresh', { method: 'POST' }),
    onSuccess: refresh,
  });
  const d = st.data;
  if (!d) return <Spinner />;
  return (
    <div className="space-y-4">
      <Card className="space-y-2 p-5" data-testid="rate-current">
        <p className="text-sm text-ink-muted">{t('reg.admin.currentRate')}</p>
        {d.current ? (
          <p className="tabular text-2xl font-semibold text-ink">
            {Math.round(d.current.rateIrr / 10).toLocaleString('en-US')} Toman{' '}
            <span className="text-sm font-normal text-ink-muted">
              / €1 · {d.current.source} · {formatDateTime(d.current.fetchedAt)}
            </span>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-danger-ink">
            <AlertTriangle className="h-4 w-4" aria-hidden /> {t('reg.admin.noRate')}
          </p>
        )}
        {d.pinned ? (
          <p className="text-sm font-medium text-warning-ink" data-testid="rate-pinned-note">
            {t('reg.admin.pinned')}
          </p>
        ) : d.stale ? (
          <p className="text-sm text-warning-ink" data-testid="rate-stale-note">
            {t('reg.admin.stale')}
          </p>
        ) : d.current && d.current.source !== 'MANUAL' ? (
          <p className="text-sm text-success-ink" data-testid="rate-live-note">
            {t('reg.admin.live')}
          </p>
        ) : null}
        {!d.automaticConfigured ? (
          <p className="text-sm text-ink-muted">{t('reg.admin.noKey')}</p>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            loading={pull.isPending}
            onClick={() => pull.mutate()}
          >
            {t('reg.admin.pull')}
          </Button>
        )}
      </Card>
      <Card className="space-y-3 p-5">
        <p className="font-medium text-ink">{t('reg.admin.manualRate')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('reg.admin.tomanPerEuro')}>
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                dir="ltr"
                value={toman}
                onChange={(e) => setToman(e.target.value)}
                data-testid="manual-rate"
              />
            )}
          </Field>
          <Button
            loading={manual.isPending}
            onClick={() => manual.mutate()}
            disabled={!toman}
            data-testid="save-rate"
          >
            {t('common.save')}
          </Button>
        </div>
        <Checkbox
          label={t('reg.admin.pin')}
          checked={d.pinned}
          onChange={(e) => pin.mutate(e.target.checked)}
          data-testid="pin-rate"
        />
      </Card>
      <Card>
        <p className="border-b border-line px-4 py-2 text-sm font-medium text-ink">
          {t('reg.admin.history')}
        </p>
        <RateChart history={d.history} />
        <table className="w-full text-sm">
          <tbody className="tabular">
            {d.history.slice(0, 15).map((h) => (
              <tr key={h.id} className="border-b border-line last:border-0">
                <td className="px-4 py-1.5">{formatDateTime(h.fetchedAt)}</td>
                <td className="px-4 py-1.5 text-right">
                  {Math.round(h.rateIrr / 10).toLocaleString('en-US')} Toman
                </td>
                <td className="px-4 py-1.5 text-ink-muted">{h.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function RateChart({ history }: { history: RateStatusDto['history'] }) {
  const pts = [...history].reverse();
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p.rateIrr));
  const max = Math.max(...pts.map((p) => p.rateIrr));
  const w = 560;
  const h = 90;
  const x = (i: number) => 8 + ((w - 16) * i) / (pts.length - 1);
  const y = (v: number) => 8 + (h - 16) - ((h - 16) * (v - min)) / Math.max(1, max - min);
  return (
    <svg
      role="img"
      aria-label={t('reg.admin.history')}
      viewBox={`0 0 ${w} ${h}`}
      className="w-full px-2"
      data-testid="rate-chart"
    >
      <path
        d={pts
          .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rateIrr).toFixed(1)}`)
          .join(' ')}
        className="fill-none stroke-brand-600"
        strokeWidth={2}
      />
    </svg>
  );
}

// ───────────── settings (card, instructions, legal texts) ─────────────

function SettingsTab() {
  const toast = useToast();
  const q = useQuery({
    queryKey: ['reg-settings'],
    queryFn: () => api<RegistrationSettings>('/admin/settings/registration'),
  });
  const [s, setS] = useState<RegistrationSettings | null>(null);
  const v = s ?? q.data;
  const save = useMutation<RegistrationSettings, ApiError>({
    mutationFn: () => api('/admin/settings/registration', { method: 'PUT', body: v }),
    onSuccess: (n) => {
      setS(n);
      toast.success(t('users.saved.toast'));
    },
  });
  if (!v) return <Spinner />;
  const up = <K extends keyof RegistrationSettings>(k: K, val: RegistrationSettings[K]) =>
    setS({ ...v, [k]: val });
  const err = (k: string) => save.error?.fieldError(k);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Card className="grid gap-4 p-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <Checkbox
            label={t('reg.admin.open')}
            checked={v.enabled}
            onChange={(e) => up('enabled', e.target.checked)}
          />
        </div>
        <Field label={t('reg.admin.cardNumber')} error={err('cardNumber')}>
          {(id) => (
            <Input
              id={id}
              dir="ltr"
              inputMode="numeric"
              value={v.cardNumber}
              onChange={(e) => up('cardNumber', e.target.value)}
              data-testid="set-card"
            />
          )}
        </Field>
        <Field label={t('reg.admin.holder')} error={err('holderName')}>
          {(id) => (
            <Input
              id={id}
              value={v.holderName}
              onChange={(e) => up('holderName', e.target.value)}
              data-testid="set-holder"
            />
          )}
        </Field>
        <Field label={t('reg.admin.iban')} error={err('iban')}>
          {(id) => (
            <Input id={id} dir="ltr" value={v.iban} onChange={(e) => up('iban', e.target.value)} />
          )}
        </Field>
        <Field label={t('reg.admin.quoteMinutes')} error={err('quoteMinutes')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              min={5}
              value={v.quoteMinutes}
              onChange={(e) => up('quoteMinutes', Number(e.target.value))}
            />
          )}
        </Field>
        <Field
          label={t('reg.admin.rounding')}
          hint={t('reg.admin.roundingHint')}
          error={err('roundingIrr')}
        >
          {(id) => (
            <Input
              id={id}
              type="number"
              min={1}
              value={v.roundingIrr}
              onChange={(e) => up('roundingIrr', Number(e.target.value))}
            />
          )}
        </Field>
        <Field label={t('reg.admin.rateKind')}>
          {(id) => (
            <Select
              id={id}
              value={v.rateKind}
              onChange={(e) => up('rateKind', e.target.value as 'SELL' | 'BUY' | 'AVG')}
            >
              <option value="SELL">{t('reg.admin.sell')}</option>
              <option value="BUY">{t('reg.admin.buy')}</option>
              <option value="AVG">{t('reg.admin.avg')}</option>
            </Select>
          )}
        </Field>
        <Field
          label={t('reg.admin.manualInstructions')}
          hint={t('reg.admin.manualHint')}
          className="md:col-span-2"
        >
          {(id) => (
            <Textarea
              id={id}
              rows={4}
              value={v.manualInstructions}
              onChange={(e) => up('manualInstructions', e.target.value)}
            />
          )}
        </Field>
      </Card>
      <Card className="grid gap-4 p-5 md:grid-cols-2">
        <Field label={t('reg.terms')}>
          {(id) => (
            <Textarea
              id={id}
              rows={8}
              value={v.terms}
              onChange={(e) => up('terms', e.target.value)}
              data-testid="set-terms"
            />
          )}
        </Field>
        <Field label={t('reg.privacy')}>
          {(id) => (
            <Textarea
              id={id}
              rows={8}
              value={v.privacy}
              onChange={(e) => up('privacy', e.target.value)}
            />
          )}
        </Field>
      </Card>
      {save.error && save.error.issues.length === 0 ? (
        <p role="alert" className="text-sm text-danger-ink">
          {save.error.message}
        </p>
      ) : null}
      <Button type="submit" loading={save.isPending} data-testid="save-settings">
        {t('common.save')}
      </Button>
    </form>
  );
}
