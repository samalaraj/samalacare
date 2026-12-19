// Version 0.8.3 browser test: Ram's phone and permissions.
//  - "What are you doing?" has a Mic: Ram says something, sees what was heard, sends it to his family.
//  - Eating asks Breakfast, Lunch, Snack time or Dinner; Playing asks Pictures, Laptop or Puzzle.
//  - "This phone's permissions" page for parents (More) and Ram's phone.
//  - Location on demand: "Find Ram's phone now" asks his phone once and it answers; no trail.
// Run:  BASE=http://localhost node tests/e2e/v83.js   (server with DEMO_CODES=true; needs `docker exec <pg> psql`)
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
const until = async (f, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(500); } return false; };

(async () => {
  const browser = await chromium.launch();
  fam.setBrowser(browser);
  const o = await fam.person('parent');
  o.p.setDefaultTimeout(20000);
  o.p.on('pageerror', (e) => errors.push(`parent: ${e.message}`));
  const where = await fam.signUp(o, `95${RUN}`.slice(0, 10).padEnd(10, '5'));
  if (where === 'onboarding') await fam.onboard(o, { child: 'Kabir', age: 16, parent: 'Meena' });
  await o.p.waitForTimeout(2000);
  const circle = sql("select c.id from circle c join ram_profile r on r.circle_id=c.id where r.name='Kabir' order by c.created_at desc limit 1");
  const vis = (w, id) => w.t(id).first().isVisible().catch(() => false);

  // ---- permissions page for a parent ----
  await o.t('tab-more').click();
  await o.t('open-permissions').scrollIntoViewIfNeeded().catch(() => undefined);
  check('More has "This phone\'s permissions"', await vis(o, 'open-permissions'));
  await o.t('open-permissions').click();
  await o.t('perm-microphone').waitFor({ timeout: 10000 }).catch(() => undefined);
  const states = {};
  for (const k of ['notifications', 'microphone', 'camera', 'location']) states[k] = await o.t(`perm-${k}-state`).innerText().catch(() => '');
  check('the page lists notifications, microphone, camera and location, each with its state',
    Object.values(states).every((s) => /Allowed|Not asked yet|Turned off|Not known/.test(s)), JSON.stringify(states));
  await o.t('perm-back').click();
  check('Back returns to More', await o.t('perm-back').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false) && await vis(o, 'app-version'));

  // ---- Ram's phone, with location allowed in the browser and a pretend microphone ----
  await o.t('tab-circle').click(); await o.t('setup-ram-phone').click(); await o.t('make-pair-code').click();
  const code = (await o.t('pair-code-card').innerText()).replace(/\D/g, '');
  await o.t('back').click().catch(() => undefined);
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, timezoneId: 'Asia/Kolkata', permissions: ['geolocation'], geolocation: { latitude: 12.9352, longitude: 77.6245, accuracy: 15 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('samalacare.intro.seen.v1', 'seen-in-test'); } catch { /* ignore */ }
    // The browser's speech service, played by the test: it "hears" one sentence.
    class FakeRecognition {
      start() { setTimeout(() => this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'I want some juice' }], { isFinal: true })] }), 300); }
      stop() { setTimeout(() => this.onend && this.onend(), 50); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeRecognition; window.webkitSpeechRecognition = FakeRecognition;
  });
  const rp = await ctx.newPage(); rp.setDefaultTimeout(20000);
  rp.on('pageerror', (e) => errors.push(`ram: ${e.message}`));
  const ram = { p: rp, t: (id) => rp.getByTestId(id) };
  await rp.goto(BASE + '/'); await ram.t('who-cared').click(); await ram.t('pair-code').fill(code); await ram.t('pair').click();
  await ram.t('ram-now').waitFor({ timeout: 60000 });

  // Eating asks which meal.
  await ram.t('ram-doing').click();
  check('"What are you doing?" has a Mic button', await vis(ram, 'ram-mic'));
  await ram.t('doing-Eating').click();
  const meals = ['Breakfast', 'Lunch', 'Snack time', 'Dinner'];
  const mealsOk = (await Promise.all(meals.map((m) => vis(ram, `doing-more-${m}`)))).every(Boolean);
  check('Eating asks Breakfast, Lunch, Snack time or Dinner', mealsOk && /What are you eating/.test(await rp.locator('body').innerText()));
  check('the meal question also has the Mic', await vis(ram, 'ram-mic'));
  await ram.t('doing-more-Lunch').click();
  await ram.t('ram-now').waitFor({ timeout: 10000 }).catch(() => undefined);
  check('choosing Lunch goes back to his home screen', await vis(ram, 'ram-now'));
  check('his family gets "Eating: Lunch"', await until(() => sql(`select count(*) from event where circle_id='${circle}' and kind='ram_doing' and text='Eating: Lunch'`) === '1'));

  // Playing asks what.
  await ram.t('ram-doing').click(); await ram.t('doing-Playing').click();
  const games = ['Pictures', 'Laptop', 'Puzzle'];
  check('Playing asks Pictures, Laptop or Puzzle', (await Promise.all(games.map((g) => vis(ram, `doing-more-${g}`)))).every(Boolean));
  await ram.t('doing-more-back').click();
  check('Back from the question shows "What are you doing?" again', await vis(ram, 'doing-Eating'));
  await ram.t('doing-Playing').click(); await ram.t('doing-more-Puzzle').click();
  check('his family gets "Playing: Puzzle"', await until(() => sql(`select count(*) from event where circle_id='${circle}' and kind='ram_doing' and text='Playing: Puzzle'`) === '1'));
  // Something with no question goes straight through, as before.
  await ram.t('ram-doing').click(); await ram.t('doing-Toilet').click();
  check('Toilet (no question) is saved straight away', await until(() => sql(`select count(*) from event where circle_id='${circle}' and kind='ram_doing' and text='Toilet'`) === '1'));

  // The Mic.
  await ram.t('ram-doing').click(); await ram.t('ram-mic').click();
  check('tapping the Mic listens', await ram.t('ram-mic-listening').waitFor({ timeout: 5000 }).then(() => true, () => false));
  await sleep(800);
  await ram.t('ram-mic-stop').click();
  await ram.t('ram-mic-heard').waitFor({ timeout: 5000 }).catch(() => undefined);
  check('he sees what was heard', (await ram.t('ram-mic-text').innerText().catch(() => '')) === 'I want some juice');
  await ram.t('ram-mic-send').click();
  check('"Send to my family" sends his own words', await until(() => sql(`select count(*) from event where circle_id='${circle}' and kind='ram_says' and text='I want some juice'`) === '1'));
  await o.t('tab-home').click();
  check('the parent sees Ram says "I want some juice"', await o.p.getByText('I want some juice').first().waitFor({ timeout: 45000 }).then(() => true, () => false));

  // ---- Ram's phone: its own permissions page ----
  await ram.t('ram-settings').scrollIntoViewIfNeeded().catch(() => undefined);
  await ram.t('ram-settings').click();
  await ram.t('perm-location').waitFor({ timeout: 10000 }).catch(() => undefined);
  check("Ram's phone shows its permissions; location is allowed", /Allowed/.test(await ram.t('perm-location-state').innerText().catch(() => '')));
  check("Ram's phone says location from his phone is off until the family turns it on", /Off/.test(await ram.t('perm-sharing-family').innerText().catch(() => '')));

  // ---- location on demand ----
  await o.t('tab-ram').click(); await o.t('open-places').click();
  check('"Find Kabir\'s phone now" is only there once location is turned on', !(await vis(o, 'find-ram-phone')));
  await o.t('location-on').click().catch(async () => { await o.p.locator('[role=switch]').first().click(); });
  check('turning it on says the phone sends where it is only when asked, and keeps no trail', /only when someone in the family taps/.test(await o.p.locator('body').innerText()) && /does not keep a trail/.test(await o.p.locator('body').innerText()));
  await o.t('location-yes').click();
  await o.t('find-ram-phone').waitFor({ timeout: 10000 }).catch(() => undefined);
  check('"Find Kabir\'s phone now" shows', await vis(o, 'find-ram-phone'));
  await sleep(4000); // the "on" reaches Ram's phone
  const before = sql(`select count(*) from location_log where circle_id='${circle}'`);
  check('nothing is sent from his phone before anyone asks (no trail)', before === '0', `${before} positions`);
  await o.t('find-ram-phone').click();
  check('it says the phone was asked', await o.t('find-asked').waitFor({ timeout: 10000 }).then(() => true, () => false));
  const answered = await until(() => sql(`select count(*) from location_log where circle_id='${circle}'`) === '1', 60000);
  check("Ram's phone (app open) answers once, straight away", answered, sql(`select count(*) from location_log where circle_id='${circle}'`));
  check('the parent sees where the phone is and that it answered',
    await o.t('last-location').waitFor({ timeout: 45000 }).then(() => true, () => false) && await o.t('find-answered').waitFor({ timeout: 15000 }).then(() => true, () => false));
  await sleep(6000);
  check('the phone does not keep sending after answering', sql(`select count(*) from location_log where circle_id='${circle}'`) === '1');
  await ram.t('perm-refresh').click().catch(() => undefined);
  check("Ram's permissions page now says the family turned location on", await until(async () => /Turned on by the family/.test(await ram.t('perm-sharing-family').innerText().catch(() => '')), 20000));

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
