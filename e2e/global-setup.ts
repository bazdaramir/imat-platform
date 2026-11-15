import { mkdirSync } from 'node:fs';
import { request } from '@playwright/test';
import {
  ADMIN_STATE,
  ADMIN_URL,
  ADMIN_USER,
  AUTH_DIR,
  CANDIDATE_STATE,
  CANDIDATE_URL,
  CANDIDATE_USER,
  DEMO_PASSWORD,
  DESIGNER_STATE,
  DESIGNER_USER,
} from './env';

/** Signs in once per role and stores the session cookie (keeps us under the 5/min login limit). */
async function signIn(baseURL: string, username: string, app: 'admin' | 'candidate', file: string) {
  const ctx = await request.newContext({
    baseURL,
    extraHTTPHeaders: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  const r = await ctx.post('/api/v1/auth/login', {
    data: { username, password: DEMO_PASSWORD, app },
  });
  if (!r.ok()) throw new Error(`E2E login for ${username} failed: ${r.status()} ${await r.text()}`);
  await ctx.storageState({ path: file });
  await ctx.dispose();
}

export default async function globalSetup(): Promise<void> {
  mkdirSync(AUTH_DIR, { recursive: true });
  await signIn(ADMIN_URL, ADMIN_USER, 'admin', ADMIN_STATE);
  await signIn(ADMIN_URL, DESIGNER_USER, 'admin', DESIGNER_STATE);
  await signIn(CANDIDATE_URL, CANDIDATE_USER, 'candidate', CANDIDATE_STATE);
}
