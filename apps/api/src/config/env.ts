import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? def : v === 'true' || v === '1'));

const int = (def: number) => z.coerce.number().int().positive().default(def);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REGION: z.enum(['IR', 'INTL']).default('IR'),
  BRAND_NAME: z.string().default('Exam Abad'),
  PUBLIC_BASE_URL: z.string().default('http://localhost:5174'),
  ADMIN_BASE_URL: z.string().default('http://localhost:5174/admin'),
  PEER_URL: z.string().default(''),
  PEER_PUBLIC_URL: z.string().default(''),
  SYNC_SHARED_SECRET: z.string().default(''),
  /** 32 random bytes, base64 (AES-256-GCM for national IDs). Back it up separately from the database! */
  NATIONAL_ID_KEY: z.string().min(16).default('ZGV2LW9ubHktbmF0aW9uYWwtaWQta2V5LWNoYW5nZS1tZQ=='),
  /** HMAC key for the national-ID uniqueness hash. */
  NATIONAL_ID_HMAC_KEY: z.string().min(16).default('dev-only-national-id-hmac-key-change-me'),
  /** Self-hosted proof-of-work captcha. */
  CAPTCHA_SECRET: z.string().min(16).default('dev-only-captcha-secret-change-me'),
  CAPTCHA_MAX_NUMBER: int(50_000),
  /** Registration limits (per hour). */
  REGISTER_PER_IP_PER_HOUR: int(5),
  REGISTER_PER_PHONE_PER_HOUR: int(3),
  /**
   * Where the automatic EUR rate comes from: NAVASAN (navasan.tech public widget feed, no key; default), BONBAST
   * (paid API, needs BONBAST_API_KEY) or NONE (manual rate only).
   */
  RATE_PROVIDER: z.enum(['NAVASAN', 'BONBAST', 'NONE']).default('NAVASAN'),
  NAVASAN_URL: z.string().default('https://www.navasan.tech/wp-navasan.php'),
  /** bonbast.com webmaster API (paid). Empty = automatic rate disabled; use the manual rate. */
  BONBAST_API_KEY: z.string().default(''),
  BONBAST_API_URL: z.string().default('https://bonbast.com/webservice/rates'),
  /** Bonbast quotes Toman; we store IRR. */
  BONBAST_UNIT: z.enum(['TOMAN', 'IRR']).default('TOMAN'),
  RATE_REFRESH_MINUTES: int(5),
  /** IR → INTL sync cycle (ms) and rows per batch. */
  SYNC_INTERVAL_MS: int(5000),
  SYNC_BATCH: int(200),
  RATE_MAX_AGE_HOURS: int(6),
  /** HMAC key for signed image links inside exams. Set a long random value in production. */
  SIGNING_SECRET: z.string().min(16).default('dev-only-signing-secret-change-me'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: z.string().default('imat:'),
  STORAGE_DIR: z.string().default('./storage'),
  /** When set, the API also serves the two web apps from this folder (single-service deployments, e.g. Render). */
  STATIC_DIR: z.string().default(''),
  /** Video pipeline (Stage 7). */
  FFMPEG_PATH: z.string().default('ffmpeg'),
  FFPROBE_PATH: z.string().default('ffprobe'),
  VIDEO_MAX_MB: int(2048),
  VIDEO_TOKEN_TTL_S: int(300),
  SESSION_TTL_HOURS: int(12),
  /** A session ends this long after sign-in however active it is (the 12 h above is the idle limit). */
  SESSION_ABSOLUTE_HOURS: int(168),
  /** Newest N sessions per account stay valid; signing in on one more device ends the oldest. */
  SESSION_MAX_PER_USER: int(10),
  COOKIE_SECURE: bool(true),
  /**
   * A secret mixed into every password hash (Argon2 "secret"/pepper), kept in the environment instead of the database:
   * a stolen database alone cannot be cracked offline. Losing it makes all passwords unusable: back it up with the
   * other keys. Empty = no pepper (development). Passwords hashed before it was set are upgraded at their next sign-in.
   */
  PASSWORD_PEPPER: z.string().default(''),
  /** Security alerts are also POSTed here (Telegram sendMessage URL, Slack/Discord/Mattermost webhook). Optional. */
  ALERT_WEBHOOK_URL: z.string().default(''),
  /** ClamAV daemon for uploaded files (the "av" compose profile). Empty = no scan. */
  CLAMAV_HOST: z.string().default(''),
  CLAMAV_PORT: int(3310),
  /** Staff must set up two-step sign-in (authenticator app) before they can use the panel. Required in production. */
  MFA_ENFORCE: bool(false),
  RATE_LIMIT_LOGIN_USER_PER_MIN: int(5),
  RATE_LIMIT_LOGIN_IP_PER_MIN: int(20),
  RATE_LIMIT_GENERIC_PER_MIN: int(100),
  LOCKOUT_FAILURES: int(5),
  LOCKOUT_MINUTES: int(5),
  TZ_DEFAULT: z.string().default('Asia/Tehran'),
  PORT: int(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RUN_WORKER: bool(false),
  SEED_ADMIN_USERNAME: z.string().default('admin'),
  SEED_ADMIN_PASSWORD: z.string().default(''),
  SEED_DEMO: bool(false),
  /** Presentation deployment: demo accounts AND the showcase data (questions, exams, results, plans, video). */
  SHOWCASE: bool(false),
  SEED_DEMO_PASSWORD: z.string().default('Demo12345'),
  /** CI / throw-away stacks only: skips the production secret checks. Never set it on a real server. */
  ALLOW_WEAK_SECRETS: bool(false),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

const PLACEHOLDER = /change-?me|dev-only|example|placeholder|password|secret-here|xxxx/i;
const DEV_DEFAULTS = new Set([
  'dev-only-signing-secret-change-me',
  'ZGV2LW9ubHktbmF0aW9uYWwtaWQta2V5LWNoYW5nZS1tZQ==',
  'dev-only-national-id-hmac-key-change-me',
  'dev-only-captcha-secret-change-me',
]);

/**
 * A production server must not start with development defaults, placeholders from `.env.example`, short
 * secrets, plain-http cookies or demo accounts. Returns one message per problem (empty = fine).
 */
export function productionProblems(c: Env): string[] {
  if (c.NODE_ENV !== 'production' || c.ALLOW_WEAK_SECRETS) return [];
  const out: string[] = [];
  const strong = (name: string, v: string) => {
    if (DEV_DEFAULTS.has(v) || PLACEHOLDER.test(v))
      out.push(`${name} is a placeholder or development default`);
    else if (v.length < 32)
      out.push(`${name} must be at least 32 characters (openssl rand -base64 48)`);
  };
  const keys = {
    SIGNING_SECRET: c.SIGNING_SECRET,
    NATIONAL_ID_KEY: c.NATIONAL_ID_KEY,
    NATIONAL_ID_HMAC_KEY: c.NATIONAL_ID_HMAC_KEY,
    CAPTCHA_SECRET: c.CAPTCHA_SECRET,
  };
  for (const [n, v] of Object.entries(keys)) strong(n, v);
  if (new Set(Object.values(keys)).size !== Object.keys(keys).length)
    out.push(
      'SIGNING_SECRET, NATIONAL_ID_KEY, NATIONAL_ID_HMAC_KEY and CAPTCHA_SECRET must all be different',
    );
  if (c.PEER_URL || c.REGION === 'INTL') strong('SYNC_SHARED_SECRET', c.SYNC_SHARED_SECRET);
  if (!c.MFA_ENFORCE)
    out.push(
      'MFA_ENFORCE must be true (staff need two-step sign-in); the owner account can reach everything',
    );
  if (c.PASSWORD_PEPPER.length < 32 || PLACEHOLDER.test(c.PASSWORD_PEPPER))
    out.push(
      'PASSWORD_PEPPER must be set to at least 32 random characters (openssl rand -base64 48)',
    );
  if (!c.COOKIE_SECURE) out.push('COOKIE_SECURE must be true (serve the site over HTTPS)');
  if (c.SEED_DEMO && !c.SHOWCASE)
    out.push(
      'SEED_DEMO must be false (demo accounts have a published password); set SHOWCASE=true only for a presentation deployment',
    );
  if (c.SHOWCASE && (c.SEED_DEMO_PASSWORD.length < 12 || c.SEED_DEMO_PASSWORD === 'Demo12345'))
    out.push(
      'A showcase deployment needs its own SEED_DEMO_PASSWORD (12+ characters, not the default)',
    );
  if (
    c.SEED_ADMIN_PASSWORD &&
    (c.SEED_ADMIN_PASSWORD.length < 12 || PLACEHOLDER.test(c.SEED_ADMIN_PASSWORD))
  )
    out.push('SEED_ADMIN_PASSWORD must be at least 12 characters and not a placeholder');
  return out;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  const problems = productionProblems(parsed.data);
  if (problems.length) throw new Error(`Unsafe production configuration: ${problems.join('; ')}`);
  return parsed.data;
}

export function env(): Env {
  if (!cached) cached = loadEnv();
  return cached;
}

/** Test helper: re-read process.env. */
export function resetEnvCache(): void {
  cached = null;
}

export const ENV = Symbol('ENV');
