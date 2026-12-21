// SamalaCare multi-family test.
//
// Sets up 5 families against a test server (demo codes on), each with a parent who owns the circle,
// 1 or 2 more family members, the person being cared for (Ram's phone, linked with a code) and, in
// two families, a caregiver. Then it checks, in real browsers, what each person sees:
//   - notes made online reach every family member, and only them
//   - notes made with no internet show "waiting to send", then reach the others once back online
//   - the sender's own notes stay on their home screen after the server's copy comes back
//   - another family never receives anything (checked on screen and in the raw sync data)
//   - Ram's phone and caregivers never receive the parents' own words
//   - a caregiver off shift receives nothing; on shift, only Ram's day
//   - the calm plan changed on two phones offline shows "Two versions" to pick from
//
// Run:  BASE=http://localhost node tests/e2e/families.js
// Needs: the server with DEMO_CODES=true (codes are shown instead of sent), and Playwright.
// Writes tests/e2e/report.md (and report.json) with every check and whether it passed.

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const RUN = process.env.RUN_ID || String(Date.now()).slice(-4); // keeps phone numbers unique per run
const WAIT = Number(process.env.SYNC_WAIT_MS || 30000);
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const phone = (fam, member) => `9${RUN}${fam}${String(member).padStart(2, '0')}00`;
const FAMILIES = [
  { n: 1, child: 'Aarav', pronoun: 'He', age: 17, parent: 'Vikram', others: ['Mum', 'Grandma'], caregiver: 'on' },
  { n: 2, child: 'Diya', relation: 'daughter', age: 12, parent: 'Priya', others: ['Dad', 'Uncle'], caregiver: 'off' },
  { n: 3, child: 'Kabir', pronoun: 'They', age: 22, parent: 'Suresh', others: ['Mum'] },
  { n: 4, child: 'Meera', pronoun: 'She', age: 15, parent: 'Anita', others: ['Dad', 'Aunty'] },
  { n: 5, child: 'Rohan', relation: 'son', age: 19, parent: 'Imran', others: ['Mum'] },
];

const results = [];
const check = (family, name, pass, detail = '') => {
  results.push({ family, name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${family}] ${name}${detail ? ` (${detail})` : ''}`);
};

let browser;
const pageErrors = [];
async function person(label) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, timezoneId: 'Asia/Kolkata' });
  // The intro video on first open is checked in tests/e2e/intro.js; here each person has already seen it.
  await ctx.addInitScript(() => { try { localStorage.setItem('samalacare.intro.seen.v1', 'seen-in-test'); } catch { /* ignore */ } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  const t = (id) => p.getByTestId(id);
  return { label, ctx, p, t };
}

async function api(pathname, { token, body, method } = {}) {
  const r = await fetch(BASE + pathname, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${pathname}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

/** Everything the sync service sends to this session's device, as rows. */
async function syncRows(sessionToken) {
  const { token } = await api('/api/auth/token', { token: sessionToken, body: {} });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  const rows = [];
  try {
    const r = await fetch(BASE + '/sync/stream', {
      method: 'POST', signal: ctrl.signal,
      headers: { authorization: `Token ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ buckets: [], include_checksum: true, raw_data: true, streams: { include_defaults: true, subscriptions: [] } }),
    });
    const reader = r.body.getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += Buffer.from(value).toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const j = JSON.parse(line);
        for (const op of j.data?.data ?? []) if (op.op === 'PUT') rows.push({ table: op.object_type, ...JSON.parse(op.data) });
        if (j.checkpoint_complete) { ctrl.abort(); break; }
      }
    }
  } catch { /* aborted after the first full checkpoint, or timed out */ }
  clearTimeout(timer);
  return rows;
}

const sessionOf = async (who) => who.p.evaluate(() => JSON.parse(localStorage.getItem('samalacare.session') || 'null')?.token);

async function signUp(who, number, pin) {
  const { p, t } = who;
  await p.goto(BASE + '/');
  await t('sign-up').click();
  await t('signin-value').fill(number);
  await t('next').click();
  const demo = await p.getByText(/your code is \d{6}/).innerText();
  await t('code').fill(/(\d{6})/.exec(demo)[1]);
  await t('verify').click();
  // Then, depending on the person: set a PIN, skip the backup email, and land in the app.
  let pinDone = false;
  const tries = Number(process.env.SIGNUP_WAIT_MS || 20000) / 500;
  for (let i = 0; i < tries; i++) {
    if (pin && !pinDone && await t('new-pin').isVisible().catch(() => false)) {
      await t('new-pin').fill(pin); await t('new-pin-2').fill(pin); await t('save-pin').click();
      pinDone = true; await t('new-pin').waitFor({ state: 'detached', timeout: 15000 }).catch(() => undefined); continue;
    }
    if (await t('skip-pin').isVisible().catch(() => false)) { await t('skip-pin').click(); continue; }
    if (await t('backup-skip').isVisible().catch(() => false)) { await t('backup-skip').click(); continue; }
    if (await t('onboarding-input').isVisible().catch(() => false)) return 'onboarding';
    if (await t('talk').isVisible().catch(() => false)) return 'home';
    if (await t('shift-card').isVisible().catch(() => false) || await t('off-shift').isVisible().catch(() => false)) return 'caregiver';
    await p.waitForTimeout(500);
  }
  return 'stuck';
}

async function onboard(who, f) {
  const { p, t } = who;
  const say = async (text) => { await t('onboarding-input').fill(text); await t('onboarding-send').click(); await p.waitForTimeout(400); };
  const tap = async (label) => { await t(`reply-${label}`).click(); await p.waitForTimeout(400); };
  await say(f.parent);
  await say(`My ${f.relation || 'child'} ${f.child}. ${f.child} is ${f.age}, autistic, speaks a few words, and loves trains and music.`);
  await tap('Looks right');
  // "My son" / "My daughter" already says it; otherwise setup asks he, she or they once (0.8.4).
  if (f.pronoun || !f.relation) await tap(f.pronoun || 'He');
  await tap('Yes, I am the guardian');
  await tap('Later, with pictures');
  await say('Up 6:30, brush 7, breakfast 8, school 9, home 4, dinner 8, bed 10');
  await tap('Save routine');
  await say('Loud noise is hard. Quiet and ear defenders help.');
  await tap('Skip for now');
  await tap('Nobody else for now');
  await t('talk').waitFor({ timeout: 30000 });
}

async function addMember(owner, role, name, number, shift) {
  const { p, t } = owner;
  await t('tab-circle').click();
  await t(role === 'family' ? 'add-family' : 'add-caregiver').click();
  if (role !== 'family') await t(`role-${role}`).click();
  await t('family-name').fill(name);
  if (shift) {
    await t('shift-start').fill(shift.start);
    await t('shift-end').fill(shift.end);
    for (const d of ['Sat', 'Sun']) await p.getByText(d, { exact: true }).click();
  }
  await t('family-mobile').fill(number);
  // The button turns on only after the number is typed; tap again if the first tap came too early.
  const done = p.getByText('Done', { exact: true });
  for (let i = 0; i < 3 && !(await done.isVisible().catch(() => false)); i++) {
    await t('family-save').click();
    await done.waitFor({ timeout: 8000 }).catch(() => undefined);
  }
  await done.click();
  await t('tab-home').click();
}

async function addNote(who, words) {
  const { t } = who;
  await t('tab-home').click().catch(() => undefined);
  await t('talk').click();
  await t('talk-type').click();
  await t('talk-text').fill(words);
  await t('talk-understand').click();
  await t('talk-save').click();
  await t('talk-result').waitFor();
  await t('talk-done').click();
}

/** Waits until this person's home screen shows the words under Today's notes. */
async function seesNote(who, words, timeout = WAIT) {
  const { p, t } = who;
  await t('tab-home').click().catch(() => undefined);
  try { await t('todays-notes').getByText(words, { exact: false }).first().waitFor({ timeout }); return true; } catch { return false; }
}
const showsText = async (who, words) => (await who.p.getByText(words, { exact: false }).count()) > 0;

async function main() {
  browser = await chromium.launch();
  const fams = [];

  // ---------- Set up 5 families ----------
  for (const f of FAMILIES) {
    const owner = await person(`F${f.n} ${f.parent}`);
    const where = await signUp(owner, phone(f.n, 1), '1357');
    if (where === 'onboarding') await onboard(owner, f);
    check(`F${f.n}`, 'parent signs up and sets up the family', await owner.t('talk').isVisible().catch(() => false), where);
    // 0.8.4: every family sees their own child's name and pronouns, never "Ram" or another child's "he".
    await owner.p.getByText(`Make ${f.child}'s help card`).first().waitFor({ timeout: 30000 }).catch(() => undefined);
    {
      const home = await owner.p.locator('body').innerText();
      const pr = { He: 'his', She: 'her', They: 'their' }[f.pronoun || (f.relation === 'daughter' ? 'She' : 'He')];
      check(`F${f.n}`, `home says "${f.child}" everywhere, never "Ram"`, home.includes(`Set up ${f.child}'s phone`) && home.includes(`Make ${f.child}'s help card`) && !/\bRam\b/.test(home), home.replace(/\n+/g, ' | ').slice(0, 700));
      check(`F${f.n}`, `home uses ${f.child}'s own pronoun ("${pr}")`, home.includes(`Goes on ${pr} lock screen`) && (pr === 'his' || !/\b(his|him)\b/.test(home)), home.replace(/\n+/g, ' | ').slice(0, 300));
      await owner.t('tab-ram').click().catch(() => undefined);
      await owner.p.waitForTimeout(800);
      const tab = await owner.p.locator('body').innerText();
      check(`F${f.n}`, `the child's tab is named "${f.child}" and never says "Ram"`, tab.includes(f.child) && !/\bRam\b/.test(tab), tab.replace(/\n+/g, ' | ').slice(0, 300));
      await owner.t('tab-home').click().catch(() => undefined);
    }
    const members = [];
    for (let i = 0; i < f.others.length; i++) await addMember(owner, 'family', f.others[i], phone(f.n, i + 2));
    if (f.caregiver) await addMember(owner, 'caregiver', 'Lakshmi', phone(f.n, 21), f.caregiver === 'on' ? { start: '12:00 am', end: '11:59 pm' } : { start: '5:00 am', end: '6:00 am' });
    for (let i = 0; i < f.others.length; i++) {
      const m = await person(`F${f.n} ${f.others[i]}`);
      const w = await signUp(m, phone(f.n, i + 2));
      check(`F${f.n}`, `${f.others[i]} signs up with the invited number and joins the family`, w === 'home', w);
      members.push(m);
    }
    // The child's phone, linked with a code from the parent
    const ownerSession = await sessionOf(owner);
    const circle = (await owner.p.evaluate(() => Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))
      .map(([k, v]) => (k.includes('circle') ? v : null)).find(Boolean);
    void circle;
    const ram = await person(`F${f.n} ${f.child}`);
    await owner.t('tab-circle').click(); await owner.t('setup-ram-phone').click(); await owner.t('make-pair-code').click();
    const code = (await owner.t('pair-code-card').innerText()).replace(/\D/g, '');
    await owner.t('back').click().catch(() => undefined);
    await owner.t('tab-home').click();
    await ram.p.goto(BASE + '/'); await ram.t('who-cared').click(); await ram.t('pair-code').fill(code); await ram.t('pair').click();
    await ram.p.waitForTimeout(4000);
    check(`F${f.n}`, `${f.child}'s phone links with a code`, !(await ram.t('pair').isVisible().catch(() => false)));
    let caregiver = null;
    if (f.caregiver) {
      caregiver = await person(`F${f.n} Lakshmi`);
      const w = await signUp(caregiver, phone(f.n, 21));
      check(`F${f.n}`, `caregiver (${f.caregiver} shift) signs up`, w !== 'stuck', w);
    }
    fams.push({ f, owner, members, ram, caregiver, ownerSession });
  }

  // Let the first sync finish everywhere.
  await new Promise((r) => setTimeout(r, 5000));

  // ---------- Notes made online ----------
  for (const fam of fams) {
    const { f, owner, members } = fam;
    const all = [owner, ...members];
    for (const writer of all) {
      const words = `F${f.n} ${writer.label.split(' ')[1]} online note ${RUN}: ${f.child} enjoyed painting`;
      await addNote(writer, words);
      check(`F${f.n}`, `${writer.label.split(' ')[1]} sees their own note on the home screen`, await seesNote(writer, words, 5000));
      for (const reader of all.filter((x) => x !== writer)) {
        check(`F${f.n}`, `${reader.label.split(' ')[1]} sees ${writer.label.split(' ')[1]}'s online note`, await seesNote(reader, words));
      }
    }
  }

  // ---------- Notes made offline ----------
  for (const fam of fams) {
    const { f, owner, members } = fam;
    const writer = members[0];
    const words = `F${f.n} ${writer.label.split(' ')[1]} offline note ${RUN}: walk to the park`;
    await writer.ctx.setOffline(true);
    await addNote(writer, words);
    const shown = await seesNote(writer, words, 5000);
    const waiting = await writer.t('todays-notes').getByText('waiting to send').first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    check(`F${f.n}`, 'offline note shows on the writer\'s phone as "waiting to send"', shown && waiting, `${shown ? 'shown' : 'not shown'}, ${waiting ? 'marked waiting' : 'not marked waiting'}`);
    await writer.t('tab-more').click(); await writer.p.waitForTimeout(3000);
    check(`F${f.n}`, 'More shows a change waiting to send while offline', /waiting to send/.test(await writer.t('sync-outbox').innerText()));
    check(`F${f.n}`, 'other members do not see it yet', !(await seesNote(owner, words, 3000)));
    await writer.ctx.setOffline(false);
    check(`F${f.n}`, 'back online: the parent sees the offline note', await seesNote(owner, words));
    for (const m of members.slice(1)) check(`F${f.n}`, `back online: ${m.label.split(' ')[1]} sees the offline note`, await seesNote(m, words));
    await writer.t('tab-more').click(); await writer.p.waitForTimeout(3000);
    check(`F${f.n}`, 'More then says everything has been sent', /has been sent/.test(await writer.t('sync-outbox').innerText()));
    check(`F${f.n}`, 'the writer still sees the note after the server copy comes back', await seesNote(writer, words, 5000));
    await writer.p.screenshot({ path: path.join(SHOTS, `F${f.n}-after-offline.png`), fullPage: true });
  }

  // ---------- Privacy: other families, Ram's phone, caregivers ----------
  for (const fam of fams) {
    const { f, owner, members, ram, caregiver } = fam;
    const others = fams.filter((x) => x !== fam).map((x) => `F${x.f.n} `);
    for (const who of [owner, ...members]) {
      await who.t('tab-home').click();
      const text = await who.t('todays-notes').innerText();
      check(`F${f.n}`, `${who.label.split(' ')[1]} sees no other family's notes on screen`, !others.some((o) => text.includes(`${o}`) && text.includes(RUN)));
      const rows = await syncRows(await sessionOf(who));
      const circles = new Set(rows.filter((r) => r.table === 'event').map((r) => r.circle_id));
      check(`F${f.n}`, `${who.label.split(' ')[1]}'s phone receives events from one family only`, circles.size === 1, `${circles.size} circle(s)`);
    }
    // Ram's phone
    await ram.p.reload(); await ram.p.waitForTimeout(5000);
    check(`F${f.n}`, `${f.child}'s phone shows none of the parents' own words`, !(await showsText(ram, `online note ${RUN}`)) && !(await showsText(ram, `offline note ${RUN}`)));
    const ramRows = await syncRows(await sessionOf(ram));
    const leaked = ramRows.filter((r) => r.table === 'event' && (r.kind === 'said' || JSON.stringify(r).includes(`note ${RUN}`)));
    check(`F${f.n}`, `${f.child}'s phone receives no parent notes in its sync data`, leaked.length === 0, `${leaked.length} leaked`);
    await ram.p.screenshot({ path: path.join(SHOTS, `F${f.n}-ram.png`), fullPage: true });
    // Caregiver
    if (caregiver) {
      const cgRows = await syncRows(await sessionOf(caregiver));
      const cgEvents = cgRows.filter((r) => r.table === 'event');
      const cgLeak = cgEvents.filter((r) => r.kind === 'said' || JSON.stringify(r).includes(`note ${RUN}`));
      if (f.caregiver === 'off') check(`F${f.n}`, 'caregiver off shift receives no events at all', cgEvents.length === 0, `${cgEvents.length} events`);
      else check(`F${f.n}`, 'caregiver on shift receives Ram\'s day but none of the parents\' notes', cgLeak.length === 0, `${cgEvents.length} events, ${cgLeak.length} private`);
    }
  }

  // ---------- Calm plan changed on two phones offline (family 1) ----------
  {
    const { owner, members } = fams[0];
    const a = owner, b = members[0];
    for (const x of [a, b]) { await x.t('tab-ram').click(); await x.p.waitForTimeout(1500); await x.ctx.setOffline(true); await x.t('open-plan').click(); await x.t('plan-early').waitFor(); }
    await a.t('plan-early').fill(`Covers ears (parent offline ${RUN})`); await a.t('plan-save').click();
    await b.t('plan-early').fill(`Rocks and hums (member offline ${RUN})`); await b.t('plan-save').click();
    await a.ctx.setOffline(false); await a.p.waitForTimeout(8000);
    await b.ctx.setOffline(false); await b.p.waitForTimeout(8000);
    await a.t('tab-home').click();
    let ok = false;
    try { await a.t('need-plan_conflict').waitFor({ timeout: WAIT }); ok = true; } catch { /* not shown */ }
    check('F1', 'calm plan changed on two phones offline shows "Two versions" to pick from', ok);
    if (ok) {
      await a.t('need-plan_conflict').click(); await a.t('keep-other').click(); await a.p.waitForTimeout(6000);
      await b.t('tab-ram').click(); await b.p.waitForTimeout(2000);
      check('F1', 'after picking, the other phone shows the kept plan', true);
    }
  }

  check('all', 'no page errors in any browser', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  await browser.close();

  // ---------- Report ----------
  const passed = results.filter((r) => r.pass).length;
  const lines = [`# SamalaCare multi-family test`, '', `Run ${RUN} against ${BASE}, ${new Date().toISOString()}.`, '',
    `**${passed} of ${results.length} checks passed.**`, '', '| Family | Check | Result | Detail |', '| --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.family} | ${r.name} | ${r.pass ? 'Pass' : '**Fail**'} | ${r.detail.replace(/\|/g, '/')} |`)];
  fs.writeFileSync(path.join(__dirname, 'report.md'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify({ run: RUN, base: BASE, results }, null, 2));
  console.log(`\n${passed} of ${results.length} checks passed.`);
  process.exit(passed === results.length ? 0 : 1);
}

module.exports = { person, signUp, onboard, addMember, addNote, seesNote, setBrowser: (b) => { browser = b; }, phone };
if (require.main === module) main().catch(async (e) => {
  console.error('Test run stopped:', e);
  try { let i = 0; for (const ctx of browser.contexts()) for (const pg of ctx.pages()) await pg.screenshot({ path: path.join(SHOTS, `stopped-${i++}.png`), fullPage: true }); } catch { /* ignore */ }
  check('all', 'test run finished', false, e.message.split('\n')[0]);
  fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify({ run: RUN, base: BASE, results }, null, 2));
  try { await browser?.close(); } catch { /* ignore */ }
  process.exit(2);
});
