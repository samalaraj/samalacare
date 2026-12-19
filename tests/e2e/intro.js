// Version 0.8.3 browser test: the 90-second intro video for parents.
// The first time SamalaCare opens on a device the video shows, with a Skip button; it does not show
// again after that; it can be watched again from the log-in screen and from More; when it ends it
// closes by itself; Ram's own phone never plays it by itself (also after an update).
// Run:  BASE=http://localhost node tests/e2e/intro.js   (server with DEMO_CODES=true)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const fam = require('./families.js');
const BASE = (process.env.BASE || 'http://localhost').replace(/\/+$/, '');
const RUN = String(Date.now()).slice(-6);
const VIDEO = path.resolve(__dirname, '../../apps/mobile/assets/intro.mp4');
let n = 0, failed = 0; const errors = [];
const check = (name, pass, detail = '') => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  fam.setBrowser(browser);

  // ---- the video file the app plays ----
  const file = fs.readFileSync(VIDEO);
  check('the intro video is in the phone app (apps/mobile/assets/intro.mp4), MP4 with H.264 video and AAC sound',
    file.length > 1_000_000 && file.length < 15_000_000 && file.subarray(4, 8).toString() === 'ftyp' && file.includes('avc1') && file.includes('mp4a'), `${file.length} bytes`);
  const res = await fetch(`${BASE}/intro.mp4`);
  const served = Buffer.from(await res.arrayBuffer());
  check('the server gives the browser the same video at /intro.mp4', res.ok && /video\/mp4/.test(res.headers.get('content-type') || '') && served.equals(file),
    `${res.status} ${res.headers.get('content-type')} ${served.length} bytes`);
  const part = await fetch(`${BASE}/intro.mp4`, { headers: { Range: 'bytes=0-1023' } });
  check('the server sends the video in parts (iPhone Safari needs this to play it)', part.status === 206, `status ${part.status}`);

  // ---- first open on a new device (no "seen" mark; fam.person would add one) ----
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, timezoneId: 'Asia/Kolkata' });
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message));
  const t = (id) => p.getByTestId(id);
  const vis = (id) => t(id).first().isVisible().catch(() => false);
  await p.goto(BASE + '/');
  await t('intro').waitFor({ timeout: 30000 }).catch(() => undefined);
  check('first open: the intro video shows before anything else', await vis('intro') && await vis('intro-player'));
  check('first open: it has a Skip button and the title "Welcome to SamalaCare"', await vis('intro-skip') && /Welcome to SamalaCare/.test(await t('intro-title').innerText().catch(() => '')));
  const src = await t('intro-player').evaluate((v) => v.currentSrc || v.getAttribute('src')).catch(() => '');
  check('the player plays /intro.mp4', /\/intro\.mp4$/.test(src), src);
  const blocked = await t('log-in').click({ timeout: 1500, trial: true }).then(() => false, () => true);
  check('the log-in buttons are covered while the video shows', blocked);

  // The player either plays with sound, or (when the browser does not allow sound yet) silently with a "Turn sound on" button.
  const state = await t('intro-player').evaluate((v) => new Promise((resolve) => {
    const done = () => resolve({ ok: !v.error, duration: v.duration, paused: v.paused, muted: v.muted, error: v.error ? v.error.code : 0 });
    if (v.error || v.readyState >= 1) return done();
    v.addEventListener('loadedmetadata', done, { once: true }); v.addEventListener('error', done, { once: true }); setTimeout(done, 15000);
  })).catch((e) => ({ ok: false, error: e.message }));
  const playable = state.ok && state.duration > 80 && state.duration < 95;
  if (playable) {
    check('the video loads and is about 90 seconds long', true, `${Math.round(state.duration)} s`);
    if (state.muted) {
      check('without permission for sound it plays silently with a "Turn sound on" button', await vis('intro-sound'));
      await t('intro-sound').click();
      check('"Turn sound on" turns the sound on', !(await t('intro-player').evaluate((v) => v.muted)) && !(await vis('intro-sound')));
    } else check('it starts with sound', !state.muted, state.paused ? 'loading' : 'playing');
  } else {
    // Playwright's own Chromium has no H.264; real Chrome, Edge, Safari and phones do. The page must still say what to do.
    check('in a browser that cannot play MP4, it says so and Skip still works', await vis('intro-failed') && await vis('intro-skip'), JSON.stringify(state));
  }

  await t('intro-skip').click();
  await sleep(500);
  check('Skip closes the video and shows the log-in screen', !(await vis('intro')) && await vis('log-in'));
  check('this device remembers the video was shown', !!(await p.evaluate(() => localStorage.getItem('samalacare.intro.seen.v1'))));
  await p.reload();
  await t('log-in').waitFor({ timeout: 30000 }).catch(() => undefined);
  await sleep(1500);
  check('second open: the video does not show again', !(await vis('intro')) && await vis('log-in'));

  // ---- watch again from the log-in screen ----
  check('the log-in screen has "Watch the 90-second intro"', await vis('intro-replay'));
  await t('intro-replay').click();
  check('it opens the video again', await t('intro').waitFor({ timeout: 5000 }).then(() => true, () => false));
  if (playable) {
    // The end of the video closes it by itself.
    // This is a new player: wait until it knows how long the video is, then jump to the last moment.
    await t('intro-player').evaluate((v) => new Promise((resolve) => {
      const go = () => { v.muted = true; v.currentTime = Math.max(0, v.duration - 0.4); v.play().catch(() => undefined); resolve(); };
      if (v.readyState >= 1 && Number.isFinite(v.duration)) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    }));
    check('when the video ends it closes by itself', await t('intro').waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false));
  } else {
    await t('intro-skip').click();
    check('Skip closes it again', await t('intro').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false));
  }
  await ctx.close();

  // ---- a browser that does not allow sound until the person taps (most browsers on a first visit) ----
  // Browsers differ in how they apply this rule, so the test plays the part of the browser: playing with sound is refused.
  const strict = await browser.newContext({ viewport: { width: 412, height: 900 } });
  await strict.addInitScript(() => {
    let tapped = false;
    document.addEventListener('pointerdown', () => { tapped = true; }, true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!this.muted && !tapped) return Promise.reject(new DOMException('play() needs a tap first', 'NotAllowedError'));
      return play.call(this);
    };
  });
  const sp = await strict.newPage();
  sp.on('pageerror', (e) => errors.push(e.message));
  await sp.goto(BASE + '/');
  await sp.getByTestId('intro').waitFor({ timeout: 30000 }).catch(() => undefined);
  await sp.waitForTimeout(6000);
  const quiet = await sp.getByTestId('intro-player').evaluate((v) => ({ muted: v.muted, paused: v.paused, error: v.error ? v.error.code : 0 })).catch((e) => ({ error: e.message }));
  check('when the browser does not allow sound yet, it plays silently with a "Turn sound on" button', quiet.muted && await sp.getByTestId('intro-sound').isVisible().catch(() => false), JSON.stringify(quiet));
  await sp.getByTestId('intro-sound').click().catch(() => undefined);
  const loud = await sp.getByTestId('intro-player').evaluate((v) => ({ muted: v.muted, paused: v.paused })).catch(() => ({}));
  check('"Turn sound on" turns the sound on and keeps playing', loud.muted === false && loud.paused === false && !(await sp.getByTestId('intro-sound').isVisible().catch(() => false)), JSON.stringify(loud));
  await strict.close();

  // ---- watch again from More, without losing your place ----
  const o = await fam.person('parent');
  o.p.setDefaultTimeout(20000);
  o.p.on('pageerror', (e) => errors.push(e.message));
  const where = await fam.signUp(o, `96${RUN}`.slice(0, 10).padEnd(10, '4'));
  if (where === 'onboarding') await fam.onboard(o, { child: 'Ishaan', age: 14, parent: 'Kavya' });
  await o.t('tab-more').click();
  await o.t('intro-replay-more').scrollIntoViewIfNeeded().catch(() => undefined);
  check('More has "Watch the 90-second intro again"', await o.t('intro-replay-more').isVisible().catch(() => false));
  await o.t('intro-replay-more').click();
  check('it opens the video', await o.t('intro').waitFor({ timeout: 5000 }).then(() => true, () => false));
  await o.t('intro-skip').click();
  await o.t('intro').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  check('Skip goes back to More, signed in, where you were', await o.t('app-version').isVisible().catch(() => false));

  // ---- Ram's own phone: never by itself, also after an update from a version without the video ----
  await o.t('tab-circle').click(); await o.t('setup-ram-phone').click(); await o.t('make-pair-code').click();
  const code = (await o.t('pair-code-card').innerText()).replace(/\D/g, '');
  const ram = await fam.person('Ram\'s phone');
  await ram.p.goto(BASE + '/'); await ram.t('who-cared').click(); await ram.t('pair-code').fill(code); await ram.t('pair').click();
  await ram.p.waitForTimeout(4000);
  const paired = !(await ram.t('pair').isVisible().catch(() => false));
  await ram.p.evaluate(() => localStorage.removeItem('samalacare.intro.seen.v1'));
  // fam.person marks the intro as seen on every page load; take that mark off again, after it.
  await ram.ctx.addInitScript(() => { try { localStorage.removeItem('samalacare.intro.seen.v1'); } catch { /* ignore */ } });
  await ram.p.reload();
  await ram.p.waitForTimeout(5000);
  check('Ram\'s phone never plays the intro by itself (even with no "seen" mark, as after an update)', paired && !(await ram.t('intro').isVisible().catch(() => false)), paired ? '' : 'pairing did not finish');

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
