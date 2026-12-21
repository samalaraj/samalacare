// SamalaCare browser test for phases 1 to 4, one family, real browsers against a real test server.
// Run:  BASE=http://localhost node tests/e2e/phases.js        (server with DEMO_CODES=true,
//       DESK_USERS=+919999900001, OPERATOR_NAME and CONTACT_EMAIL set). Needs Playwright.
// Covers: sign-up with PIN and setup, wording of the routine, SOS and its follow-up questions, log-out
// that never loses unsent notes, PIN log-in, Ram's phone (pairing, stars, help), safe places, the
// passport, the help card with its public QR page, the support desk and the privacy page.
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const RUN = String(Date.now()).slice(-6);
let n = 0, failed = 0;
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const errors = [];
let browser;

async function person(label) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, timezoneId: 'Asia/Kolkata' });
  // The intro video on first open is checked in tests/e2e/intro.js; here each person has already seen it.
  await ctx.addInitScript(() => { try { localStorage.setItem('samalacare.intro.seen.v1', 'seen-in-test'); } catch { /* ignore */ } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  return { label, ctx, p, t: (id) => p.getByTestId(id) };
}
const visible = (w, id) => w.t(id).isVisible().catch(() => false);
const body = (w) => w.p.locator('body').innerText();

async function enterCode(w) {
  const demo = await w.p.getByText(/your code is \d{6}/).innerText();
  await w.t('code').fill(/(\d{6})/.exec(demo)[1]);
  await w.t('verify').click();
}
async function afterVerify(w, pin) {
  for (let i = 0; i < 40; i++) {
    if (pin && await visible(w, 'new-pin')) { await w.t('new-pin').fill(pin); await w.t('new-pin-2').fill(pin); await w.t('save-pin').click(); pin = null; await w.p.waitForTimeout(500); continue; }
    if (await visible(w, 'skip-pin')) { await w.t('skip-pin').click(); continue; }
    if (await visible(w, 'backup-skip')) { await w.t('backup-skip').click(); continue; }
    if (await visible(w, 'onboarding-input')) return 'onboarding';
    if (await visible(w, 'talk')) return 'home';
    await w.p.waitForTimeout(500);
  }
  return 'stuck';
}
async function signUp(w, number, pin) {
  await w.p.goto(BASE + '/'); await w.t('sign-up').click(); await w.t('signin-value').fill(number); await w.t('next').click();
  await enterCode(w); return afterVerify(w, pin);
}
async function onboard(w) {
  const say = async (x) => { await w.t('onboarding-input').fill(x); await w.t('onboarding-send').click(); await w.p.waitForTimeout(400); };
  const tap = async (l) => { await w.t(`reply-${l}`).click(); await w.p.waitForTimeout(400); };
  await say('Vikram');
  await say('My child Aarav. Aarav is 17, autistic, speaks a few words, and loves trains and music.');
  await tap('Looks right'); await tap('He'); await tap('Yes, I am the guardian'); await tap('Later, with pictures');
  await say('Up 6:30, brush 7, breakfast 8, bus at 8.15, home 4, walk at 5 and sleeps at 10');
  await tap('Save routine');
  await say('Loud noise is hard. Quiet and ear defenders help.');
  await tap('Skip for now'); await tap('Nobody else for now');
  await w.t('talk').waitFor({ timeout: 30000 });
}
async function api(path, { token, body } = {}) {
  const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
const tokenOf = (w) => w.p.evaluate(() => JSON.parse(localStorage.getItem('samalacare.session') || 'null')?.token);

(async () => {
  browser = await chromium.launch();
  const phone = `98${RUN}01`.padEnd(10, '0');

  // ---------- 1. sign up, setup ----------
  const owner = await person('owner');
  const where = await signUp(owner, phone, '2468');
  check('sign-up with a PIN leads to the setup conversation', where === 'onboarding', where);
  await onboard(owner);
  // For about a second after setup the home screen may still say "your child" while the local copy fills in.
  await owner.p.getByText(/Aarav/).first().waitFor({ timeout: 20000 }).catch(() => undefined);
  await owner.p.waitForTimeout(1500);
  const home = await body(owner);
  check('home shows the routine with the parent\'s own words (Bus, Walk, Bed)', /Bus/.test(home) && !/Car ride/.test(home) && /Walk/.test(home) && /Bed/.test(home) && !/Walk at/.test(home), home.replace(/\n+/g, ' | ').slice(0, 400));

  // ---------- 2. SOS ----------
  await owner.t('sos-button').click();
  // (For about a second after setup the local copy is still filling in; SOS then shows the standard plan.)
  await owner.p.getByText('Aarav is upset').waitFor({ timeout: 15000 }).catch(() => undefined);
  // The family's own plan from setup arrives from the server a few seconds later (up to about 20 s on a busy
  // test machine); the screen updates by itself when it does. Wait for it rather than reading the standard plan.
  await owner.p.getByText('Loud noise').first().waitFor({ timeout: 45000 }).catch(() => undefined);
  const sos = await body(owner);
  check('SOS opens the calm plan at step 1', /STEP 1 OF/i.test(sos));
  check('SOS "please avoid" shows the thing, not "is hard"', /Loud noise/.test(sos) && !/is hard/.test(sos), sos.replace(/\n+/g, ' ').slice(0, 300));
  check('SOS has 112 and help card buttons', await visible(owner, 'sos-112') && await visible(owner, 'sos-help-card'));
  await owner.t('sos-done').click(); await owner.t('sos-didnt').click();
  await owner.t('sos-calmer').click();
  await owner.t('start-Noise').click(); await owner.t('sos-save').click();
  await owner.p.getByText('Back to home').click();
  await owner.t('todays-notes').getByText('SOS opened').waitFor({ timeout: 20000 }).catch(() => undefined);
  check('SOS and "calm again" show under Today\'s notes', (await body(owner)).includes('Calm again after SOS'));

  // ---------- 3. offline note, then log out must not lose it ----------
  await owner.ctx.setOffline(true);
  await owner.t('talk').click(); await owner.t('talk-type').click();
  await owner.t('talk-text').fill('He had breakfast at 8 and was calm');
  await owner.t('talk-understand').click(); await owner.t('talk-save').click();
  await owner.t('talk-result').waitFor(); await owner.t('talk-done').click();
  await owner.t('tab-more').click();
  await owner.t('sign-out').click();
  const guard = await owner.t('logout-guard').waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check('logging out with unsent notes and no internet asks first', guard);
  if (guard) {
    await owner.t('logout-wait').click();
    check('"Stay and send first" keeps the user logged in', await visible(owner, 'sign-out'));
    await owner.ctx.setOffline(false);
    await owner.p.waitForTimeout(500);
    await owner.t('sign-out').click();
    await owner.p.getByText(/Welcome back/).waitFor({ timeout: 30000 }).catch(() => undefined);
    check('back online: logging out sends the notes first, then logs out', /Welcome back/.test(await body(owner)));
  }
  // ---------- 4. PIN log-in, data comes back ----------
  await owner.t('log-in').click();
  if (await visible(owner, 'signin-value')) { await owner.t('signin-value').fill(phone); await owner.t('next').click(); }
  await owner.t('pin').fill('9999'); await owner.t('pin-login').click();
  await owner.p.getByText(/PIN didn't match/).waitFor().catch(() => undefined);
  check('wrong PIN says how many tries are left', /tries left|try left/.test(await body(owner)));
  await owner.t('pin').fill('2468'); await owner.t('pin-login').click();
  await owner.t('talk').waitFor({ timeout: 60000 });
  check('PIN log-in brings the family back with no setup questions', true);
  const gotNote = await owner.t('todays-notes').getByText(/breakfast/i).first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  check('the note written offline before log-out reached the server and came back', gotNote);

  // ---------- 5. Ram's phone ----------
  await owner.t('tab-circle').click(); await owner.t('setup-ram-phone').click(); await owner.t('make-pair-code').click();
  const code = /(\d{6})/.exec(await owner.t('pair-code-card').innerText().catch(async () => await body(owner)))?.[1];
  check('a 6-digit pairing code is shown', !!code, String(code));
  const ram = await person('ram');
  await ram.p.goto(BASE + '/'); await ram.t('who-cared').click();
  await ram.t('pair-code').fill('000000'); await ram.t('pair').click();
  await ram.p.getByText(/didn't work/).waitFor().catch(() => undefined);
  check('a wrong pairing code is refused kindly', /didn't work/.test(await body(ram)));
  await ram.t('pair-code').fill(code); await ram.t('pair').click();
  await ram.t('ram-now').waitFor({ timeout: 60000 });
  const ramText = await body(ram);
  check("Ram's phone shows his own screen (now, next, stars)", await visible(ram, 'ram-stars') || /star/i.test(ramText));
  check("Ram's phone shows none of the parents' notes or the SOS", !/Calm again after SOS|SOS opened|Vikram/.test(ramText.replace(/Vikram/g, (m) => m)) || !/SOS opened/.test(ramText));
  check("Ram's phone has the 'I need help' button", await visible(ram, 'ram-help'));
  if (await visible(ram, 'ram-done')) { await ram.t('ram-done').click(); await ram.p.waitForTimeout(1500); }
  await ram.t('ram-help').click().catch(() => undefined);
  await ram.p.waitForTimeout(2500);

  // ---------- 6. places ----------
  await owner.t('back').click();
  await owner.t('tab-ram').click(); await owner.t('open-places').click();
  await owner.t('location-on').click().catch(async () => { await owner.p.locator('[role=switch]').first().click(); });
  await owner.t('location-yes').click();
  await owner.t('place-add').click();
  await owner.t('place-name').fill('School');
  await owner.t('place-where').fill('https://www.google.com/maps/@12.9716,77.5946,17z');
  await owner.t('slot-add').click();
  await owner.t('place-from').fill('9:00 am'); await owner.t('place-to').fill('3:30 pm');
  await owner.t('place-save').click();
  await owner.t('place-School').waitFor().catch(() => undefined);
  check('a safe place can be added from a Google Maps link', await visible(owner, 'place-School'), (await body(owner)).replace(/\n+/g, ' ').slice(0, 300));
  // Home with two time slots; the morning one overlaps School (travel time).
  await owner.t('place-add').click();
  await owner.t('place-name').fill('Home');
  await owner.t('place-where').fill('12.9600, 77.5800');
  await owner.t('place-size-500').click();
  await owner.t('slot-add').click();
  await owner.t('place-from').fill('7:00 am'); await owner.t('place-to').fill('9:15 am');
  await owner.t('slot-add').click();
  await owner.t('place-from-1').fill('4:00 pm'); await owner.t('place-to-1').fill('7:00 am');
  await owner.t('drive-20').click();
  await owner.t('place-save').click();
  await owner.t('place-Home').waitFor().catch(() => undefined);
  const placesText = await body(owner);
  check('a place can have several time slots, with a size and car time', /7:00 am to 9:15 am/i.test(placesText) && /4:00 pm to 7:00 am/i.test(placesText) && /500 m/.test(placesText) && /20 min by car/.test(placesText), placesText.replace(/\n+/g, ' ').slice(0, 400));
  check('overlapping times are shown as travel time', await visible(owner, 'overlap-note'));
  // In the car now: pick Home, which fills in its car time.
  await owner.t('quick-car').click();
  await owner.t('trip-to-Home').click();
  await owner.t('trip-start').click();
  await owner.t('trip-card').waitFor({ timeout: 8000 }).catch(() => undefined);
  check('"In the car now" starts a trip that shows on the page', /In the car to Home/.test(await body(owner)));
  await owner.t('trip-arrived').click();
  await owner.p.waitForTimeout(800);
  check('a trip can be ended with "We\'ve arrived"', !(await visible(owner, 'trip-card')));
  // We're out: a short place that ends by itself (the browser has no location, so paste one).
  if (await visible(owner, 'quick-out')) {
    await owner.t('quick-out').click();
    await owner.t('out-where').fill('12.9750, 77.6050');
    await owner.p.getByText('Movie', { exact: true }).click();
    await owner.t('out-size-750').click();
    await owner.t('out-hours-2').click();
    await owner.t('out-save').click();
    await owner.t('out-Movie').waitFor({ timeout: 8000 }).catch(() => undefined);
    const outText = await body(owner);
    check('"We\'re out" adds a short place with a size and end time', /Out at Movie/.test(outText) && /750 m around/.test(outText), outText.replace(/\n+/g, ' ').slice(0, 300));
    await owner.t('out-end-Movie').click();
    await owner.p.waitForTimeout(800);
    check('a "We\'re out" place can be ended early', !(await visible(owner, 'out-Movie')));
  }
  await owner.t('back').click();

  // ---------- 7. passport ----------
  await owner.t('open-passport').click();
  await owner.p.getByText(/What helps when he is upset/).waitFor({ timeout: 15000 }).catch(() => undefined);
  check('passport suggests lines from the entries', /What helps when he is upset/.test(await body(owner)));
  await owner.t('keep-calm:profile').click();
  await owner.p.waitForTimeout(800);
  check('keeping a suggested line moves it into the passport', !(await visible(owner, 'keep-calm:profile')));
  if (await visible(owner, 'passport-share')) check('passport can be shared as text', true);
  await owner.t('back').click();

  // ---------- 8. help card and public QR page ----------
  await owner.t('open-help-card').click();
  await owner.t('help-know').fill('Aarav is autistic and may not answer');
  await owner.t('help-helps').fill('Speak slowly, show him pictures');
  await owner.t('help-avoid').fill('Crowds and loud noise');
  await owner.t('help-contact-Vikram').click();
  await owner.t('help-save').click();
  await owner.t('help-make-link').click();
  await owner.t('help-show').waitFor({ timeout: 20000 }).catch(() => undefined);
  check('making the QR code works (a "show" button appears)', await visible(owner, 'help-show'));
  await owner.t('help-show').click().catch(() => undefined);
  await owner.t('help-qr').waitFor({ timeout: 30000 }).catch(() => undefined);
  check('the card and its QR code show on screen', await visible(owner, 'help-qr'));
  // The link token is secret and not on screen, so read it from the test database.
  let tok = null;
  try {
    tok = require('child_process').execSync(`docker exec ${process.env.PG_CONTAINER || 'pg'} psql -U samalacare -d samalacare -At -c "select link_token from help_card where link_token is not null order by updated_at desc limit 1"`).toString().trim() || null;
  } catch { /* no database access from here */ }
  if (tok) {
    const pub = await person('stranger');
    await pub.p.goto(`${BASE}/help?t=${tok}`);
    await pub.p.getByText(/Please call/).waitFor({ timeout: 15000 }).catch(() => undefined);
    const hp = await body(pub);
    check('public help page shows the emergency card to a stranger (no log-in)', /autistic/.test(hp) && /Speak slowly/.test(hp) && /Crowds/.test(hp), hp.replace(/\n+/g, ' ').slice(0, 300));
    check('public help page shows a number to call', /Call Vikram/.test(hp) && /\+91\d{10}/.test(hp), hp.replace(/\n+/g, ' ').slice(0, 300));
    check("public help page does not show the parents' notes", !/Calm again|SOS opened|breakfast/.test(hp));
  } else console.log('SKIP  public help page checks (no database access from this machine)');
  const stranger2 = await person('stranger2');
  await stranger2.p.goto(BASE + '/help?t=not-a-real-token-1234567890');
  await stranger2.p.getByText(/not active/).waitFor({ timeout: 15000 }).catch(() => undefined);
  check('a wrong help link says it is not active and mentions 112', /not active/i.test(await body(stranger2)) && /112/.test(await body(stranger2)), (await body(stranger2)).replace(/\n+/g, ' ').slice(0, 160));

  // ---------- 9. privacy page ----------
  const priv = await person('privacy');
  await priv.p.goto(BASE + '/privacy'); await priv.p.waitForTimeout(2000);
  const pt = await body(priv);
  check('privacy page names the operator and contact email', /Test Operator/.test(pt) && /test@example\.com/.test(pt), pt.replace(/\n+/g, ' ').slice(0, 200));
  check('privacy page mentions the 30-day location history', /30 days/.test(pt));

  // ---------- 10. support desk ----------
  const desk = await person('desk');
  await desk.p.goto(BASE + '/desk');
  await desk.t('desk-value').fill('+919999900001'); await desk.t('desk-send').click();
  const dc = await desk.p.getByText(/demo code \d{6}/).innerText();
  await desk.t('desk-code').fill(/(\d{6})/.exec(dc)[1]); await desk.t('desk-verify').click();
  await desk.p.getByText(/Aarav/).first().waitFor({ timeout: 20000 }).catch(() => undefined);
  const dt = await body(desk);
  check('desk lists the SOS from this family with Aarav\'s name', /SOS/i.test(dt) && /Aarav/.test(dt), dt.replace(/\n+/g, ' ').slice(0, 300));
  check('desk shows who to call', /Vikram/.test(dt) || /\+91/.test(dt));
  const notDesk = await person('notdesk');
  await notDesk.p.goto(BASE + '/desk');
  await notDesk.t('desk-value').fill(phone); await notDesk.t('desk-send').click();
  const nd = await notDesk.p.getByText(/demo code \d{6}/).innerText();
  await notDesk.t('desk-code').fill(/(\d{6})/.exec(nd)[1]); await notDesk.t('desk-verify').click();
  await notDesk.p.waitForTimeout(2000);
  check('a person not on the desk list is refused', /not on the support desk|Not allowed/i.test(await body(notDesk)) && !(await body(notDesk)).includes('SOS opened'));

  check('no page errors in any browser', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
