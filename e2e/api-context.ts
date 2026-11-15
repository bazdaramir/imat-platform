import { request, type APIRequestContext } from '@playwright/test';

/**
 * Node (unlike Chromium) cannot always resolve `*.localhost` (e.g. on Windows). For such hosts we
 * connect to 127.0.0.1 and send the original Host header, so nginx still routes by server_name.
 */
export async function apiContext(
  baseURL: string,
  storageState?: string,
): Promise<{ ctx: APIRequestContext; cookieDomain: string }> {
  const url = new URL(baseURL);
  const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
  let connectURL = baseURL;
  if (url.hostname.endsWith('.localhost')) {
    headers.Host = url.host;
    connectURL = `${url.protocol}//127.0.0.1${url.port ? `:${url.port}` : ''}`;
  }
  let state: string | Awaited<ReturnType<APIRequestContext['storageState']>> | undefined =
    storageState;
  if (storageState && headers.Host) {
    const { readFileSync } = await import('node:fs');
    const parsed = JSON.parse(readFileSync(storageState, 'utf8'));
    state = {
      ...parsed,
      cookies: parsed.cookies.map((c: { domain: string }) => ({ ...c, domain: '127.0.0.1' })),
    };
  }
  const ctx = await request.newContext({
    baseURL: connectURL,
    extraHTTPHeaders: headers,
    storageState: state,
  });
  return { ctx, cookieDomain: url.hostname };
}

/** Saves the context's cookies as a browser storage state for `hostname`. */
export async function saveState(
  ctx: APIRequestContext,
  hostname: string,
  file: string,
): Promise<void> {
  const state = await ctx.storageState();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(
    file,
    JSON.stringify({ ...state, cookies: state.cookies.map((c) => ({ ...c, domain: hostname })) }),
  );
}
