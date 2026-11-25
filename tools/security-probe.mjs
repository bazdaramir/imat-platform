// Dynamic security probe for the LOCAL production-style stack (your own system, test accounts only).
//   node tools/security-probe.mjs      (needs the stack up and an admin account; see AUDIT_* variables)
// Creates two throw-away candidates (e2e.audit.*), tries to break access control and input handling, deletes them.
import http from 'node:http';

const HOSTH = process.env.AUDIT_HOST ?? 'exam.localhost:8080';
const PORT = Number(process.env.AUDIT_PORT ?? 8080);
const ADMIN_USER = process.env.AUDIT_ADMIN ?? 'leila.moradi';
const ADMIN_PASSWORD =
  process.env.AUDIT_ADMIN_PASSWORD ?? process.env.SEED_DEMO_PASSWORD ?? 'Demo12345'; // local test password from .env.ci
const req = (method, path, { cookie, body, headers = {}, raw } = {}) =>
  new Promise((resolve, reject) => {
    const data = raw ?? (body === undefined ? undefined : JSON.stringify(body));
    const h = { Host: HOSTH, 'X-Requested-With': 'XMLHttpRequest', ...headers };
    if (data !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
    if (cookie) h.Cookie = cookie;
    if (data !== undefined) h['Content-Length'] = Buffer.byteLength(data);
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          /* not json */
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', reject);
    if (data !== undefined) r.write(data);
    r.end();
  });

const login = async (username, password, app) => {
  const r = await req('POST', '/api/v1/auth/login', { body: { username, password, app } });
  if (r.status !== 200) throw new Error(`login ${username}: ${r.status} ${r.text}`);
  return r.headers['set-cookie'][0].split(';')[0];
};
const out = (name, ok, detail = '') =>
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);

const adminCookie = await login(ADMIN_USER, ADMIN_PASSWORD, 'admin');
const tag = Date.now().toString(36);
const mk = async (name) => {
  const r = await req('POST', '/api/v1/admin/users', {
    cookie: adminCookie,
    body: {
      firstName: 'Audit',
      lastName: name,
      phone: `+98912${String(Math.floor(Math.random() * 9e6) + 1e6)}`,
      username: `e2e.audit.${name}.${tag}`,
      role: 'CANDIDATE',
      homeRegion: 'IR',
      password: 'Audit-Pass-12345',
    },
  });
  if (r.status !== 201) throw new Error('create ' + r.text);
  return { id: r.json.user.id, username: `e2e.audit.${name}.${tag}` };
};
const A = await mk('a');
const Bu = await mk('b');
const ca = await login(A.username, 'Audit-Pass-12345', 'candidate');
const cb = await login(Bu.username, 'Audit-Pass-12345', 'candidate');

// must-change-password is false for admin-created candidates with explicit password, so sessions are usable.
// 1. Candidate cannot call staff APIs
for (const p of [
  '/api/v1/admin/users',
  '/api/v1/admin/exams',
  '/api/v1/admin/payments?status=SUBMITTED',
  '/api/v1/admin/rates',
  '/api/v1/admin/audit',
  '/api/v1/admin/settings/ui',
]) {
  const r = await req('GET', p, { cookie: ca });
  out(`candidate → GET ${p}`, r.status === 403, String(r.status));
}
// 2. Candidate cannot write staff APIs / escalate
let r = await req('PATCH', `/api/v1/admin/users/${A.id}`, {
  cookie: ca,
  body: { role: 'SUPER_ADMIN' },
});
out('candidate → PATCH own user as admin (role escalation)', r.status === 403, String(r.status));
r = await req('POST', '/api/v1/auth/change-password', {
  cookie: ca,
  body: { currentPassword: 'x', newPassword: 'Another-Pass-1234', role: 'SUPER_ADMIN' },
});
out('change-password with extra field', [400, 401, 403].includes(r.status), String(r.status));
// 3. Admin-only user detail by candidate A on user B
r = await req('GET', `/api/v1/admin/users/${Bu.id}`, { cookie: ca });
out('candidate A → GET /admin/users/B', r.status === 403, String(r.status));
r = await req('GET', `/api/v1/admin/users/${A.id}`, { cookie: cb });
out('candidate B → GET /admin/users/A', r.status === 403, String(r.status));
// 4. me endpoints give only own data
const me = await req('GET', '/api/v1/auth/me', { cookie: ca });
out(
  '/auth/me does not expose password hash or national id',
  !/passwordHash|nationalIdEnc|national_id/i.test(me.text),
  me.text.slice(0, 120),
);
// 5. attempts of others / unknown
const exams = (
  await req('GET', '/api/v1/admin/exams?status=OPEN&pageSize=1', { cookie: adminCookie })
).json;
console.log('open exams:', exams?.items?.length ?? 0);
const fakeAttempt = '01a1f560-8f2f-73b0-9567-1d3279c9e749';
r = await req('GET', `/api/v1/attempts/${fakeAttempt}`, { cookie: ca });
out('candidate → GET unknown attempt', [403, 404].includes(r.status), String(r.status));
// 6. media without session / with random id
r = await req('GET', `/api/v1/media/${fakeAttempt}`);
out('media without session', [401, 403, 404].includes(r.status), String(r.status));
r = await req('GET', '/api/v1/media/..%2f..%2fetc%2fpasswd', { cookie: ca });
out('media path traversal', [400, 404].includes(r.status), String(r.status));
// 7. public endpoints
for (const p of ['/api/v1/metrics', '/api/v1/readyz', '/api/v1/healthz']) {
  r = await req('GET', p);
  console.log(`INFO  GET ${p} → ${r.status} ${r.text.slice(0, 80).replace(/\n/g, ' ')}`);
}
// 8. malformed input
r = await req('POST', '/api/v1/auth/login', {
  raw: '{"username":',
  headers: { 'Content-Type': 'application/json' },
});
out(
  'malformed JSON → 400, no stack trace',
  r.status === 400 && !/at .*\.(js|ts):\d+/.test(r.text),
  `${r.status} ${r.text.slice(0, 100)}`,
);
r = await req('POST', '/api/v1/auth/login', {
  body: { username: { $ne: null }, password: { $ne: null }, app: 'candidate' },
});
out(
  'NoSQL-style operator objects rejected',
  r.status === 400 || r.status === 401,
  String(r.status),
);
r = await req('POST', '/api/v1/auth/login', {
  body: { username: "' OR '1'='1", password: "' OR '1'='1", app: 'candidate' },
});
out('SQLi string in login → 401', r.status === 401, String(r.status));
r = await req('GET', '/api/v1/public/availability?username=' + encodeURIComponent("x' OR 1=1--"));
out('SQLi in availability param safe', r.status < 500, String(r.status));
const big = JSON.stringify({ username: 'a'.repeat(2_000_000), password: 'b', app: 'candidate' });
r = await req('POST', '/api/v1/auth/login', {
  raw: big,
  headers: { 'Content-Type': 'application/json' },
});
out('2 MB body rejected (413/400)', [400, 413].includes(r.status), String(r.status));
// 9. method handling
r = await req('TRACE', '/');
out('TRACE not allowed', [400, 404, 405, 501].includes(r.status), String(r.status));
// 10. host header
r = await req('GET', '/api/v1/public/config', { headers: { Host: 'evil.example' } });
console.log(`INFO  Host: evil.example → ${r.status} ${r.text.slice(0, 80)}`);
r = await req('GET', '/', {
  headers: { 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-For': '1.2.3.4' },
});
out('X-Forwarded-Host not reflected in HTML', !r.text.includes('evil.example'), String(r.status));
// 11. open redirect via next on the SPA is client side; check server redirects
r = await req('GET', '//evil.example/%2f..');
console.log(`INFO  //evil.example → ${r.status} location=${r.headers.location ?? '-'}`);

// cleanup
for (const u of [A, Bu])
  await req('DELETE', `/api/v1/admin/users/${u.id}`, { cookie: adminCookie, headers: {} });
console.log('cleanup done');
