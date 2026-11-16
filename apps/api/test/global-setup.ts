import { execSync } from 'node:child_process';
import * as path from 'node:path';

/**
 * Applies pending migrations to the dedicated test database (non-destructive, idempotent).
 * Each spec truncates the tables it uses in `resetDb()`.
 */
export default function setup(): void {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://imat:imat@localhost:5432/imat_test?schema=public';
  if (!/imat_test|_test\b|test/.test(url)) {
    throw new Error(`Refusing to run integration tests against a non-test database: ${url}`);
  }
  // The second database stands in for the INTL server in the dual-region tests.
  for (const u of [url, url.replace('imat_test', 'imat_test_intl')]) {
    execSync('npx prisma migrate deploy', {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: u, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      stdio: 'pipe',
    });
  }
}
