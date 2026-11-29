import { z } from 'zod';
import './zod-config';

/**
 * Every piece of public text the client may want to change without a developer (CR-02, client feedback Nov 2026):
 * one document per language, stored in the `settings` table ("site.content.<lang>") and edited in the admin panel.
 * The front end never hard-codes these strings: it uses what the server sends, and falls back to these defaults.
 */
export const SITE_LANGS = ['en', 'fa'] as const;
export type SiteLang = (typeof SITE_LANGS)[number];

const line = z.string().trim().max(300);
const para = z.string().trim().max(2000);
const list = (max: number) => z.array(line.min(1)).max(max);

export const siteContentSchema = z.object({
  hero: z.object({ title: line.min(1), ctaLabel: line.min(1) }),
  marquee: z.object({ items: list(30) }),
  pricing: z.object({
    eyebrow: line,
    title: line.min(1),
    /** Words of the title drawn in gold. */
    accent: line,
    body: para,
    planName: line,
    headline: line,
    payNote: para,
    contactText: para,
    contactCta: line.min(1),
    includes: list(15),
  }),
  faq: z.object({
    items: z.array(z.object({ q: line.min(1), a: para.min(1) })).max(30),
  }),
  finalCta: z.object({
    title: line.min(1),
    accent: line,
    body: para,
    button: line.min(1),
    bigText: line,
  }),
  footer: z.object({ note: line }),
  potato: z.object({ greeting: line.min(1), tips: list(40) }),
  messages: z.object({ loginHelp: para, accountPending: para }),
});
export type SiteContent = z.infer<typeof siteContentSchema>;
export type SiteSection = keyof SiteContent;

const contactUrl = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === '' || /^https:\/\/[^\s]+$/i.test(v),
    'Use a full link that starts with https:// (or leave it empty)',
  );

export const siteContactSchema = z.object({
  /** e.g. https://t.me/the_admin_id */
  telegramUrl: contactUrl,
  email: z.union([z.literal(''), z.string().trim().email().max(200)]),
  instagramUrl: contactUrl,
  telegramChannelUrl: contactUrl,
});
export type SiteContact = z.infer<typeof siteContactSchema>;

export const siteFlagsSchema = z.object({
  /** Show the Persian / English switch to visitors and candidates (the exam text always stays English). */
  persianUi: z.boolean(),
  /** Show plan prices on the public page. Off: "prices vary, contact the admin". */
  showPrices: z.boolean(),
});
export type SiteFlags = z.infer<typeof siteFlagsSchema>;

export const DEFAULT_CONTACT: SiteContact = {
  telegramUrl: '',
  email: '',
  instagramUrl: '',
  telegramChannelUrl: '',
};
export const DEFAULT_FLAGS: SiteFlags = { persianUi: false, showPrices: false };

export interface PublicSiteDto {
  lang: SiteLang;
  content: SiteContent;
  contact: SiteContact;
  flags: SiteFlags;
}

const EN: SiteContent = {
  hero: { title: 'Exam Abad', ctaLabel: 'Join the mocks' },
  marquee: {
    items: [
      'Biology',
      'Chemistry',
      'Physics',
      'Mathematics',
      'Logical reasoning',
      'Reading skills',
      'General knowledge',
      '60 questions',
      '100 minutes',
      '+1.5 / −0.4',
    ],
  },
  pricing: {
    eyebrow: 'Pricing',
    title: 'Pay in euro or in Toman.',
    accent: 'Toman.',
    body: 'Costs vary: partner IMAT teachers give their students different discounts, which the team checks personally. For the exact price and to sign up, contact the admin.',
    planName: 'Mock exam plan',
    headline: 'Prices vary',
    payNote: 'You can pay in euro or in Toman.',
    contactText: 'For details, contact the admin.',
    contactCta: 'Contact the admin on Telegram',
    includes: [
      'Every mock exam in your plan, in the official format',
      'Report card, rank and class average after each mock',
      'Question-by-question review with explanations',
      'Video analysis of the exams',
      'Access from Iran without a VPN, and from abroad',
    ],
  },
  faq: {
    items: [
      {
        q: 'Is it really the IMAT format?',
        a: 'Yes: 60 five-option questions in 100 minutes, +1.5 for a correct answer, −0.4 for a wrong one and 0 for a blank — with the official sections. Some exams may use other modes; each exam page tells you its rules.',
      },
      {
        q: 'Do I need a VPN in Iran?',
        a: 'No. The main server is hosted in Iran on a .ir address, so it keeps working even during national-internet periods.',
      },
      {
        q: 'I live outside Iran. Can I take the mocks?',
        a: 'Yes. Contact the admin: your account is set up so you can take the exams from abroad.',
      },
      {
        q: 'How do I sign up?',
        a: 'Send a message to the admin on Telegram. After the details are agreed, the exam team creates your account and sends you your username and password.',
      },
      {
        q: 'How do I pay?',
        a: 'You can pay in euro or in Toman. Costs vary (for example with discounts from partner teachers), so the admin tells you the exact amount and how to pay.',
      },
      {
        q: 'What happens if my internet drops mid-exam?',
        a: "Every answer is saved on the server as you click. If you lose connection, keep answering — changes sync when you're back. You can even close the browser and resume within your remaining time.",
      },
      {
        q: 'When do I see my results?',
        a: 'For main exams, report cards and ranks are published for everyone at a set time after the exam window closes. Instant exams and make-up exams show your report card right after you submit.',
      },
      {
        q: 'I forgot my password.',
        a: 'Ask the exam team: they can issue a temporary password, and you will be asked to choose your own the first time you sign in.',
      },
    ],
  },
  finalCta: {
    title: 'Your next mock starts here.',
    accent: 'mock',
    body: 'Practise under real conditions, see exactly where you lose points, and walk into the IMAT knowing the drill.',
    button: 'Contact the admin',
    bigText: 'see you in Italy · see you in Italy',
  },
  footer: { note: 'IMAT mock exams online' },
  potato: {
    greeting: "Hi! I'm the Exam Abad potato. Ready for your next IMAT mock?",
    tips: [
      '60 questions · 100 minutes. Breathe.',
      'Blank = 0, wrong = −0.4. Guess only if you can kill two options.',
      'Biology is the biggest section. Feed your mitochondria.',
      '+1.5 per correct answer. Collect them like fries.',
      'Read the question twice, answer once.',
      'Stay calm. Potatoes never panic.',
    ],
  },
  messages: {
    loginHelp:
      'No account yet? Accounts are created by the exam team: contact the admin on Telegram.',
    accountPending: 'Your account is not active yet. Please contact the admin.',
  },
};

const FA: SiteContent = {
  hero: { title: 'Exam Abad', ctaLabel: 'شرکت در آزمون‌ها' },
  marquee: EN.marquee,
  pricing: {
    eyebrow: 'هزینه',
    title: 'پرداخت با یورو یا تومان.',
    accent: 'تومان.',
    body: 'هزینه‌ها متفاوت است: اساتید همکار IMAT برای دانشجویان خود تخفیف‌های مختلفی دارند که تیم آن‌ها را دستی بررسی می‌کند. برای اطلاع از قیمت دقیق و ثبت‌نام با ادمین تماس بگیرید.',
    planName: 'طرح آزمون آزمایشی',
    headline: 'قیمت‌ها متفاوت است',
    payNote: 'می‌توانید با یورو یا تومان پرداخت کنید.',
    contactText: 'برای جزئیات با ادمین تماس بگیرید.',
    contactCta: 'تماس با ادمین در تلگرام',
    includes: [
      'همهٔ آزمون‌های طرح شما در قالب رسمی',
      'کارنامه، رتبه و میانگین کلاس بعد از هر آزمون',
      'مرور سؤال‌به‌سؤال همراه با توضیح',
      'تحلیل ویدیویی آزمون‌ها',
      'دسترسی از داخل ایران بدون VPN و از خارج',
    ],
  },
  faq: {
    items: [
      {
        q: 'آیا واقعاً مطابق قالب IMAT است؟',
        a: 'بله: ۶۰ سؤال پنج‌گزینه‌ای در ۱۰۰ دقیقه، پاسخ درست ۱٫۵+، غلط ۰٫۴− و نزده صفر، با بخش‌های رسمی. بعضی آزمون‌ها قواعد دیگری دارند که در صفحهٔ آزمون نوشته شده است.',
      },
      {
        q: 'در ایران به VPN نیاز دارم؟',
        a: 'خیر. سرور اصلی در ایران و روی دامنهٔ .ir است، بنابراین در زمان اینترنت ملی هم کار می‌کند.',
      },
      {
        q: 'خارج از ایران هستم. می‌توانم در آزمون‌ها شرکت کنم؟',
        a: 'بله. با ادمین تماس بگیرید تا حساب شما برای شرکت از خارج تنظیم شود.',
      },
      {
        q: 'چطور ثبت‌نام کنم؟',
        a: 'در تلگرام به ادمین پیام بدهید. بعد از هماهنگی، تیم آزمون حساب شما را می‌سازد و نام کاربری و رمز را برایتان می‌فرستد.',
      },
      {
        q: 'پرداخت چگونه است؟',
        a: 'می‌توانید با یورو یا تومان پرداخت کنید. هزینه‌ها متفاوت است (مثلاً با تخفیف اساتید همکار)؛ ادمین مبلغ دقیق و روش پرداخت را به شما می‌گوید.',
      },
      {
        q: 'اگر وسط آزمون اینترنتم قطع شود چه می‌شود؟',
        a: 'هر پاسخ همان لحظه روی سرور ذخیره می‌شود. اگر اتصال قطع شد به پاسخ‌دادن ادامه دهید؛ بعد از وصل‌شدن همگام می‌شود. حتی می‌توانید مرورگر را ببندید و در زمان باقی‌مانده ادامه دهید.',
      },
      {
        q: 'کارنامه را کی می‌بینم؟',
        a: 'در آزمون‌های اصلی، کارنامه و رتبه برای همه در زمان مشخصی بعد از پایان آزمون منتشر می‌شود. آزمون‌های فوری و جبرانی بلافاصله بعد از ارسال کارنامه نشان می‌دهند.',
      },
      {
        q: 'رمزم را فراموش کرده‌ام.',
        a: 'از تیم آزمون بخواهید رمز موقت بدهد؛ در اولین ورود باید رمز خودتان را انتخاب کنید.',
      },
    ],
  },
  finalCta: {
    title: 'آزمون بعدی‌تان از همین‌جا شروع می‌شود.',
    accent: 'آزمون',
    body: 'در شرایط واقعی تمرین کنید، ببینید دقیقاً کجا نمره از دست می‌دهید و با آمادگی کامل سر IMAT بروید.',
    button: 'تماس با ادمین',
    bigText: 'see you in Italy · see you in Italy',
  },
  footer: { note: 'آزمون‌های آزمایشی آنلاین IMAT' },
  potato: EN.potato,
  messages: {
    loginHelp: 'حساب ندارید؟ حساب‌ها را تیم آزمون می‌سازد: در تلگرام به ادمین پیام بدهید.',
    accountPending: 'حساب شما هنوز فعال نیست. لطفاً با ادمین تماس بگیرید.',
  },
};

export const DEFAULT_SITE_CONTENT: Record<SiteLang, SiteContent> = { en: EN, fa: FA };

/**
 * Stored overrides merged over the defaults, section by section. A stored section that no longer matches the schema
 * (older shape) is ignored, so a bad row can never break the public page.
 */
export function mergeSiteContent(lang: SiteLang, stored: unknown): SiteContent {
  const base = DEFAULT_SITE_CONTENT[lang];
  const out = { ...base } as Record<string, unknown>;
  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(siteContentSchema.shape) as SiteSection[]) {
      const value = (stored as Record<string, unknown>)[key];
      if (value === undefined) continue;
      const merged = { ...(base[key] as object), ...(value as object) };
      const parsed = siteContentSchema.shape[key].safeParse(merged);
      if (parsed.success) out[key] = parsed.data;
    }
  }
  return out as SiteContent;
}

export const putSiteContentSchema = z.object({ content: siteContentSchema });
export const putSiteSettingsSchema = z.object({
  contact: siteContactSchema,
  flags: siteFlagsSchema,
});
