// Version 0.8.0 server test: safe places with several time slots, "We're out" places,
// "In the car now" trips (pause alerts, arrive, late) and migration 007.
// Run:  BASE=http://localhost node tests/api/places.js    (server with DEMO_CODES=true; needs `docker exec pg psql`)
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
  const phone = `+9197${RUN}${String(++seq).padStart(2, '0')}`;
  const s = await call('/api/auth/start', { body: { kind: 'mobile', value: phone } });
  const v = await call('/api/auth/verify', { body: { kind: 'mobile', value: phone, code: s.j.demo_code } });
  return v.j.session_token;
}
// Ram's phone with location on, and a parent.
async function family() {
  const owner = await signup(); const circle = uid();
  await up(owner, [put('circle', circle, { name: 'T' }), put('membership', uid(), { circle_id: circle, role: 'owner', display_name: 'P' })]);
  await up(owner, [put('ram_profile', uid(), { circle_id: circle, name: 'Aarav', location_on: 1 })]);
  const code = (await call(`/api/circles/${circle}/ram-pairing`, { token: owner, body: {} })).j.code;
  const ram = (await call('/api/auth/pair', { body: { code } })).j.session_token;
  return { owner, circle, ram };
}
// IST "HH:MM" strings around now.
const ist = (offMin) => { const d = new Date(Date.now() + 330 * 60000 + offMin * 60000); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const coversNow = [{ from: ist(-120), to: ist(120) }];
const notNow = [{ from: ist(180), to: ist(240) }];
const HOME = [12.9716, 77.5946], SCHOOL = [12.98, 77.6], FAR = [12.9, 77.7], MOVIE = [13.05, 77.5];
const ping = (f, [lat, lng], accuracy = 5) => call('/api/location', { token: f.ram, body: { points: [{ lat, lng, accuracy, at: new Date().toISOString() }] } });
const exits = (f) => Number(sql(`select count(*) from event where circle_id='${f.circle}' and kind='fence_exit'`));
const place = (f, id, name, [lat, lng], extra = {}) => up(f.owner, [put('place', id, { circle_id: f.circle, name, lat, lng, radius_m: 200, active: 1, ...extra })]);

(async () => {
  check('migration 007 applied and trip table exists', sql("select count(*) from schema_migration where name='007_places_v2.sql'") === '1' && sql("select count(*) from information_schema.tables where table_name='trip'") === '1');
  check('trip is in the replication publication (sync)', Number(sql("select count(*) from pg_publication_tables where tablename='trip'")) >= 1);

  // 1. Two places whose times overlap: leaving one is travel time, no alert
  let f = await family(); let home = uid(), school = uid();
  let r = await place(f, home, 'Home', HOME, { slots: JSON.stringify(coversNow) });
  check('place with several time slots saved (slots as JSON text)', r.status === 200 && r.j.skipped === 0, JSON.stringify(r.j));
  await place(f, school, 'School', SCHOOL, { slots: JSON.stringify(coversNow) });
  await ping(f, HOME); await ping(f, FAR); await sleep(800);
  check('overlapping slots: leaving Home toward School is travel time, no alert', exits(f) === 0, `exits=${exits(f)}`);

  // 2. Same, with school not watched now: alert
  f = await family(); home = uid(); school = uid();
  await place(f, home, 'Home', HOME, { slots: JSON.stringify(coversNow) });
  await place(f, school, 'School', SCHOOL, { slots: JSON.stringify(notNow) });
  await ping(f, HOME); await ping(f, FAR); await sleep(800);
  check('no overlap: leaving Home inside its time slot alerts', exits(f) === 1, `exits=${exits(f)}`);

  // 3. Home slot not covering now: not watched
  f = await family(); home = uid();
  await place(f, home, 'Home', HOME, { slots: JSON.stringify(notNow) });
  await ping(f, HOME); await ping(f, FAR); await sleep(600);
  check('leaving a place outside its time slots does not alert', exits(f) === 0);

  // 4. Several slots: any one covering now counts
  f = await family(); home = uid();
  await place(f, home, 'Home', HOME, { slots: JSON.stringify([...notNow, ...coversNow]) });
  await ping(f, HOME); await ping(f, FAR); await sleep(600);
  check('with several slots, one that covers now is enough', exits(f) === 1);

  // 5. We're out: only that place counts
  f = await family(); home = uid(); const movie = uid();
  await place(f, home, 'Home', HOME);
  await place(f, movie, "We're out", MOVIE, { kind: 'out', until: new Date(Date.now() + 2 * 3600e3).toISOString(), radius_m: 300 });
  await ping(f, HOME); await ping(f, FAR); await sleep(600);
  check('while "We\'re out" is on, leaving Home does not alert', exits(f) === 0, `exits=${exits(f)}`);
  await ping(f, MOVIE); await ping(f, FAR); await sleep(800);
  check('leaving the "We\'re out" place does alert', exits(f) === 1, `exits=${exits(f)}`);

  // 6. Expired out place
  f = await family(); home = uid(); const old = uid();
  await place(f, home, 'Home', HOME);
  await place(f, old, "We're out", MOVIE, { kind: 'out', until: new Date(Date.now() - 3600e3).toISOString() });
  await ping(f, HOME); await ping(f, FAR); await sleep(600);
  check('an ended "We\'re out" no longer silences Home alerts', exits(f) === 1, `exits=${exits(f)}`);

  // 7. Trip pauses alerts, arrival ends it
  f = await family(); home = uid(); school = uid(); const trip = uid();
  await place(f, home, 'Home', HOME, { drive_min: 20 });
  await place(f, school, 'School', SCHOOL);
  r = await up(f.owner, [put('trip', trip, { circle_id: f.circle, to_place_id: school, to_name: 'School', started_at: new Date().toISOString(), due_at: new Date(Date.now() + 30 * 60000).toISOString(), status: 'on', by_name: 'P' })]);
  check('a trip can be started (saved by the family)', r.j.skipped === 0 && sql(`select status from trip where id='${trip}'`) === 'on', JSON.stringify(r.j));
  await ping(f, HOME); await ping(f, FAR); await sleep(600);
  check('"In the car now": leaving Home is not an alert', exits(f) === 0);
  await ping(f, SCHOOL); await sleep(600);
  check('reaching the place ends the trip (arrived)', sql(`select status from trip where id='${trip}'`) === 'arrived', sql(`select status from trip where id='${trip}'`));
  r = await up(f.ram, [put('trip', uid(), { circle_id: f.circle, to_name: 'x', started_at: new Date().toISOString(), due_at: new Date().toISOString() })]);
  check("Ram's phone cannot start a trip", r.j.skipped === 1);
  const stranger = await signup();
  r = await up(stranger, [put('trip', uid(), { circle_id: f.circle, to_name: 'x', started_at: new Date().toISOString(), due_at: new Date().toISOString() })]);
  check('a stranger cannot start a trip in this family', r.j.skipped === 1);

  // 8. Late trip tells the family (checked every minute)
  f = await family(); const late = uid(); school = uid();
  await place(f, school, 'School', SCHOOL);
  await up(f.owner, [put('trip', late, { circle_id: f.circle, to_place_id: school, to_name: 'School', started_at: new Date(Date.now() - 60 * 60000).toISOString(), due_at: new Date(Date.now() - 20 * 60000).toISOString(), status: 'on', by_name: 'P' })]);
  let status = 'on'; for (let i = 0; i < 20 && status === 'on'; i++) { await sleep(5000); status = sql(`select status from trip where id='${late}'`); }
  check('a trip not arrived 15 minutes after it was due becomes late', status === 'late', status);
  await sleep(1200);
  check('late trip makes a timeline event and a support-desk alert', sql(`select count(*) from event where circle_id='${f.circle}' and kind='trip_late'`) === '1' && sql(`select count(*) from desk_alert where circle_id='${f.circle}' and kind='trip_late'`) === '1');

  // 9. Robustness
  r = await up(f.owner, [put('place', uid(), { circle_id: f.circle, name: 'Odd', lat: 12.9, lng: 77.5, radius_m: 150.4, drive_min: 17.6, slots: [{ from: '07:00', to: '09:00', days: 'mon' }], active: 1 })]);
  check('decimal size/drive time and a real JSON array for slots do not break the upload', r.status === 200 && r.j.skipped === 0, JSON.stringify(r.j));
  r = await up(f.owner, [put('place', uid(), { circle_id: f.circle, name: 'Bad', lat: 12.9, lng: 77.5, radius_m: 150, slots: '{not json', active: 1 })]);
  check('broken slots text does not crash the server', r.status === 200);
  await ping(f, HOME);
  r = await ping(f, FAR);
  check('location still works with a broken-slots place in the family', r.status === 200 && r.j.ok === true, JSON.stringify(r.j));

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
