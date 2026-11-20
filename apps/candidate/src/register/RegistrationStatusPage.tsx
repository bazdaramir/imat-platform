import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, LogOut, XCircle } from 'lucide-react';
import {
  formatEur,
  formatNumber,
  formatToman,
  irrToToman,
  normalizeDigits,
  type OrderDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Button,
  Card,
  CopyButton,
  Field,
  Input,
  ME_KEY,
  Spinner,
  t,
  useDocumentTitle,
  useLogout,
  useMe,
} from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';

const pad = (n: number) => String(n).padStart(2, '0');
const localInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function Countdown({ order }: { order: OrderDto }) {
  const offset = useRef(Date.parse(order.serverNow) - Date.now());
  offset.current = Date.parse(order.serverNow) - Date.now();
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, []);
  const left = Math.max(0, Date.parse(order.quoteExpiresAt) - (Date.now() + offset.current));
  const s = Math.ceil(left / 1000);
  return (
    <span
      className="tabular inline-flex items-center gap-1 font-medium"
      data-testid="quote-countdown"
    >
      <Clock className="h-4 w-4" aria-hidden /> {pad(Math.floor(s / 60))}:{pad(s % 60)}
    </span>
  );
}

/** What a payer sees while the account waits for the payment to be confirmed. */
export function RegistrationStatusPage() {
  useDocumentTitle(t('reg.status.title'), t('app.candidateDocTitle'));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useLogout();
  const me = useMe();
  const q = useQuery<OrderDto, ApiError>({
    queryKey: ['my-registration'],
    queryFn: () => api<OrderDto>('/me/registration'),
    refetchInterval: 10_000,
  });
  const o = q.data;
  const active = me.data?.user.status === 'ACTIVE';

  // Approved → refresh the session snapshot and go to the exam area.
  useEffect(() => {
    if (o?.status === 'APPROVED' || active) {
      void qc.invalidateQueries({ queryKey: ME_KEY }).then(() => navigate('/', { replace: true }));
    }
  }, [o?.status, active, qc, navigate]);

  const [last4, setLast4] = useState('');
  const [ref, setRef] = useState('');
  const [paidAt, setPaidAt] = useState(localInput(new Date()));
  const [amount, setAmount] = useState('');
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    if (o?.amountIrr && !amount) setAmount(String(irrToToman(o.amountIrr)));
  }, [o?.amountIrr, amount]);

  const requote = useMutation<OrderDto, ApiError>({
    mutationFn: () => api<OrderDto>('/me/registration/requote', { method: 'POST' }),
    onSuccess: (n) => qc.setQueryData(['my-registration'], n),
  });
  const send = useMutation<OrderDto, ApiError>({
    mutationFn: async () => {
      let receiptMediaId: string | undefined;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        receiptMediaId = (
          await api<{ id: string }>('/me/registration/receipt', { method: 'POST', body: fd })
        ).id;
      }
      return api<OrderDto>('/me/registration/proof', {
        method: 'POST',
        body: {
          ...(o?.paymentMethod === 'CARD_TO_CARD' ? { payerCardLast4: last4 } : {}),
          bankReference: ref,
          paidAt: new Date(paidAt).toISOString(),
          ...(amount
            ? { amountPaidToman: Number(normalizeDigits(amount).replace(/[,\s]/g, '')) }
            : {}),
          ...(receiptMediaId ? { receiptMediaId } : {}),
        },
      });
    },
    onSuccess: (n) => qc.setQueryData(['my-registration'], n),
  });
  const err = (p: string) => send.error?.fieldError(p);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate();
  };

  return (
    <div className="min-h-screen bg-surface-muted px-4 py-8">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <Brand />
          <Button
            variant="ghost"
            size="sm"
            icon={<LogOut className="h-4 w-4" />}
            onClick={() => logout.mutate()}
          >
            {t('common.signOut')}
          </Button>
        </div>
        {q.isLoading || !o ? (
          <Spinner />
        ) : (
          <>
            <Card className="space-y-1 p-5">
              <h1 className="text-lg font-semibold text-ink">{t('reg.status.title')}</h1>
              <p className="text-sm text-ink-muted">
                {o.plan.title} — {formatEur(o.priceEur)}
              </p>
            </Card>

            {o.status === 'SUBMITTED' ? (
              <Card className="p-6 text-center" data-testid="status-submitted">
                <Clock className="mx-auto mb-2 h-8 w-8 text-warning-ink" aria-hidden />
                <p className="font-semibold text-ink">{t('reg.status.checking')}</p>
                <p className="mt-1 text-sm text-ink-muted">{t('reg.status.checkingBody')}</p>
                <p className="tabular mt-3 text-sm text-ink-muted">
                  {t('reg.status.reference')}: <b dir="ltr">{o.bankReference}</b>
                </p>
              </Card>
            ) : null}

            {o.status === 'APPROVED' ? (
              <Card className="p-6 text-center">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-success-ink" aria-hidden />
                <p className="font-semibold text-ink">{t('reg.status.approved')}</p>
              </Card>
            ) : null}

            {o.status === 'REJECTED' ? (
              <Card className="space-y-1 border-danger/40 p-5" data-testid="status-rejected">
                <p className="flex items-center gap-2 font-semibold text-danger-ink">
                  <XCircle className="h-5 w-5" aria-hidden /> {t('reg.status.rejected')}
                </p>
                <p className="text-sm text-ink">{o.rejectReason}</p>
                <p className="text-sm text-ink-muted">{t('reg.status.resubmit')}</p>
              </Card>
            ) : null}

            {o.status === 'QUOTED' || o.status === 'EXPIRED' || o.status === 'REJECTED' ? (
              <PayCard
                o={o}
                requote={() => requote.mutate()}
                requoting={requote.isPending}
                requoteError={requote.error?.message}
              />
            ) : null}

            {(o.status === 'QUOTED' && !o.expired) ||
            o.status === 'REJECTED' ||
            (o.status === 'EXPIRED' && false) ? (
              <form
                onSubmit={onSubmit}
                noValidate
                className="card space-y-4 p-5"
                data-testid="proof-form"
              >
                <p className="font-semibold text-ink">{t('reg.proof.title')}</p>
                {o.paymentMethod === 'CARD_TO_CARD' ? (
                  <Field label={t('reg.proof.last4')} error={err('payerCardLast4')}>
                    {(id) => (
                      <Input
                        id={id}
                        inputMode="numeric"
                        maxLength={4}
                        dir="ltr"
                        value={last4}
                        onChange={(e) => setLast4(normalizeDigits(e.target.value))}
                        data-testid="proof-last4"
                      />
                    )}
                  </Field>
                ) : null}
                <Field label={t('reg.proof.reference')} error={err('bankReference')}>
                  {(id) => (
                    <Input
                      id={id}
                      dir="ltr"
                      value={ref}
                      onChange={(e) => setRef(e.target.value)}
                      data-testid="proof-ref"
                    />
                  )}
                </Field>
                <Field label={t('reg.proof.paidAt')} error={err('paidAt')}>
                  {(id) => (
                    <Input
                      id={id}
                      type="datetime-local"
                      value={paidAt}
                      onChange={(e) => setPaidAt(e.target.value)}
                      data-testid="proof-paid-at"
                    />
                  )}
                </Field>
                {o.paymentMethod === 'CARD_TO_CARD' ? (
                  <Field label={t('reg.proof.amount')} optional error={err('amountPaidToman')}>
                    {(id) => (
                      <Input
                        id={id}
                        inputMode="numeric"
                        dir="ltr"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        data-testid="proof-amount"
                      />
                    )}
                  </Field>
                ) : null}
                <Field
                  label={t('reg.proof.receipt')}
                  optional
                  hint={t('reg.proof.receiptHint')}
                  error={err('receiptMediaId')}
                >
                  {(id) => (
                    <input
                      id={id}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      data-testid="proof-file"
                    />
                  )}
                </Field>
                {send.error && send.error.issues.length === 0 ? (
                  <p
                    role="alert"
                    className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink"
                    data-testid="proof-error"
                  >
                    {send.error.message}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  loading={send.isPending}
                  className="w-full"
                  data-testid="proof-submit"
                >
                  {t('reg.proof.submit')}
                </Button>
              </form>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function PayCard({
  o,
  requote,
  requoting,
  requoteError,
}: {
  o: OrderDto;
  requote: () => void;
  requoting: boolean;
  requoteError?: string;
}) {
  const card = o.instructions?.cardNumber.replace(/(\d{4})(?=\d)/g, '$1 ') ?? '';
  return (
    <Card className="space-y-4 p-5" data-testid="pay-card">
      {o.paymentMethod === 'CARD_TO_CARD' ? (
        <>
          <div>
            <p className="text-sm text-ink-muted">{t('reg.pay.amount')}</p>
            <p className="tabular text-3xl font-semibold text-ink" data-testid="pay-amount">
              {o.amountIrr ? formatToman(o.amountIrr) : '–'}
            </p>
            <p className="tabular text-xs text-ink-muted">
              {formatEur(o.priceEur)} ·{' '}
              {o.eurIrrRate
                ? t('reg.pay.rate', { rate: formatNumber(irrToToman(o.eurIrrRate), 0) })
                : null}
            </p>
          </div>
          {o.expired ? (
            <div className="space-y-2" data-testid="quote-expired">
              <p className="text-sm text-warning-ink">{t('reg.pay.expired')}</p>
              <Button onClick={requote} loading={requoting} data-testid="requote">
                {t('reg.pay.newPrice')}
              </Button>
              {requoteError ? <p className="text-sm text-danger-ink">{requoteError}</p> : null}
            </div>
          ) : o.status === 'QUOTED' ? (
            <p className="text-sm text-ink-muted">
              {t('reg.pay.validFor')} <Countdown order={o} />
            </p>
          ) : null}
          {o.instructions ? (
            <dl className="space-y-2 rounded-lg bg-surface-muted p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <dt className="text-xs text-ink-faint">{t('reg.pay.card')}</dt>
                  <dd
                    className="tabular text-lg font-semibold"
                    dir="ltr"
                    data-testid="pay-card-number"
                  >
                    {card}
                  </dd>
                </div>
                <CopyButton value={o.instructions.cardNumber} label={t('reg.pay.copy')} />
              </div>
              <div>
                <dt className="text-xs text-ink-faint">{t('reg.pay.holder')}</dt>
                <dd>{o.instructions.holderName}</dd>
              </div>
              {o.instructions.iban ? (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <dt className="text-xs text-ink-faint">{t('reg.pay.iban')}</dt>
                    <dd className="tabular" dir="ltr">
                      {o.instructions.iban}
                    </dd>
                  </div>
                  <CopyButton value={o.instructions.iban} label={t('reg.pay.copy')} />
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="text-sm text-warning-ink">{t('reg.pay.noCard')}</p>
          )}
        </>
      ) : (
        <>
          <div>
            <p className="text-sm text-ink-muted">{t('reg.pay.amount')}</p>
            <p className="tabular text-3xl font-semibold text-ink">{formatEur(o.priceEur)}</p>
          </div>
          <p className="whitespace-pre-line text-sm text-ink" data-testid="manual-instructions">
            {o.manualInstructions || t('reg.pay.noInstructions')}
          </p>
        </>
      )}
    </Card>
  );
}
