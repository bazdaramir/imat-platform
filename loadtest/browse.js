/* global __ENV, __VU */
// k6 scenario "browse": everything except taking an exam. Visitors on the landing page, candidates who sign in and
// look at their exams and results, and a few admins working in the panel — all at once.
//
//   docker run --rm -i --network imat_default \
//     -e BASE_URL=http://nginx -e HOST_HEADER=exam.localhost -e VUS=600 -e ADMINS=20 \
//     -e ADMIN_USER=leila.moradi -e ADMIN_PASSWORD=... \
//     -v "$PWD/loadtest:/loadtest" grafana/k6 run /loadtest/browse.js
//
// Candidates are lt.0001 … lt.NNNN from `node dist/loadtest.js seed`.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const HOST = __ENV.HOST_HEADER || '';
const VUS = Number(__ENV.VUS || 600);
const ADMINS = Number(__ENV.ADMINS || 4); // one account: its login is limited to 5 per minute
const DURATION = __ENV.DURATION || '2m';
const PASSWORD = __ENV.LT_PASSWORD || 'LoadTest123';

export const options = {
  scenarios: {
    visitors: { executor: 'constant-vus', vus: VUS, duration: DURATION, exec: 'visitor' },
    admins: { executor: 'constant-vus', vus: ADMINS, duration: DURATION, exec: 'admin' },
  },
  thresholds: {
    'http_req_duration{kind:page}': ['p(95)<500'],
    'http_req_duration{kind:api}': ['p(95)<800'],
    'http_req_duration{kind:admin}': ['p(95)<1500'],
    'http_req_duration{kind:login}': ['p(95)<3000'],
    http_req_failed: ['rate<0.001'],
    checks: ['rate>0.999'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const h = (body) => {
  const x = { 'X-Requested-With': 'XMLHttpRequest' };
  if (body) x['Content-Type'] = 'application/json';
  if (HOST) x.Host = HOST;
  return x;
};
const get = (path, kind) =>
  http.get(`${BASE}${path}`, { headers: h(false), tags: { kind, name: path.split('?')[0] } });
const ok = (r, name) => check(r, { [`${name} ok`]: (x) => x.status === 200 });

let seenPlans = false;
export function visitor() {
  const vu = ((__VU - 1) % 1000) + 1;
  ok(get('/', 'page'), 'landing');
  ok(get('/api/v1/public/config', 'api'), 'config');
  // the plans lookup is limited per IP (anti-bot); a real visitor has their own IP, our virtual ones share one: once each
  if (!seenPlans) {
    ok(get('/api/v1/public/registration', 'api'), 'plans');
    seenPlans = true;
  }
  sleep(1 + Math.random() * 2);
  const login = http.post(
    `${BASE}/api/v1/auth/login`,
    JSON.stringify({
      username: `lt.${String(vu).padStart(4, '0')}`,
      password: PASSWORD,
      app: 'candidate',
    }),
    { headers: h(true), tags: { kind: 'login', name: 'login' } },
  );
  if (!ok(login, 'login')) return;
  for (let i = 0; i < 6; i++) {
    ok(get('/api/v1/auth/me', 'api'), 'me');
    ok(get('/api/v1/me/exams', 'api'), 'my exams');
    ok(get('/api/v1/me/results', 'api'), 'my results');
    ok(get('/api/v1/me/archive', 'api'), 'archive');
    sleep(2 + Math.random() * 3);
  }
}

let adminSession = false; // an admin signs in once, then works (the per-user login limit would stop a login loop)
export function admin() {
  if (!adminSession) {
    const login = http.post(
      `${BASE}/api/v1/auth/login`,
      JSON.stringify({
        username: __ENV.ADMIN_USER || 'leila.moradi',
        password: __ENV.ADMIN_PASSWORD || 'Demo12345',
        app: 'admin',
      }),
      { headers: h(true), tags: { kind: 'login', name: 'admin-login' } },
    );
    if (!ok(login, 'admin login')) {
      sleep(10);
      return;
    }
    adminSession = true;
  }
  for (const p of [
    '/api/v1/admin/dashboard',
    '/api/v1/admin/exams?pageSize=20',
    '/api/v1/admin/users?pageSize=20&role=CANDIDATE',
    '/api/v1/admin/questions?pageSize=20',
    '/api/v1/admin/payments?status=SUBMITTED&pageSize=20',
    '/api/v1/admin/rates',
    '/api/v1/admin/topics',
  ]) {
    ok(get(p, 'admin'), p.split('?')[0]);
    sleep(0.5 + Math.random());
  }
  sleep(2);
}
