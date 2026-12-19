// Version 0.8.2 browser test: what Talk heard is carried forward correctly into the timeline.
// Raj's own sentence (night wake-ups, "a.m."/"p.m.", "8830" for 8:30) is typed exactly as the phone's
// speech service wrote it, then checked on "What I heard", in the server's database and on Home.
// Run:  BASE=http://localhost node tests/e2e/v82.js   (server with DEMO_CODES=true; needs `docker exec <pg> psql`)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fam = require('./families.js');
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const PG = process.env.PG_CONTAINER || 'pg';
const RUN = String(Date.now()).slice(-6);
let n = 0, failed = 0; const errors = [];
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const sql = (q) => execSync(`docker exec ${PG} psql -U samalacare -d samalacare -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const RAJ = "today I think Ram woke up at multiple times at around 11 p.m. in the night and that early morning at 2:00 a.m. and then again he slept till about 8830 so that's his morning schedule for the day";

(async () => {
  const browser = await chromium.launch();
  fam.setBrowser(browser);
  const o = await fam.person('owner');
  o.p.setDefaultTimeout(20000);
  o.p.on('pageerror', (e) => errors.push(e.message));
  const where = await fam.signUp(o, `96${RUN}`.slice(0, 10).padEnd(10, '4'));
  if (where === 'onboarding') await fam.onboard(o, { child: 'Kabir', age: 19, parent: 'Raj' });
  await o.p.waitForTimeout(2500);
  const circle = sql("select c.id from circle c join ram_profile r on r.circle_id=c.id where r.name='Kabir' order by c.created_at desc limit 1");
  const body = async () => (await o.p.locator('body').innerText()).replace(/\s+/g, ' ');
  // The note is about this morning, so check it in the afternoon whatever the clock says now.
  const afternoon = new Date(); afternoon.setHours(14, 0, 0, 0);
  await o.p.clock.setFixedTime(afternoon);

  // ---- Raj's night, as the speech service wrote it ----
  await o.t('tab-home').click().catch(() => undefined);
  await o.t('talk').click();
  await o.t('talk-type').click();
  await o.t('talk-text').fill(RAJ);
  await o.t('talk-understand').click();
  await o.t('heard-0').waitFor();
  const heard = [];
  for (let i = 0; await o.t(`heard-${i}`).isVisible().catch(() => false); i++) heard.push((await o.t(`heard-${i}`).innerText()).replace(/\s+/g, ' '));
  check('three things were heard: two night wake-ups and the morning wake-up', heard.length === 3, heard.join(' | '));
  check('11 PM and 2 AM are both kept as "Woke up in the night"', /Woke up in the night 11:00 PM/.test(heard[0] ?? '') && /Woke up in the night 2:00 AM/.test(heard[1] ?? ''), heard.join(' | '));
  check('"slept till about 8830" is the 8:30 AM wake-up, with its star', /Wake up 8:30 AM · routine/.test(heard[2] ?? ''), heard[2]);
  check('no fragments ("o\'clock", "schedule", "a", "Bed")', !heard.some((h) => /schedule|o'clock|^\S+ [ap] |^\S+ Bed /i.test(h)), heard.join(' | '));
  await o.t('talk-save').click();
  await o.t('talk-result').waitFor();
  await sleep(5000);
  const rows = sql(`select kind || '|' || coalesce(text,'') from event where circle_id='${circle}' and kind in ('log','routine_done','star','said') order by at`).split('\n');
  check('all three are saved (the second and third wake-up are not dropped)',
    rows.filter((r) => r === 'log|Woke up in the night').length === 2 && rows.includes('routine_done|Wake up') && rows.includes('star|Wake up'), rows.join(' ; '));
  check('the words are kept once, exactly as said', rows.filter((r) => r.startsWith('said|')).length === 1 && rows.some((r) => r === `said|${RAJ}`));
  const gap = Number(sql(`select extract(epoch from (max(at::timestamptz) - min(at::timestamptz)))/3600 from event where circle_id='${circle}' and kind in ('log','routine_done')`));
  check('11 PM is last night: 9.5 hours before the 8:30 wake-up', Math.abs(gap - 9.5) < 0.05, String(gap));
  await o.t('talk-done').click();
  await sleep(1500);
  check('Home shows the night wake-ups with the words they came from', /Woke up in the night/.test(await body()));

  // ---- "p.m." is not a full stop ----
  await o.t('talk').click();
  await o.t('talk-type').click();
  await o.t('talk-text').fill('Ram took his medicine at 1 p.m. and he had lunch at 1:30 p.m.');
  await o.t('talk-understand').click();
  await o.t('heard-0').waitFor();
  const pm = [(await o.t('heard-0').innerText()).replace(/\s+/g, ' '), (await o.t('heard-1').innerText().catch(() => '')).replace(/\s+/g, ' ')];
  check('"1 p.m." is 1:00 PM and the words are not cut at "p."', /Took his medicine 1:00 PM/.test(pm[0]), pm.join(' | '));
  check('the next part after "p.m." is its own entry', /lunch 1:30 PM/i.test(pm[1]), pm.join(' | '));

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
