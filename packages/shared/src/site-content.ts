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
const heading = {
  eyebrow: line,
  title: line.min(1),
  /** Words of the title drawn in gold. */ accent: line,
};
const cards = (max: number) =>
  z.array(z.object({ title: line.min(1), text: para.min(1) })).max(max);

export const siteContentSchema = z.object({
  hero: z.object({ title: line.min(1), description: line, ctaLabel: line.min(1) }),
  marquee: z.object({ items: list(30) }),
  howItWorks: z.object({ ...heading, steps: cards(6) }),
  examRoom: z.object(heading),
  results: z.object({ ...heading, body: para }),
  features: z.object({ ...heading, cards: cards(8) }),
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
    eyebrow: line,
    title: line.min(1),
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
/** The Telegram address may be typed as a bare username ("examabadsupport", "@examabadsupport"). */
const telegramUrl = z
  .string()
  .trim()
  .transform((v) =>
    /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v) ? `https://t.me/${v.replace(/^@/, '')}` : v,
  )
  .pipe(contactUrl);

export const siteContactSchema = z.object({
  /** e.g. https://t.me/the_admin_id (or just the username) */
  telegramUrl,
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
  telegramUrl: 'https://t.me/examabadsupport',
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
  hero: { title: 'Exam Abad', description: '', ctaLabel: 'Get an account' },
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
  howItWorks: {
    eyebrow: 'How it works',
    title: 'From your first message to your rank in four steps.',
    accent: 'rank',
    steps: [
      {
        title: 'See the format',
        text: '60 questions, 100 minutes and the official IMAT sections and scoring. Try the sample exam room on this page.',
      },
      {
        title: 'Message us on Telegram',
        text: 'Message us on Telegram — we create your account.',
      },
      {
        title: 'Sit a real-format mock',
        text: 'Same sections, timing and scoring as the official IMAT. Your answers save instantly — even if the internet drops.',
      },
      {
        title: 'Get your report card',
        text: 'Score per subject, your rank among all candidates, and a full review with explanations.',
      },
    ],
  },
  examRoom: {
    eyebrow: 'The exam room',
    title: 'Feels like the real thing. Saves like a vault.',
    accent: 'vault.',
  },
  results: {
    eyebrow: 'Report card',
    title: 'Know exactly where your points go.',
    accent: 'points',
    body: 'Score, rank and the class average for every mock, broken down by subject — plus a question-by-question review with the correct answer and explanation.',
  },
  features: {
    eyebrow: 'Why Exam Abad',
    title: 'Built for IMAT candidates. Not a generic quiz site.',
    accent: 'IMAT',
    cards: [
      {
        title: 'Never lose an answer',
        text: 'Instant server saves with an offline queue. Close the tab, come back, continue.',
      },
      {
        title: 'No VPN needed',
        text: 'Main server in Iran on a .ir address, plus an international address for candidates abroad.',
      },
      {
        title: 'Fair, synced timing',
        text: 'The server is the clock. Everyone gets the same window and the same minutes.',
      },
      {
        title: 'Review every question',
        text: 'Your answer, the correct one and the explanation — once results are out.',
      },
      {
        title: 'Phone, tablet, laptop',
        text: 'Responsive from 375 px up, so you can check results anywhere.',
      },
    ],
  },
  pricing: {
    eyebrow: 'Pricing',
    title: 'One plan. Everything you need for the IMAT.',
    accent: 'IMAT.',
    body: 'Prices vary by season and discounts — message us for the current price.',
    planName: 'Mock exam plan',
    headline: 'Message us for the price',
    payNote: '',
    contactText: 'We create your account and send you your username and password.',
    contactCta: 'Message us on Telegram',
    includes: [
      'Every mock exam in your plan, in the official format',
      'Video analysis of each mock',
      'Report card and rank after each mock',
      'Question-by-question review with explanations',
      'Access from Iran without a VPN, and from abroad',
    ],
  },
  faq: {
    eyebrow: 'FAQ',
    title: 'Questions, answered.',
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
        a: 'Yes. You can take every mock from abroad. Message us on Telegram and we set up your account.',
      },
      {
        q: 'How do I get an account?',
        a: 'Message @examabadsupport on Telegram. We create your account and send you your username and password.',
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
        a: 'Message @examabadsupport on Telegram. We set a temporary password, and you choose your own the next time you sign in.',
      },
    ],
  },
  finalCta: {
    title: 'Your next mock starts here.',
    accent: 'mock',
    body: 'Practise under real conditions, see exactly where you lose points, and walk into the IMAT knowing the drill.',
    button: 'Get an account',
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
    loginHelp: 'No account yet? Message @examabadsupport on Telegram.',
    accountPending: 'Your account is not active yet. Please contact the admin.',
  },
};

const FA: SiteContent = {
  hero: { title: 'Exam Abad', description: '', ctaLabel: 'دریافت حساب' },
  marquee: EN.marquee,
  howItWorks: {
    eyebrow: 'روند کار',
    title: 'از اولین پیام تا رتبه، در چهار قدم.',
    accent: 'رتبه',
    steps: [
      {
        title: 'قالب آزمون را ببینید',
        text: '۶۰ سؤال، ۱۰۰ دقیقه و بخش‌ها و نمره‌دهی رسمی IMAT. نمونهٔ اتاق آزمون در همین صفحه است.',
      },
      {
        title: 'در تلگرام پیام بدهید',
        text: 'در تلگرام به ما پیام بدهید — حساب شما را می‌سازیم.',
      },
      {
        title: 'در آزمونی با قالب واقعی شرکت کنید',
        text: 'همان بخش‌ها، زمان و نمره‌دهی IMAT. پاسخ‌ها همان لحظه ذخیره می‌شوند، حتی اگر اینترنت قطع شود.',
      },
      {
        title: 'کارنامه بگیرید',
        text: 'نمرهٔ هر درس، رتبهٔ شما بین همه و مرور کامل همراه با توضیح.',
      },
    ],
  },
  examRoom: {
    eyebrow: 'اتاق آزمون',
    title: 'مثل آزمون واقعی، با ذخیرهٔ مطمئن.',
    accent: 'مطمئن.',
  },
  results: {
    eyebrow: 'کارنامه',
    title: 'دقیقاً بدانید کجا نمره از دست می‌دهید.',
    accent: 'نمره',
    body: 'نمره، رتبه و میانگین بقیه برای هر آزمون به تفکیک درس، همراه با مرور سؤال‌به‌سؤال و پاسخ درست.',
  },
  features: {
    eyebrow: 'چرا Exam Abad',
    title: 'ساخته‌شده برای داوطلبان IMAT.',
    accent: 'IMAT.',
    cards: [
      {
        title: 'هیچ پاسخی گم نمی‌شود',
        text: 'ذخیرهٔ لحظه‌ای روی سرور و صف آفلاین. پنجره را ببندید، برگردید و ادامه دهید.',
      },
      {
        title: 'بدون نیاز به VPN',
        text: 'سرور اصلی در ایران روی دامنهٔ .ir و نشانی بین‌المللی برای داوطلبان خارج از کشور.',
      },
      {
        title: 'زمان‌بندی عادلانه',
        text: 'ساعت، ساعت سرور است. همه همان بازه و همان دقیقه‌ها را دارند.',
      },
      {
        title: 'مرور همهٔ سؤال‌ها',
        text: 'پاسخ شما، پاسخ درست و توضیح — بعد از اعلام نتایج.',
      },
      {
        title: 'موبایل، تبلت، لپ‌تاپ',
        text: 'روی هر اندازه‌ای کار می‌کند و نتایج را همه‌جا می‌بینید.',
      },
    ],
  },
  pricing: {
    eyebrow: 'هزینه',
    title: 'یک طرح، همهٔ آنچه برای IMAT لازم دارید.',
    accent: 'IMAT',
    body: 'قیمت با توجه به زمان سال و تخفیف‌ها فرق می‌کند — برای قیمت روز به ما پیام بدهید.',
    planName: 'طرح آزمون آزمایشی',
    headline: 'برای قیمت پیام بدهید',
    payNote: '',
    contactText: 'حساب شما را می‌سازیم و نام کاربری و رمز را می‌فرستیم.',
    contactCta: 'پیام در تلگرام',
    includes: [
      'همهٔ آزمون‌های طرح شما در قالب رسمی',
      'تحلیل ویدیویی هر آزمون',
      'کارنامه و رتبه بعد از هر آزمون',
      'مرور سؤال‌به‌سؤال همراه با توضیح',
      'دسترسی از داخل ایران بدون VPN و از خارج',
    ],
  },
  faq: {
    eyebrow: 'پرسش‌ها',
    title: 'پاسخ پرسش‌های پرتکرار',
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
        a: 'بله. همهٔ آزمون‌ها از خارج هم قابل شرکت است. در تلگرام پیام بدهید تا حساب شما ساخته شود.',
      },
      {
        q: 'چطور حساب بگیرم؟',
        a: 'در تلگرام به @examabadsupport پیام بدهید. حساب شما را می‌سازیم و نام کاربری و رمز را می‌فرستیم.',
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
        a: 'در تلگرام به @examabadsupport پیام بدهید تا رمز موقت بگیرید؛ در ورود بعدی رمز خودتان را انتخاب می‌کنید.',
      },
    ],
  },
  finalCta: {
    title: 'آزمون بعدی‌تان از همین‌جا شروع می‌شود.',
    accent: 'آزمون',
    body: 'در شرایط واقعی تمرین کنید، ببینید دقیقاً کجا نمره از دست می‌دهید و با آمادگی کامل سر IMAT بروید.',
    button: 'دریافت حساب',
    bigText: 'see you in Italy · see you in Italy',
  },
  footer: { note: 'آزمون‌های آزمایشی آنلاین IMAT' },
  potato: EN.potato,
  messages: {
    loginHelp: 'حساب ندارید؟ در تلگرام به @examabadsupport پیام بدهید.',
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
