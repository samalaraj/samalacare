// Full feature checklist: runs every server and browser test against a running test server and
// writes one report. Any failed check fails the run (and so the build).
//
// Run:  BASE=http://localhost:8080 PG_CONTAINER=samalacare-postgres-1 \
//       API_RESTART="docker restart samalacare-api-1" node tests/regression/run.js
// Needs: the server with DEMO_CODES=true, DESK_USERS=+919999900001, OPERATOR_NAME, CONTACT_EMAIL;
//        Playwright (NODE_PATH); `docker exec` access to the database container.
// Writes dist/regression-report.md (and the GitHub run summary when in Actions).
//
// When a feature is added or changed, add its checks to a test below (or a new test file here),
// and add the feature to docs/REGRESSION_CHECKLIST.md. tests/regression/guard.js checks both.
const { spawnSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const PG = process.env.PG_CONTAINER || 'pg';
const restartApi = () => {
  // The API keeps its rate limits in memory, so it is restarted between suites that sign up many people.
  if (!process.env.API_RESTART) return;
  execSync(process.env.API_RESTART, { stdio: 'ignore' });
  const base = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
  for (let i = 0; i < 60; i++) {
    try { execSync(`curl -fs ${base}/api/health`, { stdio: 'ignore' }); return; } catch { execSync('sleep 2'); }
  }
  throw new Error('The API did not come back after a restart');
};
const seedDemo = () => {
  execSync(`node server/tools/seed-demo.mjs --mobile +919000000001 --pin 2468 | docker exec -i ${PG} psql -q -U samalacare samalacare`, { cwd: ROOT, stdio: 'ignore', shell: '/bin/bash' });
};

// Each suite: the file, what it covers (as in docs/REGRESSION_CHECKLIST.md), and what to do first.
const SUITES = [
  { file: 'tests/api/api.js', what: 'Server: sign-in, PIN, permissions, pairing, help card, media, location, safe-place alerts, desk', before: restartApi },
  { file: 'tests/api/places.js', what: 'Server: safe places with time slots, "We\'re out", car trips and late alerts' },
  { file: 'tests/api/locate.js', what: 'Server: location on demand ("Find Ram\'s phone now"): only the family asks, the phone answers once, old questions dropped' },
  { file: 'tests/api/media.js', what: 'Server: documents (family only until shown), programs refused, who may download' },
  { file: 'tests/e2e/phases.js', what: 'Browser: sign-up, setup, Talk, SOS, offline notes and log-out, PIN, Ram\'s phone, places, passport, help card, desk, privacy', before: restartApi },
  { file: 'tests/e2e/families.js', what: 'Browser: 5 families, who sees what, offline sync, caregivers on and off shift, two versions', before: restartApi },
  { file: 'tests/e2e/v8.js', what: 'Browser: place slots, "We\'re out", car trips, many photos, learning page, month by month', before: () => { restartApi(); seedDemo(); } },
  { file: 'tests/e2e/intro.js', what: 'Browser: intro video on first open, Skip, not again, watch again from log-in and More, never on Ram\'s phone', before: restartApi },
  { file: 'tests/e2e/v81.js', what: 'Browser: Camera and Document buttons, documents family only, Show/Hide to Ram, programs refused, Open', before: restartApi },
  { file: 'tests/e2e/v83.js', what: 'Browser: Ram\'s Mic, Eating and Playing questions, permissions page, "Find Ram\'s phone now" (no trail)', before: restartApi },
  { file: 'tests/e2e/v82.js', what: 'Browser: Talk carries what was heard forward correctly (night wake-ups, a.m./p.m., "8830", nothing dropped on save)', before: restartApi },
];

const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const rows = [];
let allOk = true;
for (const s of SUITES) {
  if (only && !only.some((o) => s.file.includes(o))) continue;
  console.log(`\n===== ${s.file} =====`);
  const started = Date.now();
  let out = '', status = 1;
  try {
    if (s.before) s.before();
    const r = spawnSync('node', [s.file], { cwd: ROOT, env: process.env, encoding: 'utf8', timeout: 30 * 60000, maxBuffer: 64 * 1024 * 1024 });
    out = `${r.stdout || ''}${r.stderr || ''}`;
    status = r.status ?? 1;
  } catch (e) { out = String(e.stack || e); }
  process.stdout.write(out);
  const pass = (out.match(/^PASS/gm) || []).length;
  const fail = out.split('\n').filter((l) => /^FAIL/.test(l));
  const ok = status === 0 && fail.length === 0 && pass > 0;
  if (!ok) allOk = false;
  rows.push({ ...s, ok, pass, fail, status, mins: ((Date.now() - started) / 60000).toFixed(1), tail: ok ? '' : out.split('\n').slice(-8).join(' ') });
}

const total = rows.reduce((a, r) => a + r.pass + r.fail.length, 0);
const passed = rows.reduce((a, r) => a + r.pass, 0);
const md = [
  '# Full feature checklist: server and browser',
  '',
  `${allOk ? 'All passed' : '**Something broke**'}: ${passed} of ${total} checks passed in ${rows.length} test files.`,
  '',
  '| Result | Test | Covers | Checks | Minutes |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.ok ? 'PASS' : '**FAIL**'} | \`${r.file}\` | ${r.what} | ${r.pass} passed${r.fail.length ? `, ${r.fail.length} failed` : ''} | ${r.mins} |`),
  '',
  ...rows.filter((r) => !r.ok).flatMap((r) => [`### What failed in \`${r.file}\``, '', ...(r.fail.length ? r.fail.map((f) => `- ${f.replace(/^FAIL\s+/, '')}`) : [`- The test stopped (exit ${r.status}): ${r.tail.slice(0, 600)}`]), '']),
].join('\n');
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'dist', 'regression-report.md'), md + '\n');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
console.log(`\n${md}`);
process.exit(allOk ? 0 : 1);
