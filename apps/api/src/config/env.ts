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
  BRAND_NAME: z.string().default('IMAT Mock'),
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
  /** bonbast.com webmaster API (paid). Empty = automatic rate disabled; use the manual rate. */
  BONBAST_API_KEY: z.string().default(''),
  BONBAST_API_URL: z.string().default('https://bonbast.com/webservice/rates'),
  /** Bonbast quotes Toman; we store IRR. */
  BONBAST_UNIT: z.enum(['TOMAN', 'IRR']).default('TOMAN'),
  RATE_REFRESH_MINUTES: int(15),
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
  /** Video pipeline (Stage 7). */
  FFMPEG_PATH: z.string().default('ffmpeg'),
  FFPROBE_PATH: z.string().default('ffprobe'),
  VIDEO_MAX_MB: int(2048),
  VIDEO_TOKEN_TTL_S: int(300),
  SESSION_TTL_HOURS: int(12),
  COOKIE_SECURE: bool(true),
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
  SEED_DEMO_PASSWORD: z.string().default('Demo12345'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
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
