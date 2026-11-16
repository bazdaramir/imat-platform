import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** How one region talks to the other. IR always initiates; INTL only answers. */
export interface SyncTransport {
  post<T>(path: string, body: unknown): Promise<T>;
  get<T>(path: string, query?: Record<string, string | number>): Promise<T>;
}

export const API_PREFIX = '/api/v1';
export const SIGNATURE_WINDOW_MS = 5 * 60_000;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** HMAC-SHA256 over method, path (with query), timestamp and the body hash (§5.2). */
export function signRequest(
  secret: string,
  method: string,
  pathWithQuery: string,
  timestamp: number,
  body: string,
): string {
  return createHmac('sha256', secret)
    .update(`${method.toUpperCase()}\n${pathWithQuery}\n${timestamp}\n${sha(body)}`)
    .digest('hex');
}

export function verifyRequest(
  secret: string,
  method: string,
  pathWithQuery: string,
  headers: { timestamp?: string; signature?: string },
  body: string,
  now = Date.now(),
): boolean {
  if (!secret || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > SIGNATURE_WINDOW_MS) return false;
  const want = Buffer.from(signRequest(secret, method, pathWithQuery, ts, body));
  const got = Buffer.from(headers.signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Production transport: signed HTTPS calls to the peer. */
export class HttpTransport implements SyncTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: string,
    private readonly timeoutMs = 30_000,
  ) {}

  private async call<T>(method: 'GET' | 'POST', pathWithQuery: string, body: string): Promise<T> {
    const ts = Date.now();
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}${API_PREFIX}${pathWithQuery}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'imat-sync',
        'x-sync-timestamp': String(ts),
        'x-sync-signature': signRequest(
          this.secret,
          method,
          `${API_PREFIX}${pathWithQuery}`,
          ts,
          body,
        ),
      },
      body: method === 'POST' ? body : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok)
      throw new Error(`Peer answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.call<T>('POST', path, JSON.stringify(body ?? {}));
  }

  get<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])),
    ).toString();
    return this.call<T>('GET', q ? `${path}?${q}` : path, '');
  }
}
