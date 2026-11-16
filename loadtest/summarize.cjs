#!/usr/bin/env node
/**
 * Turns a k6 `--summary-export` file and the monitor CSV into the tables used in REPORT.md.
 *   node loadtest/summarize.cjs loadtest/out/summary.json loadtest/out/metrics.csv
 */
const fs = require('node:fs');

const [summaryFile = 'loadtest/out/summary.json', csvFile = 'loadtest/out/metrics.csv'] =
  process.argv.slice(2);
const s = JSON.parse(fs.readFileSync(summaryFile, 'utf8')).metrics;
const ms = (v) => (v === undefined ? '–' : v < 10 ? v.toFixed(1) : Math.round(v).toString());

const rows = [
  ['login', 'http_req_duration{name:login}'],
  ['start / resume (whole exam)', 'http_req_duration{name:start}'],
  ['save answer', 'http_req_duration{name:save}'],
  ['heartbeat', 'http_req_duration{name:state}'],
  ['submit', 'http_req_duration{name:submit}'],
  ['all requests', 'http_req_duration'],
];
console.log('| request | p50 ms | p95 ms | p99 ms | max ms |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const [label, key] of rows) {
  const m = s[key];
  if (!m) continue;
  console.log(`| ${label} | ${ms(m.med)} | ${ms(m['p(95)'])} | ${ms(m['p(99)'])} | ${ms(m.max)} |`);
}
const failed = s.http_req_failed;
const checks = s.checks;
console.log('');
console.log(
  `requests: ${s.http_reqs?.count}, failed: ${failed ? (failed.value * 100).toFixed(3) + '%' : '–'}, ` +
    `checks passed: ${checks ? (checks.value * 100).toFixed(3) + '%' : '–'}, ` +
    `saves ok: ${s.saves_ok?.count ?? '–'}, saves failed: ${s.saves_failed?.count ?? 0}, ` +
    `start payload: ${s.start_payload_bytes ? Math.round(s.start_payload_bytes.avg / 1024) + ' KiB avg' : '–'}`,
);

if (fs.existsSync(csvFile)) {
  const lines = fs.readFileSync(csvFile, 'utf8').trim().split('\n').slice(1);
  const by = new Map();
  let pgMax = 0;
  let activeMax = 0;
  for (const l of lines) {
    const [, name, cpu, mem, pgTotal, pgActive] = l.split(',');
    const c = by.get(name) ?? { cpu: 0, mem: 0 };
    c.cpu = Math.max(c.cpu, Number(cpu) || 0);
    c.mem = Math.max(c.mem, Number(mem) || 0);
    by.set(name, c);
    pgMax = Math.max(pgMax, Number(pgTotal) || 0);
    activeMax = Math.max(activeMax, Number(pgActive) || 0);
  }
  console.log('');
  console.log('| container | peak CPU % (100% = one core) | peak RAM MiB |');
  console.log('| --- | ---: | ---: |');
  for (const [name, c] of [...by].filter(([n]) => !/dev-|kuma/.test(n)).sort()) {
    console.log(
      `| ${name.replace(/^imat-/, '').replace(/-1$/, '')} | ${c.cpu.toFixed(0)} | ${c.mem.toFixed(0)} |`,
    );
  }
  console.log('');
  console.log(
    `Postgres connections (through PgBouncer): peak ${pgMax} total, ${activeMax} active at a sample.`,
  );
}
