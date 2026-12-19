// Version 0.8.3 server test: location on demand. A parent taps "Find Ram's phone now"; Ram's phone
// sees the open question (through sync, or by checking /api/location/ask about every 15 minutes),
// sends one position, and the question closes. Only the family can ask, only when location is on.
// Leaving a safe place still alerts (tests/api/places.js).
// Run:  BASE=http://localhost node tests/api/locate.js    (server with DEMO_CODES=true; needs `docker exec pg psql`)
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const PG = process.env.PG_CONTAINER || 'pg';
const RUN = String(Date.now()).slice(-6);
let n = 0, failed = 0, seq = 0;
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };
const sql = (q) => require('child_process').execSync(`docker exec ${PG} psql -U samalacare -d samalacare -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
async function call(path, { token, body } = {}) {
  const r = await fetch(BASE + path, { method: body !== undefined ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* */ } return { status: r.status, j };
}
const uid = () => crypto.randomUUID();
const up = (token, batch) => call('/api/sync/upload', { token, body: { batch } });
const put = (type, id, data) => ({ op: 'PUT', type, id, data });
const patch = (type, id, data) => ({ op: 'PATCH', type, id, data });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function signup() {
  const phone = `+9196${RUN}${String(++seq).padStart(2, '0')}`;
  const s = await call('/api/auth/start', { body: { kind: 'mobile', value: phone } });
  const v = await call('/api/auth/verify', { body: { kind: 'mobile', value: phone, code: s.j.demo_code } });
  return v.j.session_token;
}

(async () => {
  const owner = await signup(); const circle = uid(); const prof = uid();
  await up(owner, [put('circle', circle, { name: 'T' }), put('membership', uid(), { circle_id: circle, role: 'owner', display_name: 'P' })]);
  await up(owner, [put('ram_profile', prof, { circle_id: circle, name: 'Aarav', location_on: 0 })]);
  const code = (await call(`/api/circles/${circle}/ram-pairing`, { token: owner, body: {} })).j.code;
  const ram = (await call('/api/auth/pair', { body: { code } })).j.session_token;
  const stranger = await signup();

  let r = await call('/api/location/ask', { token: owner, body: {} });
  check('asking is refused while location from the phone is off', r.status === 403, `status ${r.status}`);
  await up(owner, [patch('ram_profile', prof, { location_on: 1 })]);

  r = await call('/api/location/ask', { token: ram, body: {} });
  check("Ram's own phone cannot ask", r.status === 403, `status ${r.status}`);
  r = await call('/api/location/ask', { token: stranger, body: {} });
  check('someone outside the family cannot ask', r.status === 403, `status ${r.status}`);
  r = await call('/api/location/ask', { body: {} });
  check('asking needs a sign-in', r.status === 401, `status ${r.status}`);

  r = await call('/api/location/ask', { token: ram });
  check("Ram's phone: no open question before anyone asks", r.status === 200 && r.j.ask === false, JSON.stringify(r.j));

  r = await call('/api/location/ask', { token: owner, body: {} });
  check('a parent taps "Find Aarav\'s phone now"', r.status === 200 && r.j.ok === true && !!r.j.asked_at, JSON.stringify(r.j));
  const first = r.j.asked_at;
  check('the question is saved for sync to Ram\'s phone (ram_profile.location_ask_at)', sql(`select location_ask_at is not null from ram_profile where id='${prof}'`) === 't');
  r = await call('/api/location/ask', { token: owner, body: {} });
  check('tapping again within 20 seconds does not ask again', r.status === 200 && r.j.asked_at === first, `${first} / ${r.j.asked_at}`);

  r = await call('/api/location/ask', { token: ram });
  check("Ram's phone sees the open question", r.j.ask === true, JSON.stringify(r.j));
  r = await call('/api/location/ask', { token: stranger });
  check('a stranger never sees an open question', r.j.ask === false, JSON.stringify(r.j));

  r = await call('/api/location', { token: ram, body: { points: [{ lat: 12.9716, lng: 77.5946, accuracy: 8, at: new Date().toISOString() }] } });
  check("Ram's phone answers with one position", r.status === 200 && r.j.ok === true, JSON.stringify(r.j));
  check('the family sees where the phone is now', sql(`select round(lat::numeric,4) from last_location where circle_id='${circle}'`) === '12.9716');
  r = await call('/api/location/ask', { token: ram });
  check('after the answer the question is closed (the phone stops sending)', r.j.ask === false, JSON.stringify(r.j));

  // An old question (over an hour) is not answered any more.
  sql(`update ram_profile set location_ask_at = now() - interval '2 hours', location_answered_at = now() - interval '3 hours' where id='${prof}'`);
  r = await call('/api/location/ask', { token: ram });
  check('a question older than an hour is dropped', r.j.ask === false, JSON.stringify(r.j));

  // Location turned off: no open question, and nothing is kept.
  await call('/api/location/ask', { token: owner, body: {} });
  await up(owner, [patch('ram_profile', prof, { location_on: 0 })]);
  r = await call('/api/location/ask', { token: ram });
  check('with location turned off, the phone sees no question', r.j.ask === false, JSON.stringify(r.j));

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
