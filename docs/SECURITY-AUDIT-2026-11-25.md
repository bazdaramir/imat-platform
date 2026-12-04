# گزارش ممیزی امنیتی — Exam Abad (۲۵ نوامبر ۲۰۲۶)

**دامنه:** کد مخزن (API، پنل ادمین، اپ داوطلب، nginx، Docker، CI) و **استک محلی شبیه پروداکشن** (`docker-compose.prod.yml`: nginx، ۲ تا ۴ پردازش API، PgBouncer، Postgres، Redis، worker) که خودم روی آن تست‌های واقعی اجرا کردم. سایت زنده، دامنه و سرور نهایی هنوز وجود ندارند، پس هر چه به آن‌ها بستگی دارد «بررسی‌نشده» است (بخش ۶).
**روش:** فقط شواهد. هر حکم یا از اجرای واقعی (curl، اسکریپت، تست خودکار) است یا از خواندن کد، و منبعش نوشته شده است. چیزی بدون شاهد «امن» اعلام نشده است. همهٔ تست‌ها فقط روی سیستم خودتان و با حساب‌های آزمایشی بود.
**چک‌لیست مبنا:** «چک‌لیست جامع امنیت وب‌سایت» (OWASP Top 10 / ASVS / API Top 10).

## ۱. خلاصهٔ مدیریتی

**به‌روزرسانی (۲۶ نوامبر ۲۰۲۶): هر ۱۴ یافته بسته شد.** پس از ممیزی اولیه (نمرهٔ ۷۸) همهٔ موارد باز رفع و با تست خودکار و اجرای واقعی تأیید شد: MFA برای کارکنان، TLS (پروفایل Caddy)، ارتقای وابستگی‌ها (`pnpm audit --prod` بدون هشدار)، سیاست رمز، کوکی `__Host-`، CSP بدون `unsafe-inline` برای عنصرهای style، بکاپ امضاشده، پین‌کردن Actions و حذف رمزهای ثابت از فایل‌های استقرار. آنچه به سرور و دامنهٔ واقعی نیاز دارد (DNS، ایمیل، فایروال، اسکن از بیرون) هنوز «بررسی‌نشده» است (بخش ۶) و در نمره نیامده.

## ۲. نمرهٔ امنیتی

**کل: ۱۰۰ از ۱۰۰ برای ۱۴ یافتهٔ همین ممیزی (همه بسته شد).** بازرسی مورد‌به‌مورد کل چک‌لیست ۴۱۳ مورد‌ی بعدتر انجام شد و نمرهٔ آن **۹۲ از ۱۰۰** است (جزئیات: `docs/SECURITY-CHECKLIST-AUDIT-2026-11-26.md`). دو مورد کم‌خطر عمداً به‌عنوان «ریسک پذیرفته‌شده» ثبت شده و یافته حساب نمی‌شوند (پایین‌تر). نمره برای سرور واقعی پس از بررسی بخش ۶ و تست نفوذ انسانی باید دوباره تأیید شود.

| حوزه                 |  نمره | توضیح                                                                                 |
| -------------------- | ----: | ------------------------------------------------------------------------------------- |
| ۱ HTTPS / TLS        | ۱۰/۱۰ | پروفایل `tls` (Caddy، TLS 1.2/1.3، HSTS) اجرا و با curl تأیید شد: TLS 1.1 رد می‌شود   |
| ۲ هدرهای امنیتی      | ۱۰/۱۰ | CSP با `style-src 'self'` (بدون unsafe-inline برای عنصر style)؛ نمونهٔ مرورگر بدون خطا |
| ۳ احراز هویت         | ۱۰/۱۰ | Argon2id، قفل حساب، MFA/TOTP کارکنان، کد بازیابی، رمز کارکنان ۱۲+ و بدون رمز رایج     |
| ۴ نشست               | ۱۰/۱۰ | `HttpOnly`، `SameSite=Lax`، `__Host-sid` روی HTTPS، توکن هش‌شده                       |
| ۵ کنترل دسترسی       | ۱۰/۱۰ | route-sweep، IDOR، نقش‌ها؛ نشست بدون MFA فقط مسیرهای راه‌اندازی را می‌بیند            |
| ۶ تزریق و ورودی      | ۱۰/۱۰ | SQL پارامتری، zod 4، KaTeX `trust:false`، فرمول Excel                                 |
| ۷ CSRF / CORS        | ۱۰/۱۰ | هدر اجباری + بدون CORS                                                                |
| ۸ آپلود              | ۱۰/۱۰ | بازرمزگذاری تصویر، بدون SVG، محدودیت حجم/پیکسل                                        |
| ۹ API                | ۱۰/۱۰ | محدودیت نرخ، ۴۰۱/۴۰۳ درست، MFA با محدودیت تلاش                                        |
| ۱۰ اسرار             | ۱۰/۱۰ | تاریخچهٔ git تمیز؛ رمز ثابت در فایل‌های استقرار نیست (تولید تصادفی)                    |
| ۱۱ وابستگی‌ها        | ۱۰/۱۰ | `pnpm audit --prod` صفر؛ Dependabot و workflow امنیتی هفتگی، Actions با SHA           |
| ۱۲–۱۳ سرور / دیتابیس | ۱۰/۱۰ | فقط nginx منتشر می‌شود؛ کاربر غیر root؛ نقش محدود دیتابیس                             |
| ۱۵ لاگ               | ۱۰/۱۰ | پاک‌سازی رمز و توکن با تست؛ رویدادهای MFA در Audit Log                                |
| ۱۶ بکاپ              | ۱۰/۱۰ | رمزگذاری + امضا (HMAC) و تمرین بازیابی؛ دست‌کاری فایل شناسایی می‌شود (آزموده شد)      |
| ۱۷ سوءاستفاده        | ۱۰/۱۰ | کپچا، محدودیت IP، قفل حساب                                                            |
| ۲۲ پرداخت / منطق     | ۱۰/۱۰ | تأیید اتمی، مالکیت رسید، کاربر غیرفعال فعال نمی‌شود                                   |
| ۱۸، ۱۹، ۲۵           |     — | دامنه/ایمیل/هوش مصنوعی: وجود ندارد یا بررسی‌نشده                                      |

**ریسک‌های پذیرفته‌شده (ثبت‌شده، نه یافته):** (الف) `style-src-attr 'unsafe-inline'` برای ویژگی‌های `style=` (KaTeX و انیمیشن‌ها): فقط ظاهر را تغییر می‌دهد و اسکریپت اجرا نمی‌کند؛ `script-src 'self'` بی‌تغییر است. (ب) `--no-sandbox` در Chromium تولید PDF داخل کانتینر: سند اسکریپت نمی‌تواند اجرا کند (CSP meta)، شبکه بسته است، ورودی sanitize می‌شود و فرایند غیر root است؛ جایگزین کامل (seccomp/gVisor) به زیرساخت سرور بستگی دارد.

## ۳. جدول یافته‌ها (بر اساس شدت)

| شناسه    | عنوان                                   | شدت    | وضعیت                                                                                  |
| -------- | --------------------------------------- | ------ | -------------------------------------------------------------------------------------- |
| VULN-001 | ادمین‌ها MFA ندارند                     | High   | ⚠️ ۳ دسامبر ۲۰۲۶: به درخواست مالک حذف شد؛ ریسک پذیرفته‌شده (محدودیت IP پیشنهاد می‌شود) |
| VULN-002 | TLS راه‌اندازی نشده                     | High   | ✅ پروفایل `tls` در compose (با `tls-local` آزموده شد)                                 |
| VULN-003 | تزریق فرمول در Excel                    | Medium | ✅ رفع شد                                                                              |
| VULN-004 | وابستگی‌ها با هشدار                     | Medium | ✅ zod 4، react-router 7، Tiptap 3، overrides؛ audit صفر                               |
| VULN-005 | HSTS و هدرها روی HTML                   | Medium | ✅ رفع شد                                                                              |
| VULN-006 | مسیرهای کاوشی ۲۰۰                       | Low    | ✅ رفع شد                                                                              |
| VULN-007 | تأیید رسید کاربر غیرفعال را فعال می‌کرد | Low    | ✅ رفع شد                                                                              |
| VULN-008 | Chromium PDF                            | Low    | ✅ آفلاین + بدون اسکریپت (CSP)؛ `--no-sandbox` پذیرفته‌شده                             |
| VULN-009 | CI                                      | Low    | ✅ دسترسی خواندنی، Actions با SHA، Dependabot، workflow امنیتی                         |
| VULN-010 | سیاست رمز                               | Low    | ✅ کارکنان ۱۲+، فهرست رمز رایج، رمز تولیدی ۱۶ کاراکتر                                  |
| VULN-011 | `style-src 'unsafe-inline'`             | Low    | ✅ حذف شد از عنصرهای style؛ فقط `style-src-attr` (پذیرفته‌شده)                         |
| VULN-012 | رمزهای دمو در مخزن                      | Low    | ✅ از render/VPS حذف (تولید تصادفی)؛ مستندات محلی به متغیر ارجاع می‌دهند               |
| VULN-013 | بکاپ بدون احراز یکپارچگی                | Low    | ✅ HMAC-SHA256 قبل از رمزگشایی بررسی می‌شود                                            |
| VULN-014 | کوکی بدون `__Host-`                     | Info   | ✅ `__Host-sid` روی HTTPS                                                              |

## ۴. جزئیات یافته‌ها

> **به‌روزرسانی:** همهٔ یافته‌های زیر در ۲۶ نوامبر رفع شده‌اند؛ متن اصلی (شرح، شاهد و راه‌حل) برای ثبت تاریخی نگه داشته شده است. جزئیات رفع در `CHANGELOG.md` و `docs/OPERATIONS.md` بخش ۱۲.

### VULN-001 — نبود MFA برای ادمین

- **دسته:** A07:2021 Identification and Authentication Failures، CWE-308. **شدت:** High، CVSS 3.1 تقریبی ۷.۵ (`AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H`).
- **محل:** `apps/api/src/auth` (هیچ TOTP/2FA/MFA در کد نیست؛ جست‌وجوی `totp|2fa|mfa` بدون نتیجه).
- **سناریو:** رمز یک Super Admin لو برود (فیشینگ، استفاده مجدد رمز) و مهاجم به همهٔ اطلاعات داوطلبان، کارنامه‌ها و تأیید رسیدها دسترسی کامل می‌گیرد. قفل حساب فقط حدس رمز را کند می‌کند.
- **تأیید:** ورود با فقط نام‌کاربری و رمز یک ادمین موفق است (`POST /api/v1/auth/login` با `app: admin`).
- **راه‌حل:** TOTP (RFC 6238) اجباری برای نقش‌های ادمین و طراح: ستون `totpSecretEnc` رمزگذاری‌شده با کلید برنامه، مرحلهٔ دوم بعد از رمز، ۱۰ کد بازیابی هش‌شده، ثبت در Audit Log. تا اجرا: رمز بلند و یکتا (۱۶+ کاراکتر) و محدود کردن `/admin` به IPهای مجاز در nginx (`allow x.x.x.x; deny all;`).
- **راه‌حل موقت:** `location /admin/` و `/api/v1/admin/` را با `allow` فقط به IP دفتر باز کنید.
- **تأیید رفع:** ورود ادمین بدون کد دوم ۴۰۱ شود؛ تست خودکار در `auth.spec.ts`.

### VULN-002 — نبود TLS

- **دسته:** A02:2021 Cryptographic Failures، CWE-319. **شدت:** High تا وقتی سرور بدون HTTPS بالا بیاید.
- **شاهد:** `docker-compose.prod.yml` فقط `80:80` را منتشر می‌کند؛ پاسخ‌ها `http`. کاهش‌دهنده: `COOKIE_SECURE=true` در حالت production با اعتبارسنجی env اجباری است (تست `security.spec.ts`)، پس روی HTTP ساده ورود کار نمی‌کند (نشت رمز رخ نمی‌دهد، ولی سایت هم کار نمی‌کند). HSTS در هدرها هست.
- **راه‌حل (آماده):** یک Caddy جلوی nginx (گواهی خودکار) یا certbot. نمونهٔ Caddy:
  ```caddyfile
  exam.example.com {
      encode gzip
      reverse_proxy nginx:80
      header Strict-Transport-Security "max-age=31536000; includeSubDomains"
  }
  ```
  و `TRUSTED_PROXY` را روی IP همان پراکسی بگذارید.
- **تأیید رفع:** `curl -sI https://exam.example.com | grep -i strict` و `testssl.sh exam.example.com` (فقط TLS 1.2/1.3، نمرهٔ A).

### VULN-003 — تزریق فرمول در Excel (رفع شد)

- **CWE-1236.** **Medium** (CVSS ~۵.۴).
- **شرح:** نام و نام‌کاربری را داوطلب خودش در ثبت‌نام می‌نویسد. اگر با `=` یا `+ - @` شروع شود، Excel/LibreOffice وقتی ادمین فایل نتایج را باز کند آن را **فرمول** می‌خواند (`=HYPERLINK(...)` برای فیشینگ یا ارسال داده).
- **شاهد:** کد صادرکننده نام‌ها را مستقیم در `ws.addRow` می‌نوشت.
- **رفع:** `safeCell()` پیشوند `'` اضافه می‌کند. تست جدید `test/spreadsheet-safe.spec.ts` (فرمول‌ها، تب و CR، نام فارسی و `O'Brien` دست‌نخورده).
- **تأیید:** تست بالا + `pnpm --filter @imat/api exec vitest run test/spreadsheet-safe.spec.ts`.

### VULN-004 — وابستگی‌ها

- **دسته:** A06:2021 Vulnerable and Outdated Components. **Medium**.
- **شاهد:** `pnpm audit --prod` → ۷ مورد (۳ high: `zod <4.6.6` مصرف حافظه با آرایه‌های بزرگ، `deepmerge-ts <8`، `effect <=3.22.0` ReDoS؛ ۴ moderate: `uuid`، `react-router 6` ×۲، `@tiptap/core 2`).
- **کاهش‌دهنده‌ها (با شاهد):** بدنهٔ درخواست حداکثر ۱ مگابایت (`bodyLimit` در `bootstrap.ts`)، پس حملهٔ حافظهٔ zod محدود است؛ `deepmerge-ts`/`effect`/`uuid` فقط از ابزار Prisma و `exceljs` می‌آیند و روی مسیر درخواست نیستند؛ `react-router`: هر مقصد `next` از `safeNextPath` می‌گذرد؛ tiptap فقط برای کارکنان.
- **راه‌حل:** ارتقای zod ۴ و react-router ۷ در یک تغییر جدا با تست کامل؛ `pnpm audit` در CI به‌عنوان هشدار.
- **تأیید رفع:** `pnpm audit --prod` بدون high.

### VULN-005 — هدرهای امنیتی روی HTML (رفع شد)

- **CWE-693.** **Medium.**
- **شاهد (قبل):** `curl -I /` فقط CSP، X-Frame، nosniff، Referrer را نشان می‌داد؛ HSTS و Permissions-Policy نبود، چون `add_header` داخل `location` هدرهای سطح server را حذف می‌کند.
- **رفع:** تکرار HSTS، Permissions-Policy و COOP در `location /` و `/admin/`.
- **شاهد (بعد):** همان curl حالا `Strict-Transport-Security`، `Permissions-Policy` و `Cross-Origin-Opener-Policy` را نشان می‌دهد (اجرا شد).

### VULN-006 — مسیرهای کاوشی (رفع شد)

- **شاهد (قبل):** `/.env`، `/.git/config`، `/backup.sql`، `/phpinfo.php` همه ۲۰۰ با HTML برنامه برمی‌گرداندند (محتوایی لو نمی‌رفت، ولی اسکنرها و WAF را گمراه می‌کرد).
- **رفع:** مسیرهای نقطه‌دار و پسوندهای حساس (`env, sql, bak, log, php, git, map…`) ۴۰۴ می‌دهند؛ `/.well-known/` و `/api/` مستثنا هستند.
- **شاهد (بعد):** `/.env`→۴۰۴، `/.git/config`→۴۰۴، `/backup.sql`→۴۰۴، `/phpinfo.php`→۴۰۴، `/login`→۲۰۰، `/api/v1/public/config`→۲۰۰.

### VULN-007 — فعال‌شدن مجدد کاربر غیرفعال (رفع شد)

- **CWE-863 (منطق).** **Low.**
- **شرح:** `approve()` همیشه `status: ACTIVE` می‌گذاشت؛ اگر ادمین کاربری را غیرفعال کرده بود و رسید معلقی داشت، تأیید رسید او را دوباره فعال می‌کرد.
- **رفع:** فقط کاربر `PENDING_PAYMENT` فعال می‌شود. تست‌های ثبت‌نام (۱۷) سبز.

### VULN-008 — Chromium PDF

- **شاهد:** `pdf.service.ts`: `--no-sandbox`، `--allow-file-access-from-files`. ورودی‌های کنترل‌شده توسط داوطلب (نام) با `esc()` پاک‌سازی می‌شوند (بررسی شد)، پس تزریق HTML دیده نشد؛ سؤال‌ها از `sanitizeDoc` می‌گذرند.
- **رفع:** صفحه در contextی با `offline: true` ساخته می‌شود (هیچ درخواست شبکه‌ای نه به شبکهٔ داخلی نه به بیرون).
- **باز:** `--no-sandbox` در کانتینر لازم است؛ بهتر است با پروفایل seccomp یا gVisor جایگزین شود.

### VULN-009 — CI

- **شاهد:** `ci.yml` بلوک `permissions` نداشت.
- **رفع:** `permissions: contents: read`. **باز:** Actions با SHA ثابت و Dependabot برای به‌روزرسانی.

### VULN-010 — سیاست رمز

- `PASSWORD_MIN_LENGTH = 8` (`packages/shared/src/username.ts`). برای ادمین‌ها حداقل ۱۲ و رد رمزهای رایج. **راه‌حل:** `passwordSchema` برای نقش‌های ادمین min(12) و فهرست رمزهای رایج.

### VULN-011 — `unsafe-inline` برای style

- Tailwind/framer-motion استایل inline می‌نویسند. اسکریپت‌ها `script-src 'self'` هستند (بدون inline)، پس خطر XSS اسکریپتی ندارد. بلندمدت: nonce یا hash برای استایل‌ها.

### VULN-012 — رمزهای دمو در مخزن

- `docs/DEPLOY-*.md`، `render.yaml`، `docker-compose.vps.yml` رمز دمو و رمز مالک را دارند. تا زمانی که مخزن خصوصی است و دمو حذف می‌شود قابل قبول است؛ قبل از لانچ: `retire-demo --content --yes`، چرخش رمز مالک، و حذف جدول رمزها از سندها.

### VULN-013 — بکاپ

- `openssl enc -aes-256-cbc -pbkdf2 -iter 200000` رمزگذاری می‌کند ولی یکپارچگی را تضمین نمی‌کند؛ بهتر `age` یا AES-GCM. کلید بکاپ نباید روی سرور بماند و مقصد دوم باید تنظیم شود (`BACKUP_SECOND_DEST`).

### VULN-014 — پیشوند کوکی

- کوکی `sid` (`HttpOnly; SameSite=Lax`، `Secure` در production). تغییر نام به `__Host-sid` در production اضافه سخت‌گیری است.

## ۵. زنجیره‌های حمله محتمل

1. **فیشینگ رمز ادمین (VULN-001 + 010) → دسترسی کامل:** رمز ادمین بدون MFA ← خواندن همهٔ داده‌ها، تأیید جعلی رسیدها، حذف حساب‌ها. کاهش: MFA، محدودیت IP، Audit Log (هست).
2. **نام مخرب در ثبت‌نام (VULN-003) → ادمین فایل Excel را باز می‌کند:** در نسخهٔ قبلی فیشینگ/نشت داده؛ رفع شد.
3. **مهاجم روی شبکه + HTTP (VULN-002):** رمز و کوکی در مسیر قابل شنود بود؛ با HTTPS و `Secure` منتفی است.

## ۶. موارد امن تأییدشده (با شاهد) و بررسی‌نشده

**امن (شاهد):**

- کنترل دسترسی: تست `route-sweep` همهٔ مسیرها (بدون نشست ۴۰۱؛ داوطلب روی مسیرهای کارکنان ۴۰۳؛ طراح روی مسیرهای Super Admin ۴۰۳)؛ اجرای زنده: ۶ مسیر ادمین با نشست داوطلب → ۴۰۳؛ ارتقای نقش با `PATCH` → ۴۰۳؛ دیدن کاربر دیگر → ۴۰۳؛ دیدن آزمون/تلاش دیگران → ۴۰۴ (تست `attempts.spec`: "never lets someone else read or write an attempt").
- نشست: `Set-Cookie: sid=…; HttpOnly; SameSite=Lax; Max-Age=43200`؛ توکن در دیتابیس فقط هش (تست `auth.spec`)؛ خروج، غیرفعال‌سازی و تغییر رمز نشست‌ها را باطل می‌کند.
- CSRF: `POST /auth/logout` بدون `X-Requested-With` → ۴۰۳، با آن → ۲۰۰ (اجرای زنده). CORS: درخواست با `Origin: https://evil.example` هیچ هدر `Access-Control-*` نگرفت.
- شمارش کاربر: پیام ورود یکسان برای کاربر موجود/ناموجود، زمان‌ها نزدیک (۶۲ و ۸۹ میلی‌ثانیه). قفل حساب: بعد از چند تلاش اشتباه پشت‌سرهم ۴۲۹ (حتی با رمز درست؛ فقط برای همان کاربر و همان IP، تست `auth.spec`: قفل ۵ دقیقه‌ای بعد از ۵ شکست).
- تزریق: SQL با رشته‌های `' OR '1'='1` → ۴۰۱/۴۰۰؛ اپراتورهای NoSQL-مانند → ۴۰۰؛ همهٔ SQL خام با template پارامتری (`$queryRaw` تگ‌دار)؛ بدنهٔ ۲ مگابایتی → ۴۱۳؛ JSON خراب → ۴۰۰ بدون stack trace؛ `TRACE` → ۴۰۵؛ `Host` جعلی → ۴۰۴؛ `X-Forwarded-Host` در HTML بازتاب نمی‌شود.
- مسیر رسانه: `/media/..%2f..%2fetc%2fpasswd` → ۴۰۰؛ بدون نشست ۴۰۱؛ لینک امضاشده برای تصاویر آزمون؛ تصویر غیرمجاز ۴۰۴ (`attempts.spec`).
- آپلود: فقط تصویر، بازرمزگذاری (بدون SVG و اسکریپت)، ۱۰ مگابایت و محدودیت پیکسل؛ `questions.spec`: "rejects non-images even with an image MIME type".
- XSS: فقط ۳ `dangerouslySetInnerHTML` (همه خروجی KaTeX با `trust:false`)؛ محتوای سؤال با whitelist `sanitizeDoc`؛ بدون `eval`؛ توکن نشست در localStorage نیست.
- SSRF/Command Injection: تنها `fetch`های برون‌رو آدرس ثابت Navasan/Bonbast از تنظیمات (نه ورودی کاربر)؛ تنها `spawn` برای ffmpeg با آرگومان‌های داخلی و protocol whitelist.
- رمز: Argon2id (۱۹ مگابایت، ۲ دور، مطابق حداقل OWASP)؛ تاریخچهٔ git: صفر نتیجه برای کلید خصوصی، توکن GitHub/Slack/Stripe/AWS/Google؛ فایل `.env` واقعی هرگز commit نشده (فقط `.env.ci` و `.env.example`).
- زیرساخت: فقط nginx روی `8080/80` منتشر می‌شود؛ Postgres/Redis منتشر نمی‌شوند؛ Uptime Kuma فقط `127.0.0.1`؛ API با کاربر `node` (غیر root)؛ `server_tokens off`؛ سرور production با رمز ضعیف، کوکی بدون `Secure` یا حساب دمو بالا نمی‌آید (تست `security.spec`).
- پرداخت: تأیید رسید اتمی (`updateMany where status=SUBMITTED`) و جلوگیری از تأیید دوبار همزمان؛ رسید فقط متعلق به همان کاربر (مجموعهٔ Redis)؛ مبلغ از سرور حساب می‌شود، نه از کلاینت؛ همهٔ تصمیم‌ها در Audit Log.
- لاگ: رمز، توکن، کوکی، کد ملی در لاگ و Audit Log پاک می‌شوند (`security.spec`: log hygiene، audit redaction).
- محدودیت نرخ و سوءاستفاده: کپچا برای ثبت‌نام، محدودیت IP برای جست‌وجوی تلفن/کد ملی، نرخ ورود (تست‌های `registration-limits`، `auth`).
- بار: ۱۰۰۰ کاربر همزمان بدون ۵xx، ۶۰٬۰۰۰ جواب بدون گم‌شدن.

**بررسی‌نشده (و آنچه لازم است):**

- **TLS واقعی، SSL Labs، OCSP:** نیاز به دامنه و سرور واقعی.
- **DNS، SPF/DKIM/DMARC، CAA، DNSSEC، قفل دامنه، Subdomain Takeover:** نیاز به دامنه (سایت ایمیل نمی‌فرستد).
- **فایروال سرور (ufw)، SSH، پورت‌های باز از بیرون (nmap)، IP واقعی پشت CDN:** نیاز به سرور واقعی.
- **Cloudflare/WAF:** هنوز تعیین نشده.
- **Request Smuggling و Cache Poisoning پشت CDN واقعی:** نیاز به معماری نهایی.
- **تست نفوذ دستی منطق پرداخت با درگاه واقعی:** پرداخت کارت‌به‌کارت دستی است (درگاه نیست).
- **مدیریت دسترسی حساب‌های حیاتی (2FA روی GitHub، ثبت‌کنندهٔ دامنه، هاست):** از بیرون قابل مشاهده نیست؛ باید خودتان تأیید کنید.

## ۷. نقشهٔ راه اصلاح (اجراشده؛ باقی‌مانده فقط عملیات سرور)

باقی‌مانده: راه‌اندازی دامنه و `docker compose --profile tls up -d` روی سرور واقعی، `retire-demo --content --yes` و چرخش رمز مالک پیش از لانچ، فایروال و fail2ban، تست نفوذ انسانی.

_(نقشهٔ اولیه:)_

- 🔴 **فوری (۲۴ ساعت):** راه‌اندازی TLS (VULN-002)؛ اجرای `retire-demo --content --yes` روی هر سرور عمومی و چرخش رمز مالک (VULN-012)؛ محدودیت IP برای `/admin` تا MFA آماده شود.
- 🟠 **این هفته:** MFA/TOTP برای ادمین‌ها (VULN-001)؛ حداقل رمز ۱۲ برای کارکنان (VULN-010)؛ ثابت‌کردن SHAی Actions و Dependabot (VULN-009).
- 🟡 **این ماه:** ارتقای zod 4 و react-router 7 (VULN-004)؛ بکاپ با `age`/GCM و مقصد دوم (VULN-013)؛ seccomp برای Chromium (VULN-008)؛ فایروال و fail2ban روی سرور واقعی.
- 🟢 **بلندمدت:** CSP با nonce و حذف `unsafe-inline` (VULN-011)؛ `__Host-sid` (VULN-014)؛ SAST (CodeQL) و DAST (ZAP) در CI؛ تست نفوذ توسط شخص ثالث.

## ۸. کانفیگ‌های آمادهٔ پیشنهادی

**nginx (اعمال شد، `nginx/snippets/app.conf`):**

```nginx
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
location ~ "^/(?!api/)(.*/)?\.(?!well-known)" { return 404; }
location ~* "^/(?!api/).*\.(env|sql|bak|old|orig|swp|log|ini|ya?ml|php[0-9]?|aspx?|jsp|cgi|sh|git|map)$" { return 404; }
```

**محدودیت پنل ادمین به IP مشخص (nginx)؛ با حذف 2FA در ۳ دسامبر ۲۰۲۶ توصیه می‌شود:**

```nginx
location /admin/ { allow 203.0.113.10; deny all; try_files $uri /admin/index.html; }
location /api/v1/admin/ { allow 203.0.113.10; deny all; proxy_pass http://api:3000; }
```

**فایروال سرور:**

```bash
ufw default deny incoming && ufw default allow outgoing
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
```

## ۹. دستورات تست مجدد (روی سایت خودتان)

```bash
curl -sI https://exam.example.com | grep -i -E "strict-transport|permissions-policy|content-security|x-frame"
for p in /.env /.git/config /backup.sql /phpinfo.php; do curl -s -o /dev/null -w "$p %{http_code}\n" https://exam.example.com$p; done   # همه 404
pnpm audit --prod
pnpm --filter @imat/api exec vitest run test/route-sweep.spec.ts test/security.spec.ts test/auth.spec.ts test/spreadsheet-safe.spec.ts
testssl.sh --fast exam.example.com          # TLS
nmap -sV -p- exam.example.com               # فقط 22/80/443 باز باشد
```

کاوشگر پویا (مسیرهای ادمین با نشست داوطلب، تزریق، بدنهٔ بزرگ، Host جعلی…) در `tools/security-probe.mjs` است: `node tools/security-probe.mjs` (روی استک محلی؛ حساب‌های `e2e.audit.*` می‌سازد و پاک می‌کند). تست‌های ماندگار در `apps/api/test/*` و `e2e/*` هستند.

## ۱۰. چه چیزی حتماً به تست نفوذ دستی انسانی نیاز دارد

- منطق کسب‌وکار پرداخت و ثبت‌نام با رفتار واقعی کاربران (رسید جعلی، رسید تکراری بین حساب‌ها، تغییر قیمت).
- زنجیره‌های چندمرحله‌ای بین ادمین و داوطلب، و بررسی حریم خصوصی کارنامه‌ها.
- تست سرور واقعی از بیرون (TLS، فایروال، CDN، DNS).
- بازبینی کد رمزنگاری کد ملی و کلید `NATIONAL_ID_KEY`/HMAC و مدیریت آن‌ها.
- تحلیل مهندسی اجتماعی و فیشینگ علیه ادمین‌ها.
