import { medianOffset } from '@imat/shared';

/**
 * Server-synced clock (§3.4): offset = serverNow − Date.now(), median of the last 5 samples.
 * The remaining time is always computed from `deadlineAt`, never by decrementing a counter,
 * so a throttled background tab or a changed device clock cannot give extra time.
 */
export class ServerClock {
  private samples: number[] = [];
  constructor(private readonly nowFn: () => number = () => Date.now()) {}

  /** Call with the `serverNow` of every API response. */
  sample(serverNowIso: string): void {
    const t = Date.parse(serverNowIso);
    if (!Number.isFinite(t)) return;
    this.samples.push(t - this.nowFn());
    if (this.samples.length > 5) this.samples.shift();
  }

  get offset(): number {
    return medianOffset(this.samples);
  }

  /** Current server time in ms. */
  now(): number {
    return this.nowFn() + this.offset;
  }

  remainingMs(deadlineAtMs: number): number {
    return deadlineAtMs - this.now();
  }
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
