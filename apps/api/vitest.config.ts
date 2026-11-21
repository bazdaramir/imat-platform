import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const TEST_DB =
  process.env.TEST_DATABASE_URL ?? 'postgresql://imat:imat@localhost:5432/imat_test?schema=public';

export default defineConfig({
  // SWC emits decorator metadata (required by NestJS DI); esbuild does not.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB,
      REDIS_URL: process.env.TEST_REDIS_URL ?? process.env.REDIS_URL ?? 'redis://localhost:6379',
      REDIS_KEY_PREFIX: 'imat-test:',
      STORAGE_DIR: './storage-test',
      COOKIE_SECURE: 'false',
      RUN_WORKER: 'true',
      RATE_PROVIDER: 'NONE',
      LOG_LEVEL: 'silent',
      RATE_LIMIT_LOGIN_IP_PER_MIN: '100000',
      RATE_LIMIT_GENERIC_PER_MIN: '100000',
      SEED_ADMIN_PASSWORD: '',
      SEED_DEMO: 'false',
    },
  },
});
