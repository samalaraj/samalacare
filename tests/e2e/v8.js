// Version 0.8.0 browser test: safe places with several times, "We're out", "In the car now",
// many photos at once (shrunk), and "What we're learning" / the monthly screens with the demo family.
// Run:  BASE=http://localhost node tests/e2e/v8.js      (server as for phases.js; needs `docker exec pg psql`
//       and server/tools/seed-demo.mjs piped into the database, mobile +919000000001, PIN 2468)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const PG = process.env.PG_CONTAINER || 'pg';
const RUN = String(Date.now()).slice(-6);
let n = 0, failed = 0; const errors = [];
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const sql = (q) => execSync(`docker exec ${PG} psql -U samalacare -d samalacare -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
let browser;
async function person(label) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, timezoneId: 'Asia/Kolkata' });
  // The intro video on first open is checked in tests/e2e/intro.js; here each person has already seen it.
  await ctx.addInitScript(() => { try { localStorage.setItem('samalacare.intro.seen.v1', 'seen-in-test'); } catch { /* ignore */ } });
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  return { label, ctx, p, t: (id) => p.getByTestId(id) };
}
const visible = (w, id) => w.t(id).isVisible().catch(() => false);
const body = (w) => w.p.locator('body').innerText();
const back = (w) => w.t('back').first().click();

async function signUp(w, number) {
  const { p, t } = w; await p.goto(BASE + '/'); await t('sign-up').click(); await t('signin-value').fill(number); await t('next').click();
  const demo = await p.getByText(/your code is \d{6}/).innerText(); await t('code').fill(/(\d{6})/.exec(demo)[1]); await t('verify').click();
  for (let i = 0; i < 40; i++) {
    if (await visible(w, 'skip-pin')) { await t('skip-pin').click(); continue; }
    if (await visible(w, 'backup-skip')) { await t('backup-skip').click(); continue; }
    if (await visible(w, 'onboarding-input')) return;
    await p.waitForTimeout(400);
  }
}
async function onboard(w) {
  const say = async (x) => { await w.t('onboarding-input').fill(x); await w.t('onboarding-send').click(); await w.p.waitForTimeout(400); };
  const tap = async (l) => { await w.t(`reply-${l}`).click(); await w.p.waitForTimeout(400); };
  await say('Vikram'); await say('My child Aarav. Aarav is 17, autistic, and loves trains.');
  await tap('Looks right'); await tap('He'); await tap('Yes, I am the guardian'); await tap('Later, with pictures');
  await say('Up 6:30, brush 7, breakfast 8, school 9, home 4, dinner 8, bed 10'); await tap('Save routine');
  await say('Loud noise is hard. Quiet helps.'); await tap('Skip for now'); await tap('Nobody else for now');
  await w.t('talk').waitFor({ timeout: 30000 });
  await w.p.getByText(/Aarav/).first().waitFor({ timeout: 20000 }).catch(() => undefined);
  await w.p.waitForTimeout(2500);
}

(async () => {
  browser = await chromium.launch();

  // ================= places, out, car trip =================
  const o = await person('owner');
  await signUp(o, `98${RUN}`.slice(0, 10).padEnd(10, '1'));
  await onboard(o);
  const circle = sql("select id from circle order by created_at desc limit 1");
  await o.t('tab-ram').click(); await o.t('open-places').click();
  check('Safe places has "We\'re out" and "In the car now" buttons', await visible(o, 'quick-out') && await visible(o, 'quick-car'));
  await o.t('location-on').click().catch(async () => { await o.p.locator('[role=switch]').first().click(); });
  await o.t('location-yes').click();

  // a place with two time slots
  await o.t('place-add').click();
  await o.t('place-name').fill('Home');
  await o.t('place-where').fill('12.9716, 77.5946');
  await o.t('slot-add').click();
  await o.t('place-from').fill('7:00 am'); await o.t('place-to').fill('9:00 am');
  await o.t('slot-add').click();
  await o.t('place-from-1').fill('4:00 pm'); await o.t('place-to-1').fill('7:00 am');
  await o.t('place-save').click();
  await o.t('place-Home').waitFor().catch(() => undefined);
  check('a place with two time slots appears in the list', await visible(o, 'place-Home'));
  await o.p.waitForTimeout(2500);
  const slots = sql(`select slots from place where circle_id='${circle}' and name='Home'`);
  check('both time slots reached the server as JSON', /07:00/.test(slots) && /16:00/.test(slots) && /09:00/.test(slots), slots);
  // a second place whose times overlap
  await o.t('place-add').click();
  await o.t('place-name').fill('School'); await o.t('place-where').fill('12.98, 77.6');
  await o.t('slot-add').click();
  await o.t('place-from').fill('8:00 am'); await o.t('place-to').fill('3:00 pm');
  await o.t('place-save').click(); await o.t('place-School').waitFor().catch(() => undefined);
  check('overlapping times show the travel-time note', await visible(o, 'overlap-note'), (await body(o)).replace(/\n+/g, ' ').slice(0, 250));
  // reopen and edit: the second slot must still be there
  await o.t('place-Home').click();
  const v1 = await o.t('place-from-1').inputValue().catch(() => '');
  check('editing a place shows its second time slot again', /4:00/i.test(v1), v1);
  await o.t('slot-remove-1').click().catch(() => undefined);
  await o.t('place-save').click(); await o.p.waitForTimeout(2000);
  check('removing a time slot is saved', !/16:00/.test(sql(`select slots from place where circle_id='${circle}' and name='Home'`)), sql(`select slots from place where circle_id='${circle}' and name='Home'`));

  // We're out
  await o.t('quick-out').click();
  await o.t('out-name').fill('Movie'); await o.t('out-where').fill('13.05, 77.5');
  await o.t('out-hours-2').click(); await o.t('out-save').click();
  await o.t('out-Movie').waitFor().catch(() => undefined);
  check('"We\'re out" starts and shows on the screen', await visible(o, 'out-Movie') || /Movie/.test(await body(o)));
  await o.p.waitForTimeout(2500);
  check('"We\'re out" is saved as an out place ending in about 2 hours', sql(`select count(*) from place where circle_id='${circle}' and kind='out' and until between now() + interval '100 minutes' and now() + interval '130 minutes'`) === '1');
  await o.t('out-end-Movie').click().catch(() => undefined);
  await o.p.waitForTimeout(2000);
  check('ending "We\'re out" early turns it off', sql(`select count(*) from place where circle_id='${circle}' and kind='out' and active=1 and until > now()`) === '0' || !(await visible(o, 'out-Movie')));

  // In the car now
  await o.t('quick-car').click();
  await o.t('trip-to-School').click(); await o.t('trip-min-20').click(); await o.t('trip-start').click();
  await o.t('trip-card').waitFor().catch(() => undefined);
  check('"In the car now" starts and shows the trip', await visible(o, 'trip-card'));
  await o.p.waitForTimeout(2500);
  const trip = sql(`select status || '|' || to_name || '|' || round(extract(epoch from (due_at - started_at))/60) from trip where circle_id='${circle}' order by created_at desc limit 1`);
  check('the trip reached the server: going to School, due in 30 minutes (20 + 10 spare)', trip === 'on|School|30', trip);
  await o.t('trip-end').click().catch(() => undefined); await o.p.waitForTimeout(2000);
  check('ending the trip marks it ended', sql(`select status from trip where circle_id='${circle}' order by created_at desc limit 1`) === 'ended', sql(`select status from trip where circle_id='${circle}' order by created_at desc limit 1`));
  await back(o);

  // ================= many photos =================
  await o.t('open-media').click();
  const files = [];
  for (let i = 0; i < 3; i++) {
    const b64 = await o.p.evaluate(async (seed) => {
      const c = document.createElement('canvas'); c.width = 3200; c.height = 2400; const g = c.getContext('2d');
      const d = g.createImageData(3200, 2400); for (let k = 0; k < d.data.length; k += 4) { d.data[k] = (k * seed) % 251; d.data[k + 1] = (k >> 3) % 253; d.data[k + 2] = (k >> 5) % 247; d.data[k + 3] = 255; }
      g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.95).split(',')[1];
    }, i + 3);
    files.push({ name: `big${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  }
  check('test photos are big (over 1 MB each)', files.every((f) => f.buffer.length > 1_000_000), files.map((f) => f.buffer.length).join(','));
  const [chooser] = await Promise.all([o.p.waitForEvent('filechooser'), o.t('add-photo').click()]);
  check('the photo picker allows choosing many files', chooser.isMultiple());
  await chooser.setFiles(files);
  await o.p.waitForFunction(() => /3 ITEMS/i.test(document.body.innerText), null, { timeout: 60000 }).catch(() => undefined);
  check('3 photos picked at once all appear', /3 ITEMS/i.test(await body(o)), (await body(o)).replace(/\n+/g, ' ').slice(0, 200));
  await o.p.waitForTimeout(6000);
  const sizes = sql(`select string_agg(bytes::text, ',') from media where circle_id='${circle}'`).split(',').map(Number);
  check('each photo reached the server, made small (under 400 KB)', sizes.length === 3 && sizes.every((b) => b > 0 && b < 400_000), sizes.join(','));
  check('they were saved as JPEG photos', sql(`select count(*) from media where circle_id='${circle}' and kind='photo' and content_type='image/jpeg'`) === '3');

  // ================= learning + monthly, with the demo family =================
  const d = await person('demo');
  await d.p.goto(BASE + '/'); await d.t('log-in').click(); await d.t('signin-value').fill('+919000000001'); await d.t('next').click();
  await d.t('pin').fill('2468'); await d.t('pin-login').click(); await d.t('talk').waitFor({ timeout: 90000 });
  await d.p.getByText(/LEARNED THIS WEEK/i).waitFor({ timeout: 40000 }).catch(() => undefined);
  await d.p.getByText(/DECEMBER SO FAR/i).waitFor({ timeout: 40000 }).catch(() => undefined);
  await d.p.getByText(/GOOD NEWS THIS WEEK/i).waitFor({ timeout: 40000 }).catch(() => undefined);
  const dh = await body(d);
  check('Home shows one "Learned this week" card with a yes/not now choice', /LEARNED THIS WEEK/i.test(dh) && /Not now/.test(dh) && (dh.match(/LEARNED THIS WEEK/gi) || []).length === 1);
  check('Home shows weekly good news and "December so far"', /GOOD NEWS THIS WEEK/i.test(dh) && /DECEMBER SO FAR/i.test(dh), `news=${/GOOD NEWS/i.test(dh)} sofar=${/SO FAR/i.test(dh)} ${dh.replace(/\n+/g, ' | ').slice(300, 700)}`);
  check('summaries from yesterday say "Yesterday" (not mistaken for a duplicate)', !/SUMMARY FROM LAKSHMI · \d/.test(dh) || /Yesterday/.test(dh) || (dh.match(/SUMMARY FROM LAKSHMI ·/g) || []).length <= 1, (dh.match(/.{0,40}SUMMARY FROM LAKSHMI.{0,40}/gi) || []).join(' / '));
  // (Only the card headers count: today's notes also list "Shift summary from Lakshmi" after the shift ends, 0.8.4.)
  await d.t('tab-ram').click(); await d.t('open-learning').click(); await d.p.waitForTimeout(2500);
  const lt = await body(d);
  check('learning shows his real day, nights, hard moments and what helps', /HIS REAL DAY/.test(lt) && /NIGHTS/.test(lt) && /HARD MOMENTS/.test(lt) && /WHAT HELPS MOST/.test(lt));
  check('learning says it stays on the phone and changes nothing without a yes', /Nothing leaves the phone/.test(lt) && /without your yes/.test(lt));
  const wake = () => sql("select string_agg(time_hm, ',' order by time_hm) from routine_item where circle_id like 'demo%' and label='Wake up' and active=1");
  const before = wake();
  await d.t('learn-change-Wake up').click(); await d.p.waitForTimeout(3500);
  const after = wake();
  check('tapping Change moves the school-day "Wake up" to his real time', before !== after && /07:[12]\d/.test(after) && !/06:30/.test(after), `${before} -> ${after}`);
  await d.t('learn-move-step').click().catch(() => undefined); await d.p.waitForTimeout(3500);
  const steps = sql("select steps from calm_plan where circle_id like 'demo%'");
  check('"Move to step 1" puts the helping step first in the calm plan', /^\s*\[\s*\{[^}]*Ear defenders/i.test(steps), steps.slice(0, 120));
  await back(d); await d.t('open-progress').click(); await d.p.waitForTimeout(2500);
  const mt = await body(d);
  check('month by month shows six months, cards and "what\'s working"', /Ram's last 6 months/.test(mt) && /WHAT'S WORKING/.test(mt) && /SIX MONTHS AT A GLANCE/.test(mt));
  await d.t('month-2026-11').click(); await d.p.waitForTimeout(1200);
  check('another month can be opened', /NOVEMBER 2026/.test(await body(d)));

  check('no page errors in any browser', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
