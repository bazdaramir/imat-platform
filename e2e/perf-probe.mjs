// Measures load cost and smoothness of the main pages on phone / tablet / laptop (CPU throttled).
// Usage: CANDIDATE_URL=http://exam.localhost:8080 node e2e/perf-probe.mjs
import { chromium } from '@playwright/test';

const BASE = process.env.CANDIDATE_URL ?? 'http://exam.localhost:8080';
const devices = [
  { name: 'phone 390x844 (4x slower CPU)', w: 390, h: 844, mobile: true, cpu: 4, dpr: 3 },
  { name: 'tablet 820x1180 (3x slower CPU)', w: 820, h: 1180, mobile: true, cpu: 3, dpr: 2 },
  { name: 'laptop 1440x900', w: 1440, h: 900, mobile: false, cpu: 1, dpr: 1 },
];
const CAND = 'e2e/.auth/candidate.json';
const ADM = 'e2e/.auth/admin.json';
const pages = [
  { name: 'my-exams', path: '/', state: CAND },
  { name: 'results', path: '/results', state: CAND },
  { name: 'admin-home', path: '/admin/', state: ADM },
  { name: 'admin-users', path: '/admin/users', state: ADM },
  { name: 'admin-exams', path: '/admin/exams', state: ADM },
  { name: 'admin-bank', path: '/admin/question-bank', state: ADM },
  { name: 'landing', path: '/', scroll: true },
  { name: 'login', path: '/login' },
  { name: 'register', path: '/register' },
];

const browser = await chromium.launch();
for (const d of devices) {
  console.log(`\n== ${d.name}`);
  for (const p of pages) {
    const ctx = await browser.newContext({
      viewport: { width: d.w, height: d.h },
      deviceScaleFactor: d.dpr,
      isMobile: d.mobile,
      hasTouch: d.mobile,
      ...(p.state ? { storageState: p.state } : {}),
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    if (d.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: d.cpu });
    let bytes = 0;
    let reqs = 0;
    page.on('response', async (r) => {
      reqs += 1;
      const len = Number(r.headers()['content-length'] ?? 0);
      bytes += len;
    });
    if (process.env.NO_GL)
      await page.addInitScript(() => {
        const o = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (t, ...a) {
          return /webgl/.test(t) ? null : o.call(this, t, ...a);
        };
      });
    await page.addInitScript(() => {
      window.__perf = { lcp: 0, cls: 0, long: 0, longMs: 0 };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__perf.lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          window.__perf.long += 1;
          window.__perf.longMs += e.duration;
        }
      }).observe({ type: 'longtask', buffered: true });
    });
    const t0 = Date.now();
    await page.goto(BASE + p.path, { waitUntil: 'load' });
    await page.waitForTimeout(2500);
    const loadMs = Date.now() - t0;
    let fps = null;
    if (p.scroll) {
      fps = await page.evaluate(async () => {
        const frames = [];
        let last = performance.now();
        let run = true;
        const tick = (n) => {
          frames.push(n - last);
          last = n;
          if (run) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        const total = document.documentElement.scrollHeight - innerHeight;
        const steps = 60;
        for (let i = 0; i <= steps; i++) {
          window.scrollTo(0, (total * i) / steps);
          await new Promise((r) => setTimeout(r, 50));
        }
        run = false;
        frames.shift();
        frames.sort((a, b) => a - b);
        const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
        return {
          avgFps: Math.round(1000 / avg),
          p95ms: Math.round(frames[Math.floor(frames.length * 0.95)]),
          jank: frames.filter((f) => f > 50).length,
        };
      });
    }
    const perf = await page.evaluate(() => window.__perf);
    const heap = await cdp.send('Performance.getMetrics').catch(() => null);
    const hscroll = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    console.log(
      `${p.name.padEnd(9)} LCP ${Math.round(perf.lcp)}ms  CLS ${perf.cls.toFixed(3)}  long-tasks ${perf.long} (${Math.round(perf.longMs)}ms)  ` +
        `${reqs} req ~${Math.round(bytes / 1024)}KB  load ${loadMs}ms  h-scroll ${hscroll ? 'YES' : 'no'}` +
        (fps ? `  scroll: ${fps.avgFps}fps p95 ${fps.p95ms}ms jank ${fps.jank}` : ''),
    );
    void heap;
    await ctx.close();
  }
}
await browser.close();
