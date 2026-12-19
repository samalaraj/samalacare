// SamalaCare server (API) test: auth, PIN, uploads and permissions, pairing, help card, media,
// location and safe-place alerts, support desk.
// Run:  BASE=http://localhost node tests/api/api.js     (server with DEMO_CODES=true)
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const RUN = String(Date.now()).slice(-6);
let n = 0, failed = 0;
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };

async function call(path, { token, body, method, raw } = {}) {
  const r = await fetch(BASE + path, {
    method: method || (body !== undefined ? 'POST' : 'GET'),
    headers: { ...(raw ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: raw ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { j = { _text: text }; }
  return { status: r.status, j };
}
let phoneSeq = 0;
const newPhone = () => `+9198${RUN}${String(++phoneSeq).padStart(2, '0')}`;
async function signup(phone = newPhone()) {
  const s = await call('/api/auth/start', { body: { kind: 'mobile', value: phone } });
  const v = await call('/api/auth/verify', { body: { kind: 'mobile', value: phone, code: s.j.demo_code, deviceLabel: 'test' } });
  return { phone, token: v.j.session_token, id: v.j.person?.id, isNew: v.j.is_new, me: v.j.person };
}
const uid = () => crypto.randomUUID();
const up = (token, batch) => call('/api/sync/upload', { token, body: { batch } });
const put = (type, id, data) => ({ op: 'PUT', type, id, data });
const patch = (type, id, data) => ({ op: 'PATCH', type, id, data });
const sql = (q) => require('child_process').execSync(`docker exec ${process.env.PG_CONTAINER || 'pg'} psql -U samalacare -d samalacare -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();

async function makeFamily(label) {
  const owner = await signup();
  const circle = uid();
  const r = await up(owner.token, [
    put('circle', circle, { name: label }),
    put('membership', uid(), { circle_id: circle, role: 'owner', display_name: 'Parent ' + label }),
  ]);
  const ram = sql(`select ram_person_id from circle where id='${circle}'`);
  return { owner, circle, ram, uploadRes: r };
}

(async () => {
  // ---------- health / public ----------
  check('health ok', (await call('/api/health')).status === 200);
  const info = await call('/api/info');
  check('info shows operator', info.j.operator === 'Test Operator' && info.j.contact_email === 'test@example.com', JSON.stringify(info.j));

  // ---------- OTP / sign-up ----------
  let r = await call('/api/auth/start', { body: { kind: 'mobile', value: '12345' } });
  check('bad mobile rejected', r.status === 400);
  r = await call('/api/auth/start', { body: { kind: 'email', value: 'nope' } });
  check('bad email rejected', r.status === 400);
  const A = await signup();
  check('sign up creates a person', A.isNew === true && !!A.token, JSON.stringify(A.me));
  const A2 = await signup(A.phone);
  check('sign in again is not new, same person', A2.isNew === false && A2.id === A.id);
  check('mobile formats normalise (10-digit == +91)', (await call('/api/auth/lookup', { body: { kind: 'mobile', value: A.phone.replace('+91', '') } })).j.exists === true);
  check('mobile with spaces/dashes normalises', (await call('/api/auth/lookup', { body: { kind: 'mobile', value: A.phone.replace('+91', '+91 ').replace(/(\d{5})(\d{5})$/, '$1-$2') } })).j.exists === true);
  const B = newPhone();
  const sb = await call('/api/auth/start', { body: { kind: 'mobile', value: B } });
  let bad = 0; for (let i = 0; i < 5; i++) { const v = await call('/api/auth/verify', { body: { kind: 'mobile', value: B, code: '000000' } }); if (v.status === 400) bad++; }
  const vgood = await call('/api/auth/verify', { body: { kind: 'mobile', value: B, code: sb.j.demo_code } });
  check('5 wrong codes lock that code (correct one then refused)', bad === 5 && vgood.status === 400, `bad=${bad} good=${vgood.status}`);
  let limited = false; for (let i = 0; i < 8; i++) { const s = await call('/api/auth/start', { body: { kind: 'mobile', value: B } }); if (s.status === 400) limited = true; }
  check('code requests are rate limited (6 per hour)', limited);
  const reuse = await call('/api/auth/verify', { body: { kind: 'mobile', value: A.phone, code: '123456' } });
  check('code cannot be reused / guessed', reuse.status === 400);
  // email sign in and backup email
  const em = `t${RUN}@example.com`;
  const es = await call('/api/auth/start', { body: { kind: 'email', value: em.toUpperCase() } });
  const ev = await call('/api/auth/verify', { body: { kind: 'email', value: em, code: es.j.demo_code } });
  check('email sign up works (case-insensitive)', ev.status === 200 && ev.j.is_new);
  const bs = await call('/api/me/backup-email/start', { token: A.token, body: { email: `b${RUN}@example.com` } });
  const bv = await call('/api/me/backup-email/verify', { token: A.token, body: { email: `b${RUN}@example.com`, code: bs.j.demo_code } });
  check('backup email can be added', bv.status === 200 && bv.j.backup_email, JSON.stringify(bv.j));
  const lk = await call('/api/auth/lookup', { body: { kind: 'email', value: `b${RUN}@example.com` } });
  check('backup email can be used to find account', lk.j.exists === true);
  const bs2 = await call('/api/me/backup-email/start', { token: A.token, body: { email: `b${RUN}@example.com` } });
  const bv2 = await call('/api/me/backup-email/verify', { token: A.token, body: { email: `b${RUN}@example.com`, code: bs2.j.demo_code } });
  check('re-adding the same backup email does not break', bv2.status === 200, JSON.stringify(bv2.j).slice(0, 200));

  // ---------- PIN ----------
  r = await call('/api/me/pin', { token: A.token, body: { pin: '12' } });
  check('short PIN rejected', r.status === 400);
  r = await call('/api/me/pin', { token: A.token, body: { pin: '12ab' } });
  check('non-digit PIN rejected', r.status === 400);
  r = await call('/api/me/pin', { token: A.token, body: { pin: '4821' } });
  check('PIN set', r.status === 200 && r.j.has_pin === true);
  r = await call('/api/me/pin', { body: { pin: '4821' } });
  check('PIN needs sign-in', r.status === 401);
  r = await call('/api/auth/lookup', { body: { kind: 'mobile', value: A.phone } });
  check('lookup says has_pin', r.j.has_pin === true);
  r = await call('/api/auth/pin', { body: { kind: 'mobile', value: A.phone, pin: '4821' } });
  check('PIN log-in works', r.status === 200 && r.j.person?.id === A.id);
  r = await call('/api/auth/pin', { body: { kind: 'mobile', value: A.phone, pin: null } });
  check('null PIN is a clean 400, not a crash', r.status === 400, `status ${r.status}`);
  for (let i = 0; i < 5; i++) r = await call('/api/auth/pin', { body: { kind: 'mobile', value: A.phone, pin: '0000' } });
  check('5 wrong PINs lock it', /Too many/.test(r.j.error || ''), r.j.error);
  r = await call('/api/auth/pin', { body: { kind: 'mobile', value: A.phone, pin: '4821' } });
  check('locked PIN refuses even the right PIN', r.status === 400);
  // forgot PIN: a code login then new PIN clears the lock
  const A3 = await signup(A.phone);
  await call('/api/me/pin', { token: A3.token, body: { pin: '9999' } });
  r = await call('/api/auth/pin', { body: { kind: 'mobile', value: A.phone, pin: '9999' } });
  check('new PIN clears the lock', r.status === 200);

  // ---------- session ----------
  r = await call('/api/auth/token', { token: A.token, body: {} });
  check('sync token issued', r.status === 200 && r.j.token && r.j.powersync_url);
  r = await call('/api/me', { token: 'garbage' });
  check('bad session = 401', r.status === 401);
  const tmp = await signup();
  await call('/api/auth/signout', { token: tmp.token, body: {} });
  check('signed-out session no longer works', (await call('/api/me', { token: tmp.token })).status === 401);
  r = await call('/api/me', { token: A.token, body: { display_name: '  Asha  ' } });
  check('name saved (trimmed)', r.j.display_name === 'Asha', JSON.stringify(r.j.display_name));

  // ---------- circle + upload permissions ----------
  const F = await makeFamily('F1');
  check('new circle upload accepted', F.uploadRes.status === 200 && F.uploadRes.j.skipped === 0, JSON.stringify(F.uploadRes.j));
  check("Ram's person made with the circle", !!F.ram);
  const outsider = await signup();
  r = await up(outsider.token, [put('membership', uid(), { circle_id: F.circle, role: 'owner', display_name: 'Hacker' })]);
  check('stranger cannot make themselves owner', r.j.skipped === 1);
  r = await up(outsider.token, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'hi', at: new Date().toISOString() })]);
  check('stranger cannot write events in someone else\'s circle', r.j.skipped === 1);
  r = await up(outsider.token, [put('circle', F.circle, { name: 'stolen' })]);
  check('stranger cannot re-create someone else\'s circle', r.j.skipped === 1);
  r = await up(outsider.token, [put('ram_profile', uid(), { circle_id: F.circle, name: 'X' })]);
  check('stranger cannot write Ram profile', r.j.skipped === 1);
  const prof = uid();
  r = await up(F.owner.token, [put('ram_profile', prof, { circle_id: F.circle, name: 'Aarav', age: 17, about: 'likes trains', chimes: 1 })]);
  check('owner writes Ram profile', r.j.skipped === 0);
  check("Ram's person name follows profile", sql(`select display_name from person where id='${F.ram}'`) === 'Aarav');
  // numeric edge cases: a bad value must not make the whole upload fail forever
  r = await up(F.owner.token, [patch('ram_profile', prof, { age: 17.5 })]);
  check('decimal age does not crash the upload', r.status === 200, `status ${r.status}`);
  r = await up(F.owner.token, [patch('ram_profile', prof, { age: 'seventeen' })]);
  check('text in a number column does not crash the upload', r.status === 200, `status ${r.status}`);
  r = await up(F.owner.token, [put('place', uid(), { circle_id: F.circle, name: 'School', lat: 12.9, lng: 77.6, radius_m: 200.7, active: 1 })]);
  check('decimal radius does not crash the upload', r.status === 200, `status ${r.status}`);
  r = await up(F.owner.token, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'x', at: 'not a date' })]);
  check('garbage date does not crash the upload', r.status === 200, `status ${r.status}`);
  r = await up(F.owner.token, [{ op: 'PUT', type: 'event', id: uid(), data: null }]);
  check('missing data does not crash the upload', r.status === 200, `status ${r.status}`);
  r = await up(F.owner.token, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'obj data', data: { a: 1 }, at: new Date().toISOString() })]);
  check('object in data column saved', r.status === 200 && r.j.skipped === 0, JSON.stringify(r.j));
  r = await call('/api/sync/upload', { token: F.owner.token, body: {} });
  check('upload with no batch is OK', r.status === 200);
  r = await call('/api/sync/upload', { body: { batch: [] } });
  check('upload needs sign-in', r.status === 401);

  // family member (invite), caregiver, ram pairing
  const famPhone = newPhone();
  const fam = await signup(famPhone);
  const memId = uid();
  r = await up(F.owner.token, [put('membership', memId, { circle_id: F.circle, role: 'family', display_name: 'Mum', invite_phone: famPhone })]);
  check('owner adds existing user as family (active immediately)', r.j.skipped === 0 && sql(`select status from membership where id='${memId}'`) === 'active');
  const newbie = newPhone();
  const invId = uid();
  r = await up(F.owner.token, [put('membership', invId, { circle_id: F.circle, role: 'caregiver', display_name: 'Care', invite_phone: newbie, shift_start: '00:00', shift_end: '23:59' })]);
  check('owner invites a caregiver by number', r.j.skipped === 0 && sql(`select status from membership where id='${invId}'`) === 'invited');
  const cg = await signup(newbie);
  check('invitation accepted on sign-up', sql(`select status from membership where id='${invId}'`) === 'active' && cg.me.display_name === 'Care', JSON.stringify(cg.me));
  r = await up(fam.token, [put('membership', uid(), { circle_id: F.circle, role: 'family', display_name: 'Sneaky', invite_phone: newPhone() })]);
  check('family (non-owner) cannot invite people', r.j.skipped === 1);
  r = await up(fam.token, [{ op: 'DELETE', type: 'membership', id: memId }]);
  check('family cannot remove members', r.j.skipped === 1);
  r = await up(F.owner.token, [{ op: 'DELETE', type: 'membership', id: invId }]);
  check('owner can remove a member', r.j.skipped === 0 && sql(`select status from membership where id='${invId}'`) === 'removed');
  r = await up(cg.token, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'after removal', at: new Date().toISOString() })]);
  check('removed caregiver can no longer write', r.j.skipped === 1);
  // caregiver outside shift
  const shiftPhone = newPhone(); const shiftId = uid();
  await up(F.owner.token, [put('membership', shiftId, { circle_id: F.circle, role: 'caregiver', display_name: 'Night', invite_phone: shiftPhone, shift_start: '02:00', shift_end: '03:00', shift_days: 'mon' })]);
  const night = await signup(shiftPhone);
  r = await up(night.token, [put('event', uid(), { circle_id: F.circle, kind: 'log', text: 'off shift', at: new Date().toISOString() })]);
  const dow = new Date(Date.now() + 5.5 * 3600e3).getUTCDay(), hr = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  check('caregiver off shift cannot write', dow === 1 && hr >= 0 && hr <= 4 ? true : r.j.skipped === 1, `skipped=${r.j.skipped}`);
  r = await up(night.token, [put('event', uid(), { circle_id: F.circle, kind: 'sos_open', text: 'x', at: new Date().toISOString() })]);
  r = await up(F.owner.token, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'x', at: new Date().toISOString(), ram_visible: 1 })]);
  // pairing
  r = await call(`/api/circles/${F.circle}/ram-pairing`, { token: outsider.token, body: {} });
  check('stranger cannot make a pairing code (403, not 500)', r.status === 403, `status ${r.status}`);
  r = await call(`/api/circles/${F.circle}/ram-pairing`, { body: {} });
  check('pairing code needs sign-in', r.status === 401);
  r = await call(`/api/circles/${F.circle}/ram-pairing`, { token: F.owner.token, body: {} });
  check('owner makes a 6-digit pairing code', r.status === 200 && /^\d{6}$/.test(r.j.code), JSON.stringify(r.j));
  const code = r.j.code;
  r = await call('/api/auth/pair', { body: { code: '  ' + code + ' ', deviceLabel: 'Ram phone' } });
  check('pairing works (spaces trimmed)', r.status === 200 && r.j.person?.id === F.ram);
  const ramTok = r.j.session_token;
  r = await call('/api/auth/pair', { body: { code } });
  check('pairing code works only once', r.status === 400);
  r = await call('/api/auth/pair', { body: {} });
  check('pair with no code is a clean 400', r.status === 400, `status ${r.status}`);
  r = await up(ramTok, [put('event', uid(), { circle_id: F.circle, kind: 'note', text: 'ram note', at: new Date().toISOString() })]);
  check('Ram cannot write a parent-only kind of event', r.j.skipped === 1);
  r = await up(ramTok, [put('event', uid(), { circle_id: F.circle, kind: 'star', text: 'star', at: new Date().toISOString() })]);
  check('Ram can write a star', r.j.skipped === 0);
  r = await up(ramTok, [put('calm_plan', uid(), { circle_id: F.circle, steps: 'x' })]);
  check('Ram cannot edit calm plan', r.j.skipped === 1);
  r = await up(ramTok, [patch('membership', memId, { display_name: 'Hacked' })]);
  check('Ram cannot edit family members', r.j.skipped === 1);

  // ---------- help card ----------
  r = await call(`/api/circles/${F.circle}/help-link`, { token: outsider.token, body: {} });
  check('stranger cannot make help link (403, not 500)', r.status === 403, `status ${r.status}`);
  r = await call(`/api/circles/${F.circle}/help-link`, { token: F.owner.token, body: {} });
  check('owner makes help link', r.status === 200 && r.j.token?.length >= 16);
  const tok1 = r.j.token;
  await up(F.owner.token, [put('help_card', F.circle, { circle_id: F.circle, know: 'Aarav is autistic', helps: 'Speak slowly', avoid: 'Crowds', contacts: '[]' })]);
  r = await call(`/api/help/${tok1}`);
  check('public help page shows emergency card', r.status === 200 && r.j.know === 'Aarav is autistic' && r.j.name === 'Aarav', JSON.stringify(r.j));
  check('help card contacts show parents', Array.isArray(r.j.contacts) && r.j.contacts.length >= 1, JSON.stringify(r.j.contacts));
  check('help card does not leak other fields', !('about' in r.j) && !('circle_id' in r.j));
  r = await call(`/api/circles/${F.circle}/help-link`, { token: F.owner.token, body: {} });
  const tok2 = r.j.token;
  check('new link replaces old', (await call(`/api/help/${tok1}`)).status === 404 && (await call(`/api/help/${tok2}`)).status === 200);
  await call(`/api/circles/${F.circle}/help-link`, { token: F.owner.token, body: { action: 'stop' } });
  check('stopped link is dead', (await call(`/api/help/${tok2}`)).status === 404);
  check('short/garbage token is 404', (await call('/api/help/abc')).status === 404);
  let tooMany = false; for (let i = 0; i < 25; i++) if ((await call('/api/help/' + 'x'.repeat(20))).status === 429) tooMany = true;
  check('help page guessing is rate limited', tooMany);

  // ---------- media ----------
  const fd = (file, extra = {}) => { const f = new FormData(); f.append('file', new Blob([file.bytes], { type: file.type }), file.name); for (const [k, v] of Object.entries(extra)) f.append(k, v); return f; };
  const mediaPost = (token, circle, form) => fetch(`${BASE}/api/circles/${circle}/media`, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: form }).then(async (x) => ({ status: x.status, j: await x.json().catch(() => ({})) }));
  r = await mediaPost(F.owner.token, F.circle, fd({ bytes: 'abc', type: 'image/png', name: 'a.png' }, { title: 'Pic' }));
  check('owner uploads a photo', r.status === 200 && r.j.kind === 'photo', JSON.stringify(r));
  const mid = r.j.id;
  // Since 0.8.1 documents (PDF, Word, ...) are accepted; programs are refused (more in tests/api/media.js).
  r = await mediaPost(F.owner.token, F.circle, fd({ bytes: 'abc', type: 'application/pdf', name: 'a.pdf' }));
  check('a PDF is accepted as a document', r.status === 200 && r.j.kind === 'file', `status ${r.status} kind ${r.j.kind}`);
  r = await mediaPost(F.owner.token, F.circle, fd({ bytes: 'abc', type: 'application/vnd.android.package-archive', name: 'a.apk' }));
  check('a program (APK) is refused', r.status === 400, `status ${r.status}`);
  r = await mediaPost(outsider.token, F.circle, fd({ bytes: 'abc', type: 'image/png', name: 'a.png' }));
  check('stranger cannot upload media (403, not 500)', r.status === 403, `status ${r.status}`);
  r = await mediaPost(F.owner.token, F.circle, fd({ bytes: 'abc', type: 'image/png', name: 'a.png' }, { id: '../../etc/x' }));
  check('path-trick id is not used', r.status === 200 && !String(r.j.id).includes('.'));
  const dl = (token, id) => fetch(`${BASE}/api/media/${id}/file`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  let d = await dl(F.owner.token, mid);
  check('owner downloads media', d.status === 200 && (await d.text()) === 'abc');
  d = await dl(outsider.token, mid);
  check('stranger cannot download media (403, not 500)', d.status === 403, `status ${d.status}`);
  d = await dl(ramTok, mid);
  check('Ram can download media made for Ram', d.status === 200, `status ${d.status}`);
  await up(F.owner.token, [patch('media', mid, { for_ram: 0 })]);
  d = await dl(ramTok, mid);
  check('Ram cannot download media not shared with him (403)', d.status === 403, `status ${d.status}`);

  // ---------- location + safe places + desk ----------
  const placeId = uid();
  await up(F.owner.token, [put('place', placeId, { circle_id: F.circle, name: 'School', lat: 12.9716, lng: 77.5946, radius_m: 200, active: 1 })]);
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 12.9716, lng: 77.5946, accuracy: 10 }] } });
  check('location refused while location is off', r.status === 200 && r.j.ok === false, JSON.stringify(r.j));
  await up(F.owner.token, [patch('ram_profile', prof, { location_on: 1 })]);
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 12.9716, lng: 77.5946, accuracy: 10, at: new Date().toISOString() }] } });
  check('location saved when on', r.status === 200 && r.j.ok === true, JSON.stringify(r.j));
  check('last_location written with place name', sql(`select place_name from last_location where id='${F.circle}'`) === 'School');
  r = await call('/api/location', { token: F.owner.token, body: { points: [{ lat: 1, lng: 1 }] } });
  check('a parent cannot post Ram\'s location', r.j.ok === false);
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 12.9900, lng: 77.6200, accuracy: 10 }] } });
  check('leaving school via pings: alert created', r.status === 200, `status ${r.status} ${JSON.stringify(r.j)}`);
  await new Promise((x) => setTimeout(x, 1500));
  check('fence_exit event + desk alert made', sql(`select count(*) from event where circle_id='${F.circle}' and kind='fence_exit'`) === '1' && sql(`select count(*) from desk_alert where circle_id='${F.circle}' and kind='fence_exit'`) === '1',
    `events=${sql(`select count(*) from event where circle_id='${F.circle}' and kind='fence_exit'`)} desk=${sql(`select count(*) from desk_alert where circle_id='${F.circle}'`)}`);
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 12.9716, lng: 77.5946 }] } });
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 12.9900, lng: 77.6200 }] } });
  await new Promise((x) => setTimeout(x, 1000));
  check('second exit within 30 minutes is not alerted again', sql(`select count(*) from event where circle_id='${F.circle}' and kind='fence_exit'`) === '1');
  r = await call('/api/location', { token: ramTok, body: { fence: { place_id: placeId, event: 'exit' } } });
  const before = sql(`select count(*) from event where circle_id='${F.circle}' and kind='fence_exit'`);
  r = await call('/api/location', { token: ramTok, body: { fence: { place_id: placeId, event: 'exit', at: new Date().toISOString() } } });
  check('phone-side fence exit is accepted', r.status === 200, JSON.stringify(r.j));
  check('a fence exit inside the 30-minute quiet time is not alerted twice', sql(`select count(*) from event where circle_id='${F.circle}' and kind='fence_exit'`) === before);
  r = await call('/api/location', { token: ramTok, body: { points: [{ lat: 999, lng: 999 }, { lat: 'x' }] } });
  check('garbage points do not crash location endpoint', r.status === 200 || r.status === 400, `status ${r.status}`);

  // SOS alert reaches desk
  const sosId = uid();
  await up(F.owner.token, [put('event', sosId, { circle_id: F.circle, kind: 'sos_open', by_name: 'Parent', at: new Date().toISOString(), text: 'SOS' })]);
  await up(ramTok, [put('event', uid(), { circle_id: F.circle, kind: 'ram_help', at: new Date().toISOString(), text: 'help' })]);
  await new Promise((x) => setTimeout(x, 1500));
  check('SOS and "I need help" reach the desk list', sql(`select count(*) from desk_alert where circle_id='${F.circle}' and kind in ('sos_open','ram_help')`) === '2', sql(`select string_agg(kind,',') from desk_alert where circle_id='${F.circle}'`));
  await up(F.owner.token, [put('event', sosId, { circle_id: F.circle, kind: 'sos_open', by_name: 'Parent', at: new Date().toISOString(), text: 'SOS' })]);
  await new Promise((x) => setTimeout(x, 800));
  check('a re-sent SOS (same id) does not alert twice', sql(`select count(*) from desk_alert where circle_id='${F.circle}' and kind='sos_open'`) === '1');

  const desk = await signup('+919999900001');
  r = await call('/api/desk/me', { token: desk.token });
  check('desk user can open the desk', r.status === 200, `status ${r.status}`);
  r = await call('/api/desk/me', { token: F.owner.token });
  check('non-desk user refused (403)', r.status === 403);
  r = await call('/api/desk/alerts', { token: desk.token });
  const mine = Array.isArray(r.j) ? r.j.filter((a) => a.ram_name === 'Aarav') : [];
  check('desk lists the alerts with Ram name and callers', r.status === 200 && mine.length >= 3 && mine[0].call?.length >= 1, `status ${r.status} n=${mine.length}`);
  const al = mine.find((a) => a.kind === 'fence_exit');
  check('desk alert has last-seen position', !!al?.last, JSON.stringify(al?.last));
  r = await call(`/api/desk/alerts/${al.id}/seen`, { token: desk.token, body: { note: 'calling' } });
  r = await call('/api/desk/alerts', { token: desk.token });
  check('"I\'m on it" marks seen', r.j.find((a) => a.id === al.id)?.status === 'seen');
  r = await call(`/api/desk/alerts/${al.id}/close`, { token: desk.token, body: { note: 'all ok' } });
  r = await call('/api/desk/alerts', { token: desk.token });
  check('close keeps note', r.j.find((a) => a.id === al.id)?.status === 'closed' && r.j.find((a) => a.id === al.id)?.note === 'all ok');

  // device report
  r = await call('/api/devices/report', { token: F.owner.token, body: { id: 'dev-' + RUN, platform: 'android', model: 'X', ramGb: 4 } });
  check('device report accepted', r.status === 200);
  r = await call('/api/devices/report', { token: F.owner.token, body: { id: 'dev-' + RUN, platform: 'android', ram_gb: 4, ai_runs: 3 } });
  check('device report accepts snake_case too', r.status === 200);
  if (process.env.PAIR_THROTTLE) { // blocks this address for 15 minutes, so only on request
    let st = 0; for (let i = 0; i < 12; i++) st = (await call('/api/auth/pair', { body: { code: String(100000 + i) } })).status;
    check('guessing pairing codes is rate limited (429)', st === 429, `last status ${st}`);
  }
  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
