// SamalaCare real-phone test (Android emulator).
//
// Runs on GitHub's Android emulator with the full server running on the same machine.
//   1. Sets up a family in a browser: Dad (owner, with a PIN) and Mum.
//   2. Installs the APK; the intro video shows first, Skip works and it does not show again.
//      Points the app at the test server and logs in as Dad.
//   3. Dad adds a note online: it must show under Today's notes, and Mum must see it.
//   4. Turns the phone's internet off (airplane mode). Dad adds a note: it must show
//      "waiting to send", More must say a change is waiting, and Mum must NOT have it yet.
//   5. Internet back on: More must say everything is sent, and Mum must see the note.
//   6. Closes and reopens the app: both notes must still be there.
//   7. Mum adds a note in her browser: Dad's phone must show it.
//   8. Ram's space on the phone has Photos, Camera, Video, Music and Document buttons.
// Writes dist/android-report.md and screenshots to dist/android-shots.
//
// Needs: adb on PATH, maestro on PATH, Playwright (NODE_PATH), the server at BASE.
// Run:  BASE=http://localhost:8080 APK=dist/x.apk node tests/android/run.js
// The browser uses localhost (which it treats as secure, like https); the phone uses 10.0.2.2, the
// emulator's address for this machine. The server gives a relative sync address so both work.

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://localhost:8080').replace(/\/+$/, '');
process.env.BASE = BASE; // read by the family helpers below
const fam = require('../e2e/families.js');

const ROOT = path.resolve(__dirname, '../..');
const APK = process.env.APK || fs.readdirSync(path.join(ROOT, 'dist')).filter((f) => f.endsWith('.apk')).map((f) => path.join(ROOT, 'dist', f))[0];
const OUT = path.join(ROOT, 'dist', 'android-shots');
const RUN = String(Date.now()).slice(-4);
const PKG = 'com.samalacare.app';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  return !!pass;
};

const adb = (...args) => { try { return execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim(); } catch (e) { return `ERR ${e.message}`; } };
function dismissNotResponding() {
  if (!/isn't responding/.test(phoneText())) return false;
  adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
  spawnSync('maestro', ['test', path.join(__dirname, 'wait.yaml'), '--no-ansi'], { encoding: 'utf8', timeout: 60000 });
  return true;
}
function flow(file, env, label, retry = true) {
  const args = ['test', path.join(__dirname, file), '--no-ansi'];
  for (const [k, v] of Object.entries({ OUT, ...env })) args.push('-e', `${k}=${v}`);
  const r = spawnSync('maestro', args, { encoding: 'utf8', timeout: 6 * 60000 });
  const log = `${r.stdout || ''}\n${r.stderr || ''}`;
  fs.writeFileSync(path.join(OUT, `${label}.log`), log);
  if (r.status === 0) { try { fs.writeFileSync(path.join(OUT, `${label}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 })); } catch { /* ignore */ } }
  if (r.status !== 0 && retry && dismissNotResponding()) {
    console.log(`${label}: the emulator showed "isn't responding"; dismissed it and trying again`);
    return flow(file, env, label, false);
  }
  if (r.status !== 0) {
    console.log(log.split('\n').slice(-25).join('\n'));
    try { fs.writeFileSync(path.join(OUT, `${label}-failed.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'])); } catch { /* ignore */ }
    console.log(`Phone screen (${label}):`, phoneText());
    const lc = adb('logcat', '-d').split('\n').filter((l) => !/Maestro|AccessibilityNode/.test(l) && /cleartext|ReactNativeJS|Network request|SocketTimeout|ECONN|could not reach|AndroidRuntime/i.test(l));
    console.log(`Phone log (${label}), last lines:\n${lc.slice(-40).join('\n')}`);
  }
  return r.status === 0;
}
const PORT = new URL(BASE).port || '80';
// The emulator reaches this machine at 10.0.2.2 (the browser uses localhost).
const PHONE_SERVER = process.env.PHONE_SERVER || BASE.replace('localhost', '10.0.2.2');
const offline = (on) => {
  // Airplane mode tells the app it is offline; blocking the port in the phone's firewall cuts the
  // road to the server, including connections already open.
  if (on) {
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
    adb('shell', 'iptables', '-I', 'OUTPUT', '-p', 'tcp', '--dport', PORT, '-j', 'REJECT', '--reject-with', 'tcp-reset');
  } else {
    adb('shell', 'iptables', '-D', 'OUTPUT', '-p', 'tcp', '--dport', PORT, '-j', 'REJECT', '--reject-with', 'tcp-reset');
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
  }
};
const canReachServer = () => {
  const out = adb('shell', `(echo 'GET /api/health HTTP/1.0'; echo) | nc -w 3 10.0.2.2 ${PORT} 2>&1 | head -1`);
  console.log('server from the phone:', out);
  return /HTTP\/1\.\d \d{3}/.test(out); // any answer means the road to the server is open
};
/** The words and ids on the phone's screen right now, for the log. */
function phoneText() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/ui.xml');
  const bits = [...xml.matchAll(/(?:text|resource-id|content-desc)="([^"]+)"/g)].map((m) => m[1]).filter((t) => !t.startsWith('android:'));
  return `app running: ${adb('shell', 'pidof', PKG) || 'no'} | ${bits.join(' | ').slice(0, 1500)}`;
}
const browserText = async (who) => `${who.label}: ${(await who.p.locator('body').innerText().catch(() => '?')).replace(/\s+/g, ' ').slice(0, 600)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser;
async function main() {
  browser = await chromium.launch();
  fam.setBrowser(browser);

  // ---- 1. Family in the browser ----
  const DAD = `9${RUN}70100`;
  const MUM = `9${RUN}70200`;
  const dad = await fam.person('Dad (browser, setup only)');
  const where = await fam.signUp(dad, DAD, '1357');
  console.log('Dad after sign-up:', where);
  if (where === 'onboarding') await fam.onboard(dad, { n: 7, child: 'Ram', age: 20, parent: 'Dad' });
  else console.log(await browserText(dad));
  await fam.addMember(dad, 'family', 'Mum', MUM);
  // Keep Dad's browser open until the invite for Mum has reached the server.
  await dad.t('tab-more').click();
  const sent = await dad.t('sync-outbox').getByText('Everything from this phone has been sent').waitFor({ timeout: 90000 }).then(() => true, () => false);
  if (!sent) console.log('Dad: invite not sent yet;', await browserText(dad));
  await dad.ctx.close();
  const mum = await fam.person('Mum (browser)');
  const mumWhere = await fam.signUp(mum, MUM);
  check('family set up in the browser: Dad owns the circle, Mum joined', mumWhere === 'home', mumWhere === 'home' ? '' : `${mumWhere}; ${await browserText(mum)}`);

  // ---- 2. Install and log in on the phone ----
  console.log('Installing', APK);
  adb('root'); adb('wait-for-device');
  check('phone can reach the test server', canReachServer());
  check('APK installs on Android 14', !adb('install', '-r', APK).startsWith('ERR'));
  // Every permission the app needs must be declared in the installed app, so Android can ask for it
  // (0.8.0 shipped without RECORD_AUDIO and Talk could not ask for the microphone). Then grant them for the test.
  const declared = adb('shell', 'dumpsys', 'package', PKG);
  for (const perm of ['RECORD_AUDIO', 'CAMERA', 'POST_NOTIFICATIONS', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']) {
    const has = new RegExp(`android\\.permission\\.${perm}\\b`).test(declared.split(/install permissions:|runtime permissions:/)[0]);
    check(`the app asks Android for ${perm} (declared in the app)`, has);
  }
  for (const perm of ['POST_NOTIFICATIONS', 'RECORD_AUDIO', 'CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION']) {
    const r = adb('shell', 'pm', 'grant', PKG, `android.permission.${perm}`);
    if (r) console.log(`grant ${perm}: ${r.slice(0, 200)}`);
  }
  await sleep(20000); // let a freshly started emulator settle
  dismissNotResponding();
  // 0.8.3: a fresh install shows the intro video first, with Skip; it does not show on the next open.
  check('fresh install: the intro video shows first with a Skip button, and not again on the next open', flow('intro.yaml', {}, '00-intro'));
  if (!check('Dad logs in on the phone with his number and PIN', flow('login.yaml', { SERVER: PHONE_SERVER, SERVER_SHOWN: PHONE_SERVER.replace(/^https?:\/\//, ''), PHONE: DAD, PIN: '1357' }, '01-login'))) throw new Error('could not log in on the phone');

  // ---- 3. Online note ----
  const online = `Online note ${RUN} ate well`;
  check("online note shows on Dad's phone under Today's notes", flow('note.yaml', { WORDS: online, SHOT: '02-online' }, '02-online-note'));
  check("Mum (browser) sees Dad's online note", await fam.seesNote(mum, online, 60000));

  // ---- 4. Offline note ----
  offline(true);
  await sleep(4000);
  check('phone is really offline (cannot reach the server)', !canReachServer());
  const off = `Offline note ${RUN} slept late`;
  check("offline note shows on Dad's phone", flow('note.yaml', { WORDS: off, SHOT: '03-offline' }, '03-offline-note'));
  check('offline note is marked "waiting to send"', flow('sees.yaml', { TEXT: 'waiting to send', TIMEOUT: 15000, SHOT: '04-waiting' }, '04-waiting'));
  check('More shows a change waiting to send', flow('outbox.yaml', { TEXT: 'waiting to send', TIMEOUT: 15000, SHOT: '05-outbox-waiting' }, '05-outbox-waiting'));
  check("Mum does NOT have the offline note yet", !(await fam.seesNote(mum, off, 15000)));

  // ---- 5. Back online ----
  offline(false);
  check('More says everything is sent once back online', flow('outbox.yaml', { TEXT: 'Everything from this phone has been sent', TIMEOUT: 120000, SHOT: '06-outbox-sent' }, '06-outbox-sent'));
  check("Mum sees the offline note after Dad's phone is back online", await fam.seesNote(mum, off, 90000));
  check("Dad's phone still shows the offline note after syncing", flow('sees.yaml', { TEXT: off, TIMEOUT: 30000, SHOT: '07-after-sync' }, '07-after-sync'));

  // ---- 6. Close and reopen ----
  check('app reopens after being closed', flow('relaunch.yaml', {}, '08-relaunch'));
  check('online note still there after reopening', flow('sees.yaml', { TEXT: online, TIMEOUT: 30000, SHOT: '09-reopen-online' }, '09-reopen-online'));
  check('offline note still there after reopening', flow('sees.yaml', { TEXT: off, TIMEOUT: 30000, SHOT: '10-reopen-offline' }, '10-reopen-offline'));

  // ---- 7. Mum's note reaches the phone ----
  const mums = `Mum note ${RUN} park walk`;
  await fam.addNote(mum, mums);
  check("Dad's phone shows Mum's note", flow('sees.yaml', { TEXT: mums, TIMEOUT: 90000, SHOT: '11-mums-note' }, '11-mums-note'));

  // ---- 8. Ram's space (0.8.1: Camera and Document) ----
  check("Ram's space on the phone has Photos, Camera, Video, Music and Document", flow('media.yaml', {}, '12-ram-space'));

  await browser.close();
  browser = undefined;
}

main().catch(async (e) => {
  console.error(e);
  try { let i = 0; for (const ctx of browser.contexts()) for (const pg of ctx.pages()) await pg.screenshot({ path: path.join(OUT, `browser-stopped-${i++}.png`), fullPage: true }); } catch { /* ignore */ }
  check('test run finished', false, e.message.split('\n')[0]);
}).finally(() => {
  try { fs.writeFileSync(path.join(OUT, 'logcat.txt'), execFileSync('adb', ['logcat', '-d'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })); } catch { /* ignore */ }
  const passed = results.filter((r) => r.pass).length;
  const md = [`# Android phone test`, '', `${passed} of ${results.length} checks passed.`, '', '| Result | Check |', '|---|---|',
    ...results.map((r) => `| ${r.pass ? 'PASS' : '**FAIL**'} | ${r.name}${r.detail ? ` (${r.detail})` : ''} |`)].join('\n');
  fs.writeFileSync(path.join(ROOT, 'dist', 'android-report.md'), md + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  process.exit(passed === results.length ? 0 : 1);
});
