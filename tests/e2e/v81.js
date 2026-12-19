// Version 0.8.1 browser test: Ram's space has Camera and Document buttons; documents of any type
// (several at once) stay with the family until "Show to Ram"; programs are refused kindly;
// a document opens with an "Open" button.
// Run:  BASE=http://localhost node tests/e2e/v81.js   (server with DEMO_CODES=true; needs `docker exec <pg> psql`)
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

(async () => {
  const browser = await chromium.launch();
  fam.setBrowser(browser);
  const o = await fam.person('owner');
  o.p.setDefaultTimeout(20000);
  o.p.on('pageerror', (e) => errors.push(e.message));
  const where = await fam.signUp(o, `97${RUN}`.slice(0, 10).padEnd(10, '3'));
  if (where === 'onboarding') await fam.onboard(o, { child: 'Aarav', age: 17, parent: 'Vikram' });
  await o.p.waitForTimeout(2500);
  const circle = sql("select c.id from circle c join ram_profile r on r.circle_id=c.id where r.name='Aarav' order by c.created_at desc limit 1");
  const body = async () => (await o.p.locator('body').innerText()).replace(/\s+/g, ' ');

  await o.t('tab-ram').click();
  await o.t('open-media').click();
  const btn = async (id) => o.t(id).isVisible().catch(() => false);
  check('Ram\'s space has Photos, Camera, Video, Music and Document buttons',
    await btn('add-photo') && await btn('add-camera') && await btn('add-video') && await btn('add-audio') && await btn('add-file'));
  check('the page says documents stay with the family unless shown', /stay with the family unless you show them/.test(await body()));

  // ---- documents, several at once ----
  const docs = [
    { name: 'School report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') },
    { name: 'Therapy plan.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('docx test') },
  ];
  let [chooser] = await Promise.all([o.p.waitForEvent('filechooser'), o.t('add-file').click()]);
  check('the document picker allows choosing several files', chooser.isMultiple());
  await chooser.setFiles(docs);
  await o.p.waitForFunction(() => /Added 2 documents/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => undefined);
  check('2 documents picked at once are added', /Added 2 documents/.test(await body()), (await body()).slice(0, 300));
  // The list fills in from the phone's own copy, and may redraw once when the server's copy arrives:
  // wait until both documents and both "family only" labels are on screen, not just the first one.
  await o.p.waitForFunction(() => {
    const t = document.body.innerText;
    return t.includes('School report.pdf') && t.includes('Therapy plan.docx') && (t.match(/family only/g) || []).length >= 2;
  }, null, { timeout: 45000 }).catch(() => undefined);
  await o.t('media-School report.pdf').waitFor({ timeout: 15000 }).catch(() => undefined);
  await o.t('media-Therapy plan.docx').waitFor({ timeout: 15000 }).catch(() => undefined);
  check('each document is listed with its full name', await btn('media-School report.pdf') && await btn('media-Therapy plan.docx'));
  check('documents are marked "family only"', ((await body()).match(/family only/g) || []).length >= 2);
  const rows = sql(`select string_agg(kind || ':' || for_ram, ',' order by title) from media where circle_id='${circle}'`);
  check('the server has both as documents, not shown to Ram', rows === 'file:0,file:0', rows);

  // ---- "Show to Ram" / "Hide from Ram" ----
  await o.t('for-ram-School report.pdf').click();
  await sleep(4000);
  check('"Show to Ram" reaches the server', sql(`select for_ram from media where circle_id='${circle}' and title='School report.pdf'`) === '1');
  await o.t('for-ram-School report.pdf').click();
  await sleep(4000);
  check('"Hide from Ram" reaches the server', sql(`select for_ram from media where circle_id='${circle}' and title='School report.pdf'`) === '0');

  // ---- a program is refused kindly ----
  [chooser] = await Promise.all([o.p.waitForEvent('filechooser'), o.t('add-file').click()]);
  await chooser.setFiles([{ name: 'setup.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') }]);
  await sleep(4000);
  check('a program is refused with a message', /Could not add|can't|cannot|not allowed|refused|Programs/i.test(await body()), (await body()).slice(0, 300));
  check('the program was not stored', sql(`select count(*) from media where circle_id='${circle}' and title like 'setup%'`) === '0');

  // ---- camera (on a computer the browser falls back to choosing a picture) ----
  // A big, busy picture like a real phone photo (pictures under 200 KB are kept as they are).
  const jpg = await o.p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d');
    const d = g.createImageData(3000, 2000); for (let k = 0; k < d.data.length; k += 4) { d.data[k] = (k * 7) % 251; d.data[k + 1] = (k >> 3) % 253; d.data[k + 2] = (k >> 5) % 247; d.data[k + 3] = 255; }
    g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  [chooser] = await Promise.all([o.p.waitForEvent('filechooser'), o.t('add-camera').click()]);
  await chooser.setFiles([{ name: 'camera.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') }]);
  await o.p.waitForFunction(() => /Added\./.test(document.body.innerText), null, { timeout: 60000 }).catch(() => undefined);
  await sleep(3000);
  const cam = sql(`select kind || ':' || content_type || ':' || for_ram || ':' || bytes from media where circle_id='${circle}' and kind='photo' order by created_at desc limit 1`);
  check('a camera photo is added as a small JPEG photo for Ram', /^photo:image\/jpeg:1:\d+$/.test(cam) && Number(cam.split(':').pop()) < 400000, cam);

  // ---- opening a document ----
  await o.p.getByText('School report.pdf').first().click();
  await o.t('media-open').waitFor({ timeout: 30000 }).catch(() => undefined);
  check('a document opens with an "Open" button', await btn('media-open'));
  const [download] = await Promise.all([o.p.waitForEvent('download', { timeout: 20000 }).catch(() => null), o.t('media-open').click().catch(() => undefined)]);
  check('"Open" downloads it in the browser with its name', !!download && download.suggestedFilename() === 'School report.pdf', download ? download.suggestedFilename() : 'no download');

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' || '));
  console.log(`\n${n - failed} of ${n} checks passed.`);
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
