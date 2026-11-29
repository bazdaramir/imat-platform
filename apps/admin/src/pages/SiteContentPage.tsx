import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  SITE_LANGS,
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

function FaqEditor({
  items,
  onChange,
  dir,
}: {
  items: SiteContent['faq']['items'];
  onChange: (v: SiteContent['faq']['items']) => void;
  dir: 'ltr' | 'rtl';
}) {
  const set = (i: number, patch: Partial<{ q: string; a: string }>) =>
    onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {items.map((x, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-line p-3" data-testid="faq-item">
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
              aria-label="Remove question"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              icon={<Trash2 className="h-4 w-4" />}
            />
          </div>
          <Input
            dir={dir}
            aria-label={`Question ${i + 1}`}
            value={x.q}
            onChange={(e) => set(i, { q: e.target.value })}
          />
          <Textarea
            dir={dir}
            aria-label={`Answer ${i + 1}`}
            rows={3}
            value={x.a}
            onChange={(e) => set(i, { a: e.target.value })}
          />
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        icon={<Plus className="h-4 w-4" />}
        onClick={() => onChange([...items, { q: '', a: '' }])}
        data-testid="faq-add"
      >
        {t('common.add')}
      </Button>
    </div>
  );
}

/** Drops empty lines and unfinished questions before the document is sent. */
function tidy(c: SiteContent): SiteContent {
  const lines = (v: string[]) => v.map((x) => x.trim()).filter(Boolean);
  return {
    ...c,
    marquee: { items: lines(c.marquee.items) },
    pricing: { ...c.pricing, includes: lines(c.pricing.includes) },
    potato: { ...c.potato, tips: lines(c.potato.tips) },
    faq: { items: c.faq.items.filter((x) => x.q.trim() || x.a.trim()) },
  };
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
          {contactField('telegramUrl', 'Admin on Telegram', 'https://t.me/admin_id')}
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
                {section === 'faq' ? (
                  <FaqEditor
                    items={content.faq.items}
                    dir={dir}
                    onChange={(v) => setField('faq', 'items', v)}
                  />
                ) : (
                  Object.entries(content[section] as Record<string, unknown>).map(
                    ([key, value]) => {
                      const label = LABELS[key] ?? key;
                      const testId = `content-${section}-${key}`;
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
                      return (
                        <Field key={key} label={label}>
                          {(id) =>
                            LONG.has(key) ? (
                              <Textarea
                                id={id}
                                dir={dir}
                                rows={3}
                                value={value as string}
                                onChange={(e) => setField(section, key, e.target.value)}
                                data-testid={testId}
                              />
                            ) : (
                              <Input
                                id={id}
                                dir={dir}
                                value={value as string}
                                onChange={(e) => setField(section, key, e.target.value)}
                                data-testid={testId}
                              />
                            )
                          }
                        </Field>
                      );
                    },
                  )
                )}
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
