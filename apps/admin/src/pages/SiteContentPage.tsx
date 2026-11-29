import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  SITE_LANGS,
  type ResultsRules,
  type SiteContact,
  type SiteContent,
  type SiteFlags,
  type SiteLang,
  type SiteSection,
} from '@imat/shared';
import {
  api,
  ApiError,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageHeader,
  SITE_PREVIEW_KEY,
  SITE_PREVIEW_PATH,
  Spinner,
  Textarea,
  t,
  useDocumentTitle,
  useToast,
} from '@imat/ui';

interface EditorData {
  lang: SiteLang;
  content: SiteContent;
  defaults: SiteContent;
  contact: SiteContact;
  flags: SiteFlags;
}

const LANG_NAMES: Record<SiteLang, string> = { en: 'English', fa: 'فارسی (Persian)' };

const SECTIONS: Record<SiteSection, { title: string; help?: string }> = {
  hero: { title: 'Top of the home page' },
  marquee: { title: 'Moving subject strip', help: 'One item per line.' },
  howItWorks: { title: '“How it works” steps' },
  examRoom: { title: 'Exam room heading' },
  results: { title: 'Report card heading' },
  features: { title: '“Why Exam Abad” cards' },
  pricing: {
    title: 'Pricing',
    help: 'No price is shown unless the "Show plan prices" switch is on. "What you get": one line each.',
  },
  faq: { title: 'Questions and answers' },
  finalCta: { title: 'Bottom call to action' },
  footer: { title: 'Footer' },
  potato: { title: 'Potato bubble', help: 'The greeting and the tips it says. One tip per line.' },
  messages: { title: 'Messages' },
};

const LABELS: Record<string, string> = {
  title: 'Title',
  ctaLabel: 'Button text',
  items: 'Items',
  eyebrow: 'Small heading',
  accent: 'Words of the title shown in gold',
  body: 'Text',
  planName: 'Card title',
  headline: 'Large line instead of a price',
  payNote: 'How one can pay',
  contactText: 'Contact line',
  contactCta: 'Contact button text',
  includes: 'What you get',
  button: 'Button text',
  bigText: 'Large background text',
  note: 'Line under the logo',
  greeting: 'First greeting',
  description: 'Line under the title (optional)',
  steps: 'Steps',
  cards: 'Cards',
  tips: 'Tips',
  loginHelp: 'Sign-in page: how to get an account',
  accountPending: 'Account not active yet',
};
const LONG = new Set(['body', 'payNote', 'contactText', 'loginHelp', 'accountPending', 'greeting']);

/** One item per line. The typed text is kept as is while editing; empty lines are dropped when saving. */
function LinesField({
  label,
  value,
  onChange,
  dir,
  testId,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  dir: 'ltr' | 'rtl';
  testId: string;
}) {
  return (
    <Field label={label} hint="One per line.">
      {(id) => (
        <Textarea
          id={id}
          dir={dir}
          rows={Math.min(14, Math.max(4, value.length + 1))}
          value={value.join('\n')}
          onChange={(e) => onChange(e.target.value.split('\n'))}
          data-testid={testId}
        />
      )}
    </Field>
  );
}

/** A list of two-field entries (questions, steps, cards): add, remove and reorder. */
function PairEditor({
  items,
  keys,
  max,
  name,
  onChange,
  dir,
}: {
  items: Record<string, string>[];
  keys: [string, string];
  max: number;
  name: string;
  onChange: (v: Record<string, string>[]) => void;
  dir: 'ltr' | 'rtl';
}) {
  const [a, b] = keys;
  const set = (i: number, key: string, v: string) =>
    onChange(items.map((x, j) => (j === i ? { ...x, [key]: v } : x)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {items.map((x, i) => (
        <div
          key={i}
          className="space-y-2 rounded-xl border border-line p-3"
          data-testid={`${name}-item`}
        >
          <div className="flex items-center gap-2">
            <span className="mr-auto text-xs font-semibold text-ink-faint">#{i + 1}</span>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Move up"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              icon={<ArrowUp className="h-4 w-4" />}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label="Move down"
              disabled={i === items.length - 1}
              onClick={() => move(i, 1)}
              icon={<ArrowDown className="h-4 w-4" />}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove entry ${i + 1}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              icon={<Trash2 className="h-4 w-4" />}
            />
          </div>
          <Input
            dir={dir}
            maxLength={300}
            aria-label={`${name} ${i + 1}: first line`}
            value={x[a]}
            onChange={(e) => set(i, a, e.target.value)}
          />
          <Textarea
            dir={dir}
            maxLength={2000}
            rows={3}
            aria-label={`${name} ${i + 1}: text`}
            value={x[b]}
            onChange={(e) => set(i, b, e.target.value)}
          />
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        icon={<Plus className="h-4 w-4" />}
        disabled={items.length >= max}
        onClick={() => onChange([...items, { [a]: '', [b]: '' }])}
        data-testid={`${name}-add`}
      >
        {t('common.add')}
      </Button>
    </div>
  );
}

/** section.key → the two fields of one entry and how many entries are allowed */
const PAIRS: Record<string, { keys: [string, string]; max: number; name: string }> = {
  'faq.items': { keys: ['q', 'a'], max: 30, name: 'faq' },
  'howItWorks.steps': { keys: ['title', 'text'], max: 6, name: 'step' },
  'features.cards': { keys: ['title', 'text'], max: 8, name: 'card' },
};

/** Drops empty lines and unfinished questions before the document is sent. */
function tidy(c: SiteContent): SiteContent {
  const lines = (v: string[]) => v.map((x) => x.trim()).filter(Boolean);
  return {
    ...c,
    marquee: { items: lines(c.marquee.items) },
    pricing: { ...c.pricing, includes: lines(c.pricing.includes) },
    potato: { ...c.potato, tips: lines(c.potato.tips) },
    faq: { ...c.faq, items: c.faq.items.filter((x) => x.q.trim() || x.a.trim()) },
    howItWorks: {
      ...c.howItWorks,
      steps: c.howItWorks.steps.filter((x) => x.title.trim() || x.text.trim()),
    },
    features: {
      ...c.features,
      cards: c.features.cards.filter((x) => x.title.trim() || x.text.trim()),
    },
  };
}

/** CR-03: how report cards turn answers into percentages and status words. */
function ResultsRulesCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['results-rules'],
    queryFn: () => api<ResultsRules>('/admin/site/results-rules'),
    refetchOnWindowFocus: false,
  });
  const [form, setForm] = useState<Record<keyof ResultsRules, string> | null>(null);
  const show = (v: ResultsRules) =>
    ({
      negativeRatio: String(Math.round(v.negativeRatio * 10000) / 10000),
      fairFrom: String(v.fairFrom),
      goodFrom: String(v.goodFrom),
      excellentFrom: String(v.excellentFrom),
    }) as Record<keyof ResultsRules, string>;
  useEffect(() => {
    if (q.data) setForm(show(q.data));
  }, [q.data]);
  const save = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const ratio = Number(form!.negativeRatio);
      return api('/admin/site/results-rules', {
        method: 'PUT',
        body: {
          // the rounded IMAT ratio shown in the box stays the exact 0.4 / 1.5
          negativeRatio: Math.abs(ratio - 0.4 / 1.5) < 0.0001 ? 0.4 / 1.5 : ratio,
          fairFrom: Number(form!.fairFrom),
          goodFrom: Number(form!.goodFrom),
          excellentFrom: Number(form!.excellentFrom),
        },
      });
    },
    onSuccess: () => {
      toast.success('Saved. Report cards use these values from now on.');
      void qc.invalidateQueries({ queryKey: ['results-rules'] });
    },
    onError: (e) => toast.error(e.issues[0]?.message ?? e.message),
  });
  if (!form) return null;
  const field = (key: keyof ResultsRules, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => (
        <Input
          id={id}
          dir="ltr"
          inputMode="decimal"
          value={form[key]}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          data-testid={`rules-${key}`}
        />
      )}
    </Field>
  );
  return (
    <Card className="mb-6 space-y-4 p-5" data-testid="results-rules">
      <h2 className="font-semibold text-ink">Report card rules</h2>
      <p className="text-sm text-ink-muted">
        Percentage = (correct − wrong × ratio) ÷ questions × 100. The IMAT ratio is 0.4 ÷ 1.5 ≈
        0.2667; the old site used 0.25. The IMAT score itself does not change.
      </p>
      <div className="grid gap-4 md:grid-cols-4">
        {field('negativeRatio', 'Negative ratio')}
        {field('fairFrom', '“Fair” from %', 'Below it: Weak')}
        {field('goodFrom', '“Good” from %')}
        {field('excellentFrom', '“Excellent” from %')}
      </div>
      <Button loading={save.isPending} onClick={() => save.mutate()} data-testid="save-rules">
        {t('common.save')}
      </Button>
    </Card>
  );
}

export function SiteContentPage() {
  useDocumentTitle(t('nav.siteContent'), t('app.adminDocTitle'));
  const qc = useQueryClient();
  const toast = useToast();
  const [lang, setLang] = useState<SiteLang>('en');
  const q = useQuery({
    queryKey: ['site-editor', lang],
    queryFn: () => api<EditorData>(`/admin/site/${lang}`),
    refetchOnWindowFocus: false,
  });
  const [content, setContent] = useState<SiteContent | null>(null);
  const [contact, setContact] = useState<SiteContact | null>(null);
  const [flags, setFlags] = useState<SiteFlags | null>(null);
  useEffect(() => {
    if (!q.data) return;
    setContent(q.data.content);
    setContact(q.data.contact);
    setFlags(q.data.flags);
  }, [q.data]);

  const saved = () => {
    toast.success('Saved. The site shows it within a few seconds.');
    void qc.invalidateQueries({ queryKey: ['site-editor'] });
  };
  const saveContent = useMutation<unknown, ApiError>({
    mutationFn: () =>
      api(`/admin/site/content/${lang}`, { method: 'PUT', body: { content: tidy(content!) } }),
    onSuccess: saved,
  });
  const saveSettings = useMutation<unknown, ApiError>({
    mutationFn: () => api('/admin/site/settings', { method: 'PUT', body: { contact, flags } }),
    onSuccess: saved,
    onError: (e) => toast.error(e.issues[0]?.message ?? e.message),
  });

  if (q.error) return <p className="text-danger-ink">{q.error.message}</p>;
  if (!q.data || !content || !contact || !flags) return <Spinner />;
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const contactField = (key: keyof SiteContact, label: string, placeholder: string) => (
    <Field label={label} error={saveSettings.error?.fieldError(`contact.${key}`)}>
      {(id) => (
        <Input
          id={id}
          dir="ltr"
          placeholder={placeholder}
          value={contact[key]}
          onChange={(e) => setContact({ ...contact, [key]: e.target.value })}
          data-testid={`contact-${key}`}
        />
      )}
    </Field>
  );
  const setField = (section: SiteSection, key: string, value: unknown) =>
    setContent({ ...content, [section]: { ...content[section], [key]: value } });

  return (
    <>
      <PageHeader
        title={t('nav.siteContent')}
        description="Everything visitors read on the public site. Changes are recorded in the audit log."
        actions={
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-ink"
          >
            <ExternalLink className="h-4 w-4" /> Open the site
          </a>
        }
      />

      <Card className="mb-6 space-y-4 p-5">
        <h2 className="font-semibold text-ink">Contact links and switches</h2>
        <p className="text-sm text-ink-muted">
          The “contact the admin” buttons use the Telegram link (or the e-mail when it is empty).
          While both are empty the buttons are hidden.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {contactField('telegramUrl', 'Admin on Telegram (link or username)', 'examabadsupport')}
          {contactField('email', 'Contact e-mail', 'team@example.com')}
          {contactField('telegramChannelUrl', 'Telegram channel', 'https://t.me/channel')}
          {contactField('instagramUrl', 'Instagram', 'https://instagram.com/page')}
        </div>
        <div className="flex flex-col items-start gap-2">
          <Checkbox
            label="Offer a Persian interface (exam questions stay in English)"
            checked={flags.persianUi}
            onChange={(e) => setFlags({ ...flags, persianUi: e.target.checked })}
          />
          <Checkbox
            label="Show plan prices on the home page"
            checked={flags.showPrices}
            onChange={(e) => setFlags({ ...flags, showPrices: e.target.checked })}
          />
        </div>
        <p className="text-xs text-ink-muted">
          Online sign-up and card-to-card payment are switched on or off under Registration →
          Settings (off by default).
        </p>
        <Button
          loading={saveSettings.isPending}
          onClick={() => saveSettings.mutate()}
          data-testid="save-site-settings"
        >
          {t('common.save')}
        </Button>
      </Card>

      <ResultsRulesCard />

      <div className="mb-4 flex gap-2" role="tablist" aria-label="Language of the texts">
        {SITE_LANGS.map((l) => (
          <Button
            key={l}
            role="tab"
            aria-selected={l === lang}
            variant={l === lang ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setContent(null);
              setLang(l);
            }}
            data-testid={`content-lang-${l}`}
          >
            {LANG_NAMES[l]}
          </Button>
        ))}
      </div>

      <div className="space-y-4">
        {(Object.keys(SECTIONS) as SiteSection[]).map((section) => (
          <Card key={section} className="p-5" data-testid={`section-${section}`}>
            <details open={section === 'hero' || section === 'pricing'}>
              <summary className="cursor-pointer font-semibold text-ink">
                {SECTIONS[section].title}
              </summary>
              <div className="mt-4 space-y-4">
                {SECTIONS[section].help ? (
                  <p className="text-sm text-ink-muted">{SECTIONS[section].help}</p>
                ) : null}
                {Object.entries(content[section] as Record<string, unknown>).map(([key, value]) => {
                  const label = LABELS[key] ?? key;
                  const testId = `content-${section}-${key}`;
                  const pair = PAIRS[`${section}.${key}`];
                  if (pair) {
                    return (
                      <PairEditor
                        key={key}
                        {...pair}
                        items={value as Record<string, string>[]}
                        dir={dir}
                        onChange={(v) => setField(section, key, v)}
                      />
                    );
                  }
                  if (Array.isArray(value)) {
                    return (
                      <LinesField
                        key={key}
                        label={label}
                        value={value as string[]}
                        dir={dir}
                        testId={testId}
                        onChange={(v) => setField(section, key, v)}
                      />
                    );
                  }
                  const long = LONG.has(key);
                  return (
                    <Field key={key} label={label}>
                      {(id) =>
                        long ? (
                          <Textarea
                            id={id}
                            dir={dir}
                            rows={3}
                            maxLength={2000}
                            value={value as string}
                            onChange={(e) => setField(section, key, e.target.value)}
                            data-testid={testId}
                          />
                        ) : (
                          <Input
                            id={id}
                            dir={dir}
                            maxLength={300}
                            value={value as string}
                            onChange={(e) => setField(section, key, e.target.value)}
                            data-testid={testId}
                          />
                        )
                      }
                    </Field>
                  );
                })}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => setContent({ ...content, [section]: q.data!.defaults[section] })}
                >
                  Restore the original text of this part
                </Button>
              </div>
            </details>
          </Card>
        ))}
      </div>

      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-line bg-surface-muted/95 p-3 backdrop-blur">
        {saveContent.error ? (
          <p role="alert" className="mr-auto text-sm text-danger-ink">
            {saveContent.error.issues[0]
              ? `${saveContent.error.issues[0].path.replace('content.', '')}: ${saveContent.error.issues[0].message}`
              : saveContent.error.message}
          </p>
        ) : null}
        <Button
          variant="secondary"
          onClick={() => {
            try {
              localStorage.setItem(
                SITE_PREVIEW_KEY,
                JSON.stringify({ lang, content: tidy(content), contact, flags }),
              );
              window.open(SITE_PREVIEW_PATH, 'ea-site-preview');
            } catch {
              toast.error('The browser did not allow the preview.');
            }
          }}
          data-testid="preview-site-content"
        >
          Preview
        </Button>
        <Button
          loading={saveContent.isPending}
          onClick={() => saveContent.mutate()}
          data-testid="save-site-content"
        >
          Save the {LANG_NAMES[lang]} texts
        </Button>
      </div>
    </>
  );
}
