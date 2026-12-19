// Version 0.8.1 server test: documents in Ram's space, and what may never be stored.
// Documents (PDF, Word, Excel, text, ...) are accepted and stay with the family unless shown to Ram;
// programs, scripts and web pages are refused; a downloaded document can never run in a browser.
// Run:  BASE=http://localhost node tests/api/media.js    (server with DEMO_CODES=true; needs `docker exec <pg> psql`)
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
async function signup() {
  const phone = `+9196${RUN}${String(++seq).padStart(2, '0')}`;
  const s = await call('/api/auth/start', { body: { kind: 'mobile', value: phone } });
  const v = await call('/api/auth/verify', { body: { kind: 'mobile', value: phone, code: s.j.demo_code } });
  return v.j.session_token;
}
const fd = (file, fields = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append('file', new Blob([file.bytes], { type: file.type }), file.name);
  return f;
};
const post = (token, circle, form) => fetch(`${BASE}/api/circles/${circle}/media`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
  .then(async (x) => ({ status: x.status, j: await x.json().catch(() => ({})) }));
const dl = (token, id) => fetch(`${BASE}/api/media/${id}/file`, { headers: { authorization: `Bearer ${token}` } });

(async () => {
  // A family with Ram's phone paired.
  const owner = await signup(); const circle = uid();
  await up(owner, [put('circle', circle, { name: 'M' }), put('membership', uid(), { circle_id: circle, role: 'owner', display_name: 'P' })]);
  await up(owner, [put('ram_profile', uid(), { circle_id: circle, name: 'Aarav' })]);
  const code = (await call(`/api/circles/${circle}/ram-pairing`, { token: owner, body: {} })).j.code;
  const ram = (await call('/api/auth/pair', { body: { code, deviceLabel: 'Ram phone' } })).j.session_token;
  check('Ram\'s phone pairs for this test', !!ram);
  const stranger = await signup();

  // ---- documents are accepted ----
  const docs = [
    { name: 'School report.pdf', type: 'application/pdf' },
    { name: 'Therapy plan.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    { name: 'Meds.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    { name: 'Notes.txt', type: 'text/plain' },
    { name: 'Contacts.csv', type: 'text/csv' },
  ];
  const ids = {};
  for (const d of docs) {
    const r = await post(owner, circle, fd({ bytes: `doc ${d.name}`, ...d }, { id: uid(), title: d.name, for_ram: '0' }));
    ids[d.name] = r.j.id;
    check(`a ${d.name.split('.').pop().toUpperCase()} document is accepted as a document`, r.status === 200 && r.j.kind === 'file', `status ${r.status} kind ${r.j.kind}`);
  }
  const pdf = ids['School report.pdf'];
  check('a document keeps its file name with the ending (School report.pdf)', sql(`select title from media where id='${pdf}'`) === 'School report.pdf');
  check('a document added as family-only is saved that way', sql(`select for_ram from media where id='${pdf}'`) === '0');

  // ---- programs, scripts and web pages are refused ----
  const bad = [
    { name: 'game.apk', type: 'application/vnd.android.package-archive' },
    { name: 'setup.exe', type: 'application/x-msdownload' },
    { name: 'tool.exe', type: 'application/octet-stream' }, // disguised: the ending gives it away
    { name: 'run.sh', type: 'application/x-sh' },
    { name: 'page.html', type: 'text/html' },
    { name: 'page.txt', type: 'text/html' }, // disguised: the type gives it away
    { name: 'code.js', type: 'text/javascript' },
    { name: 'pic.svg', type: 'image/svg+xml' },
  ];
  const before = sql(`select count(*) from media where circle_id='${circle}'`);
  for (const b of bad) {
    const r = await post(owner, circle, fd({ bytes: 'x', ...b }));
    check(`${b.name} (${b.type}) is refused`, r.status === 400, `status ${r.status}`);
  }
  check('nothing refused was stored', sql(`select count(*) from media where circle_id='${circle}'`) === before);

  // ---- who may download a family-only document ----
  let d = await dl(owner, pdf);
  check('the family can download the document', d.status === 200 && (await d.text()) === 'doc School report.pdf', `status ${d.status}`);
  check('it comes as a download with its name', /attachment/i.test(d.headers.get('content-disposition') || '') && /School report\.pdf/.test(d.headers.get('content-disposition') || ''), d.headers.get('content-disposition'));
  check('the browser is told not to guess the type (nosniff)', d.headers.get('x-content-type-options') === 'nosniff');
  d = await dl(ram, pdf);
  check('Ram\'s phone cannot download a family-only document (403)', d.status === 403, `status ${d.status}`);
  d = await dl(stranger, pdf);
  check('a stranger cannot download it (403)', d.status === 403, `status ${d.status}`);

  // "Show to Ram" then "Hide from Ram"
  await up(owner, [patch('media', pdf, { for_ram: 1 })]);
  d = await dl(ram, pdf);
  check('after "Show to Ram", his phone can download it', d.status === 200, `status ${d.status}`);
  await up(owner, [patch('media', pdf, { for_ram: 0 })]);
  d = await dl(ram, pdf);
  check('after "Hide from Ram", his phone cannot', d.status === 403, `status ${d.status}`);

  // Ram cannot add or change things
  const r = await post(ram, circle, fd({ bytes: 'x', name: 'a.pdf', type: 'application/pdf' }));
  check('Ram\'s phone cannot add documents (403)', r.status === 403, `status ${r.status}`);

  // Photos still default to Ram's phone (unchanged behaviour)
  const ph = await post(owner, circle, fd({ bytes: 'png', name: 'a.png', type: 'image/png' }, { id: uid() }));
  check('a photo is still a photo and shown to Ram by default', ph.j.kind === 'photo' && sql(`select for_ram from media where id='${ph.j.id}'`) === '1');

  // Removed documents are gone for everyone
  await up(owner, [patch('media', ids['Notes.txt'], { removed: 1 })]);
  d = await dl(owner, ids['Notes.txt']);
  check('a removed document cannot be downloaded (404)', d.status === 404, `status ${d.status}`);

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
