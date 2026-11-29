import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import {
  formatEur,
  normalizeDigits,
  type PublicRegistrationDto,
  type RegisterResultDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Button,
  Checkbox,
  Field,
  Input,
  ME_KEY,
  Select,
  Spinner,
  t,
  useDebounced,
  useDocumentTitle,
  contactHref,
  useSite,
} from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';
import { solveChallenge, type Challenge } from './captcha';

type Avail = 'idle' | 'checking' | 'free' | 'taken';

/** "Is it free?" check while typing (debounced; the server checks again on submit). */
function useAvailability(
  field: 'username' | 'phone' | 'nationalId',
  value: string,
  extra = '',
  minLength = 3,
): Avail {
  const v = useDebounced(value.trim(), 450);
  const q = useQuery({
    queryKey: ['avail', field, v, extra],
    queryFn: () =>
      api<{ available: boolean }>(
        `/public/availability?field=${field}&value=${encodeURIComponent(v)}${extra}`,
      ),
    enabled: v.length >= minLength,
    retry: false,
    staleTime: 30_000,
  });
  if (v.length < minLength) return 'idle';
  if (q.isFetching) return 'checking';
  if (!q.data) return 'idle';
  return q.data.available ? 'free' : 'taken';
}

function AvailBadge({ state }: { state: Avail }) {
  if (state === 'checking')
    return <Loader2 className="h-4 w-4 animate-spin text-ink-faint" aria-hidden />;
  if (state === 'free')
    return (
      <span
        className="inline-flex items-center gap-1 text-xs text-success-ink"
        data-testid="avail-free"
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('reg.available')}
      </span>
    );
  if (state === 'taken')
    return (
      <span
        className="inline-flex items-center gap-1 text-xs text-danger-ink"
        data-testid="avail-taken"
      >
        <XCircle className="h-4 w-4" aria-hidden /> {t('reg.taken')}
      </span>
    );
  return null;
}

function ToPricing() {
  useEffect(() => window.location.replace('/#pricing'), []);
  return (
    <Shell>
      <Spinner />
    </Shell>
  );
}

export function RegisterPage() {
  useDocumentTitle(t('reg.title'), t('app.candidateDocTitle'));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const info = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
  });
  const [f, setF] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    nationalIdType: 'IR_NATIONAL' as 'IR_NATIONAL' | 'FOREIGN',
    nationalId: '',
    email: '',
    universityId: '',
    universityOther: '',
    username: '',
    password: '',
    confirmPassword: '',
    planId: '',
    paymentMethod: 'CARD_TO_CARD' as 'CARD_TO_CARD' | 'MANUAL_OTHER',
    acceptTerms: false,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const d = info.data;
    if (!d) return;
    setF((x) => ({
      ...x,
      planId: x.planId || d.plans[0]?.id || '',
      paymentMethod: d.cardAvailable ? x.paymentMethod : 'MANUAL_OTHER',
    }));
  }, [info.data]);

  const userAvail = useAvailability('username', f.username.toLowerCase());
  const phoneAvail = useAvailability('phone', f.phone, '', 8);
  const idAvail = useAvailability(
    'nationalId',
    f.nationalId,
    `&nationalIdType=${f.nationalIdType}`,
    5,
  );

  const submit = useMutation<RegisterResultDto, ApiError>({
    mutationFn: async () => {
      setProgress(0);
      try {
        const ch = await api<Challenge>('/public/captcha');
        const captcha = await solveChallenge(ch, setProgress);
        return await api<RegisterResultDto>('/public/register', {
          method: 'POST',
          body: {
            ...f,
            email: f.email.trim(),
            universityId: f.universityId || null,
            universityOther: f.universityId ? null : f.universityOther.trim() || null,
            captcha,
          },
        });
      } finally {
        setProgress(null);
      }
    },
    onSuccess: async () => {
      // Sign in straight away so the payer lands on the payment page.
      await api('/auth/login', {
        method: 'POST',
        body: { username: f.username.trim().toLowerCase(), password: f.password, app: 'candidate' },
      });
      await qc.invalidateQueries({ queryKey: ME_KEY });
      navigate('/registration', { replace: true });
    },
  });
  const site = useSite();
  const contact = contactHref(site.contact);
  const err = (p: string) => submit.error?.fieldError(p);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  if (info.isLoading)
    return (
      <Shell>
        <Spinner />
      </Shell>
    );
  const d = info.data;
  // CR-03: while sign-up is closed this address leads to the pricing section (accounts are made on Telegram)
  if (d && !d.open && d.reason !== 'OTHER_REGION') return <ToPricing />;
  if (!d || !d.open) {
    return (
      <Shell>
        <div className="card p-6 text-center" data-testid="reg-closed">
          <p className="font-semibold text-ink">{t('reg.closedTitle')}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {d?.reason === 'OTHER_REGION' && d.peerUrl ? (
              <>
                {t('reg.useMainSite')}{' '}
                <a className="text-brand-ink" href={`${d.peerUrl}/register`} rel="noopener">
                  {d.peerUrl.replace(/^https?:\/\//, '')}
                </a>
              </>
            ) : (
              t('reg.closedBody')
            )}
          </p>
          {contact && d?.reason !== 'OTHER_REGION' ? (
            <a
              href={contact}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 block text-sm font-semibold text-brand-ink"
              data-testid="reg-contact"
            >
              {site.content.pricing.contactCta}
            </a>
          ) : null}
          <Link to="/login" className="mt-4 inline-block text-sm font-medium text-brand-ink">
            {t('reg.haveAccount')}
          </Link>
        </div>
      </Shell>
    );
  }
  const plan = d.plans.find((p) => p.id === f.planId);
  return (
    <Shell>
      <form
        onSubmit={onSubmit}
        noValidate
        className="card space-y-5 p-6"
        data-testid="register-form"
      >
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('reg.title')}</h1>
          <p className="text-sm text-ink-muted">{t('reg.sub')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('reg.firstName')} error={err('firstName')}>
            {(id) => (
              <Input
                id={id}
                value={f.firstName}
                onChange={(e) => set('firstName', e.target.value)}
                autoComplete="given-name"
              />
            )}
          </Field>
          <Field label={t('reg.lastName')} error={err('lastName')}>
            {(id) => (
              <Input
                id={id}
                value={f.lastName}
                onChange={(e) => set('lastName', e.target.value)}
                autoComplete="family-name"
              />
            )}
          </Field>
          <Field
            label={t('reg.phone')}
            error={err('phone')}
            hint={<AvailBadge state={phoneAvail} />}
          >
            {(id) => (
              <Input
                id={id}
                inputMode="tel"
                dir="ltr"
                placeholder="0912 123 4567"
                value={f.phone}
                onChange={(e) => set('phone', normalizeDigits(e.target.value))}
                autoComplete="tel"
              />
            )}
          </Field>
          <Field label={t('reg.email')} optional error={err('email')}>
            {(id) => (
              <Input
                id={id}
                type="email"
                dir="ltr"
                value={f.email}
                onChange={(e) => set('email', e.target.value)}
                autoComplete="email"
              />
            )}
          </Field>
          <Field label={t('reg.idType')}>
            {(id) => (
              <Select
                id={id}
                value={f.nationalIdType}
                onChange={(e) => set('nationalIdType', e.target.value as 'IR_NATIONAL' | 'FOREIGN')}
                data-testid="id-type"
              >
                <option value="IR_NATIONAL">{t('reg.idType.national')}</option>
                <option value="FOREIGN">{t('reg.idType.foreign')}</option>
              </Select>
            )}
          </Field>
          <Field
            label={f.nationalIdType === 'IR_NATIONAL' ? t('reg.nationalId') : t('reg.passport')}
            error={err('nationalId')}
            hint={<AvailBadge state={idAvail} />}
          >
            {(id) => (
              <Input
                id={id}
                dir="ltr"
                inputMode={f.nationalIdType === 'IR_NATIONAL' ? 'numeric' : 'text'}
                value={f.nationalId}
                onChange={(e) => set('nationalId', normalizeDigits(e.target.value))}
                data-testid="national-id"
              />
            )}
          </Field>
          <Field label={t('reg.university')} error={err('universityId')}>
            {(id) => (
              <Select
                id={id}
                value={f.universityId}
                onChange={(e) => set('universityId', e.target.value)}
                data-testid="university"
              >
                <option value="">{t('reg.universityOther')}</option>
                {d.universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.city ? ` — ${u.city}` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {!f.universityId ? (
            <Field label={t('reg.universityName')} optional>
              {(id) => (
                <Input
                  id={id}
                  value={f.universityOther}
                  onChange={(e) => set('universityOther', e.target.value)}
                />
              )}
            </Field>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('auth.username')}
            error={err('username')}
            hint={<AvailBadge state={userAvail} />}
          >
            {(id) => (
              <Input
                id={id}
                dir="ltr"
                value={f.username}
                onChange={(e) => set('username', e.target.value)}
                autoComplete="username"
                data-testid="reg-username"
              />
            )}
          </Field>
          <span className="hidden sm:block" />
          <Field label={t('auth.password')} error={err('password')} hint={t('reg.passwordHint')}>
            {(id) => (
              <Input
                id={id}
                type="password"
                value={f.password}
                onChange={(e) => set('password', e.target.value)}
                autoComplete="new-password"
                data-testid="reg-password"
              />
            )}
          </Field>
          <Field label={t('reg.confirmPassword')} error={err('confirmPassword')}>
            {(id) => (
              <Input
                id={id}
                type="password"
                value={f.confirmPassword}
                onChange={(e) => set('confirmPassword', e.target.value)}
                autoComplete="new-password"
                data-testid="reg-confirm"
              />
            )}
          </Field>
        </div>

        <div className="space-y-3">
          <Field label={t('reg.plan')} error={err('planId')}>
            {(id) => (
              <Select
                id={id}
                value={f.planId}
                onChange={(e) => set('planId', e.target.value)}
                data-testid="reg-plan"
              >
                {d.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} — {formatEur(p.priceEur)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {plan?.description ? <p className="text-sm text-ink-muted">{plan.description}</p> : null}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-ink">{t('reg.method')}</legend>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="method"
                checked={f.paymentMethod === 'CARD_TO_CARD'}
                disabled={!d.cardAvailable}
                onChange={() => set('paymentMethod', 'CARD_TO_CARD')}
                data-testid="method-card"
              />
              <span>
                {t('reg.method.card')}
                {!d.cardAvailable ? (
                  <span className="block text-xs text-warning-ink">{t('reg.method.cardDown')}</span>
                ) : null}
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="method"
                checked={f.paymentMethod === 'MANUAL_OTHER'}
                onChange={() => set('paymentMethod', 'MANUAL_OTHER')}
                data-testid="method-other"
              />
              <span>{t('reg.method.other')}</span>
            </label>
          </fieldset>
        </div>

        <div className="space-y-2">
          <Checkbox
            label={
              <>
                {t('reg.accept')}{' '}
                <Link
                  to="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-ink underline"
                >
                  {t('reg.terms')}
                </Link>{' '}
                {t('reg.and')}{' '}
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-ink underline"
                >
                  {t('reg.privacy')}
                </Link>
              </>
            }
            checked={f.acceptTerms}
            onChange={(e) => set('acceptTerms', e.target.checked)}
            data-testid="accept-terms"
          />
          {err('acceptTerms') ? (
            <p className="text-xs text-danger-ink">{err('acceptTerms')}</p>
          ) : null}
        </div>

        {submit.error && submit.error.issues.length === 0 ? (
          <p
            role="alert"
            className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink"
            data-testid="reg-error"
          >
            {submit.error.message}
          </p>
        ) : null}
        {err('captcha') ? <p className="text-sm text-danger-ink">{err('captcha')}</p> : null}

        <Button
          type="submit"
          loading={submit.isPending}
          className="w-full"
          data-testid="reg-submit"
        >
          {progress !== null
            ? t('reg.checking', { n: Math.round(progress * 100) })
            : t('reg.submit')}
        </Button>
        <p className="text-center text-sm text-ink-muted">
          <Link to="/login" className="font-medium text-brand-ink hover:text-brand-ink">
            {t('reg.haveAccount')}
          </Link>
        </p>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-surface-muted px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        {children}
      </div>
    </div>
  );
}
