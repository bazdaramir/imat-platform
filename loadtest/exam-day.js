/* global __ENV, __VU */
// k6 scenario "exam day" (CR5): 1,000 candidates log in within 3 minutes, start the same exam
// within ~1 minute, answer every question (change-then-confirm = 2 saves per question) while the
// client heartbeats every 30 s, then submit.
//
//   docker run --rm -i --network imat_default \
//     -e BASE_URL=http://nginx -e HOST_HEADER=exam.localhost -e VUS=1000 \
//     -v "$PWD/loadtest:/loadtest" grafana/k6 run /loadtest/exam-day.js
//
// Users lt.0001 … lt.NNNN and the "LOADTEST exam" come from `node dist/loadtest.js seed`.
// Afterwards `node dist/loadtest.js verify` proves nothing was lost (answers are deterministic).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const HOST = __ENV.HOST_HEADER || '';
const VUS = Number(__ENV.VUS || 1000);
const PASSWORD = __ENV.LT_PASSWORD || 'LoadTest123';
const LOGIN_SPREAD_S = Number(__ENV.LOGIN_SPREAD_S || 180); // 1,000 logins within 3 minutes
const START_SPREAD_S = Number(__ENV.START_SPREAD_S || 60); // everybody enters the room within 1 minute
const THINK_S = Number(__ENV.THINK_S || 3); // average seconds per question
const HEARTBEAT_S = 30;

export const options = {
  scenarios: {
    exam: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: __ENV.MAX_DURATION || '40m',
    },
  },
  thresholds: {
    'http_req_duration{name:save}': ['p(95)<1000'],
    'http_req_duration{name:start}': ['p(95)<1000'],
    'http_req_duration{name:state}': ['p(95)<1000'],
    'http_req_duration{name:login}': ['p(95)<3000'],
    'http_req_duration{name:submit}': ['p(95)<1000'],
    http_req_failed: ['rate<0.001'],
    checks: ['rate>0.999'],
    saves_failed: ['count==0'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const savesOk = new Counter('saves_ok');
const savesFailed = new Counter('saves_failed');
const startBytes = new Trend('start_payload_bytes');

/** Must match answerIndex() in apps/api/src/loadtest.ts. */
const answerIndex = (vu, q, n) => (vu * 7 + q * 3) % n;

function headers(withBody) {
  const h = { 'X-Requested-With': 'XMLHttpRequest' };
  if (withBody) h['Content-Type'] = 'application/json'; // the real client sends none for empty bodies
  if (HOST) h.Host = HOST;
  return h;
}
const json = (name) => ({ headers: headers(true), tags: { name } });
const plain = (name) => ({ headers: headers(false), tags: { name } });

export default function () {
  const vu = __VU;
  const username = `lt.${String(vu).padStart(4, '0')}`;
  const t0 = Date.now();

  // 1. Login burst, spread over LOGIN_SPREAD_S.
  sleep(Math.random() * LOGIN_SPREAD_S);
  const login = http.post(
    `${BASE}/api/v1/auth/login`,
    JSON.stringify({ username, password: PASSWORD, app: 'candidate' }),
    json('login'),
  );
  if (!check(login, { 'login 200': (r) => r.status === 200 })) return;

  // 2. Everybody waits for "start time", then enters within START_SPREAD_S (thundering herd).
  const startAt = LOGIN_SPREAD_S + 5 + Math.random() * START_SPREAD_S;
  sleep(Math.max(0, startAt - (Date.now() - t0) / 1000));

  const list = http.get(`${BASE}/api/v1/me/exams`, plain('exams'));
  // The newest LOADTEST exam (every seed creates a fresh one, so reruns start clean attempts).
  const exam = (list.json('items') || [])
    .filter((e) => e.title === 'LOADTEST exam')
    .sort((a, b) => (a.windowStart < b.windowStart ? 1 : -1))[0];
  if (!check(exam, { 'exam visible': (e) => !!e })) return;

  const start = http.post(`${BASE}/api/v1/me/exams/${exam.id}/attempt`, null, plain('start'));
  if (!check(start, { 'start 200': (r) => r.status === 200 })) return;
  startBytes.add(start.body.length);
  const room = start.json();
  const attemptId = room.attemptId;
  const questions = room.exam.sections.flatMap((s) => s.questions);

  // 3. Answer. Per question: first pick (seq a), then the final choice (seq a+1) after thinking.
  let seq = 0;
  let lastBeat = Date.now();
  questions.forEach((q, i) => {
    const number = i + 1;
    const first = q.options[Math.floor(Math.random() * q.options.length)].id;
    const final = q.options[answerIndex(vu, number, q.options.length)].id;
    for (const optionId of [first, final]) {
      seq += 1;
      const r = http.put(
        `${BASE}/api/v1/attempts/${attemptId}/answers/${q.id}`,
        JSON.stringify({ optionId, flagged: false, clientSeq: seq }),
        json('save'),
      );
      const good = check(r, {
        'save 200 applied': (x) => x.status === 200 && x.json('applied') === true,
      });
      if (good) savesOk.add(1);
      else savesFailed.add(1);
      sleep(0.3 + Math.random() * 0.4); // client debounce + human
    }
    // Per-question sequence numbers: each question has its own counter in the real client.
    seq = 0;
    sleep(Math.max(0, THINK_S * (0.5 + Math.random())));
    if (Date.now() - lastBeat > HEARTBEAT_S * 1000) {
      lastBeat = Date.now();
      const hb = http.get(`${BASE}/api/v1/attempts/${attemptId}`, plain('state'));
      check(hb, { 'heartbeat 200': (x) => x.status === 200 && !!x.json('serverNow') });
    }
  });

  // 4. Submit.
  const sub = http.post(`${BASE}/api/v1/attempts/${attemptId}/submit`, null, plain('submit'));
  check(sub, { 'submit 200': (r) => r.status === 200 && !!r.json('submittedAt') });
}
