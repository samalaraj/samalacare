#!/usr/bin/env node
// Makes a demo family with about 6 months of made-up but realistic data, so every screen
// (timeline, weekly good news, the monthly lift, the passport, learning) can be explored.
// It prints SQL; pipe it into the database. Running it again replaces the same demo family.
//
//   node server/tools/seed-demo.mjs --mobile +919000000001 --pin 2468 \
//     | docker compose -f deploy/docker-compose.yml exec -T postgres psql -q -U samalacare samalacare
//
// Then log in on the app with that mobile number and PIN. Nothing here touches any other family.
// Times are India time. The data is random but the same every run (fixed seed).

import { pbkdf2Sync, randomBytes } from 'node:crypto';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const MOBILE = args.mobile;
const PIN = args.pin ?? '2468';
const DAYS = Number(args.days ?? 182);
const KEY = (args.key ?? 'a').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'a';
if (!MOBILE || !/^\+\d{10,15}$/.test(MOBILE)) { console.error('Give --mobile like +919000000001'); process.exit(1); }
if (!/^\d{4,6}$/.test(PIN)) { console.error('--pin must be 4 to 6 digits'); process.exit(1); }

// ---------- helpers ----------
let seed = 20261219;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chance = (p) => rnd() < p;
const jitter = (n) => Math.round((rnd() * 2 - 1) * n);
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const id = (() => { let n = 0; return (p) => `demo${KEY}-${p}-${(++n).toString(36)}`; })();
const IST = 330; // minutes ahead of UTC
const at = (day, minutes) => new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + (minutes - IST) * 60000);
const iso = (d) => d.toISOString();
const hmToMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const pinHash = (() => { const salt = randomBytes(16); return `${salt.toString('base64')}.${pbkdf2Sync(PIN, salt, 150000, 32, 'sha256').toString('base64')}`; })();

// ---------- the family ----------
const C = `demo${KEY}-circle`;
const DAD = `demo${KEY}-dad`, RAM = `demo${KEY}-ram`;
const M = { dad: `demo${KEY}-m-dad`, mum: `demo${KEY}-m-mum`, lakshmi: `demo${KEY}-m-lakshmi`, priya: `demo${KEY}-m-priya`, ram: `demo${KEY}-m-ram` };
const who = {
  dad: { pid: DAD, name: 'Dad', role: 'owner' },
  mum: { pid: null, name: 'Mum', role: 'family' },
  lakshmi: { pid: null, name: 'Lakshmi', role: 'caregiver' },
  priya: { pid: null, name: 'Priya (therapist)', role: 'centre' },
  ram: { pid: RAM, name: 'Ram', role: 'ram' },
};

const out = [];
const sql = (s) => out.push(s);
sql('BEGIN;');
// Remove an earlier copy of this demo family.
for (const t of ['event', 'routine_item', 'reward', 'place', 'passport_line', 'help_card', 'calm_plan', 'ram_profile', 'consent', 'media', 'last_location']) sql(`DELETE FROM ${t} WHERE circle_id = ${q(C)};`);
sql(`DELETE FROM membership WHERE circle_id = ${q(C)};`);
sql(`DELETE FROM circle WHERE id = ${q(C)};`);
sql(`DELETE FROM person_pin WHERE person_id IN (${q(DAD)}, ${q(RAM)});`);
sql(`DELETE FROM app_session WHERE person_id IN (${q(DAD)}, ${q(RAM)});`);
sql(`DELETE FROM sign_in_method WHERE person_id IN (${q(DAD)}, ${q(RAM)}) OR (kind = 'mobile' AND value = ${q(MOBILE)} AND removed_at IS NULL);`);
sql(`DELETE FROM person WHERE id IN (${q(DAD)}, ${q(RAM)});`);

const start = new Date(Date.now() - DAYS * 86400000);
sql(`INSERT INTO person (id, person_code, display_name, kind, backup_skipped_at, created_at) VALUES (${q(DAD)}, ${q(`SC-DEMO-${KEY.toUpperCase()}D`)}, 'Dad (demo)', 'adult', now(), ${q(iso(start))});`);
sql(`INSERT INTO person (id, person_code, display_name, kind, created_at) VALUES (${q(RAM)}, ${q(`SC-DEMO-${KEY.toUpperCase()}R`)}, 'Ram', 'ram', ${q(iso(start))});`);
sql(`INSERT INTO sign_in_method (id, person_id, kind, value) VALUES (${q(id('sim'))}, ${q(DAD)}, 'mobile', ${q(MOBILE)});`);
sql(`INSERT INTO person_pin (person_id, pin_hash) VALUES (${q(DAD)}, ${q(pinHash)});`);
sql(`INSERT INTO circle (id, name, ram_person_id, created_by, created_at) VALUES (${q(C)}, 'Ram''s circle (demo)', ${q(RAM)}, ${q(DAD)}, ${q(iso(start))});`);
const mem = (mid, pid, role, name, rel, phone, status, extra = {}) => sql(
  `INSERT INTO membership (id, circle_id, person_id, role, display_name, relation, phone, invite_phone, alerts_on, status, shift_start, shift_end, shift_days, created_at) VALUES (${[mid, C, pid, role, name, rel, phone, extra.invite ?? null, 1, status, extra.ss ?? null, extra.se ?? null, extra.sd ?? null, iso(start)].map(q).join(', ')});`);
mem(M.dad, DAD, 'owner', 'Dad', 'father', MOBILE, 'active');
mem(M.ram, RAM, 'ram', 'Ram', null, null, 'active');
mem(M.mum, null, 'family', 'Mum', 'mother', '+919000000102', 'invited', { invite: '+919000000102' });
mem(M.lakshmi, null, 'caregiver', 'Lakshmi', 'caregiver', '+919000000103', 'invited', { invite: '+919000000103', ss: '09:00', se: '17:00', sd: 'mon,tue,wed,thu,fri' });
mem(M.priya, null, 'centre', 'Priya (therapist)', 'Speech therapist, Sunshine Centre', '+919000000104', 'invited', { invite: '+919000000104' });
sql(`INSERT INTO consent (id, circle_id, person_id, kind, answer, text_version, created_at) VALUES (${q(id('c'))}, ${q(C)}, ${q(DAD)}, 'guardian_overall', 'yes', 'v1', ${q(iso(start))}), (${q(id('c'))}, ${q(C)}, ${q(RAM)}, 'ram_overall', 'yes', 'v1', ${q(iso(start))});`);
sql(`INSERT INTO ram_profile (id, circle_id, name, pronoun, age, about, loves, hard, helps, chimes, updated_by) VALUES (${q(C)}, ${q(C)}, 'Ram', 'he', 12, 'Ram is 12 and autistic. He speaks a few words and uses pictures. He likes to know what comes next.', 'trains, music, puzzles, swings', 'loud noise, crowds, sudden changes of plan, waiting', 'ear defenders, a quiet corner, music on headphones, a picture of what comes next', 1, ${q(DAD)});`);
const steps = [
  { title: 'Stay calm yourself', detail: 'Slow breath. Speak little, in a soft, low voice.' },
  { title: 'Ear defenders on', detail: 'Offer them, don\'t force. They are in his blue bag.' },
  { title: 'Make it quiet', detail: 'TV off, lights low. Move other people away.' },
  { title: 'Music on headphones', detail: 'His train songs playlist.' },
  { title: 'Show what comes next', detail: 'Picture card of the next calm thing.' },
];
sql(`INSERT INTO calm_plan (id, circle_id, early_signs, steps, avoid, call_after_min, version, updated_by) VALUES (${q(C)}, ${q(C)}, 'Covers his ears, paces, repeats words, rocks', ${q(JSON.stringify(steps))}, 'Touching him, shouting, many people talking', 20, 3, ${q(DAD)});`);
sql(`INSERT INTO help_card (id, circle_id, know, helps, avoid, contacts, on_lock, version, updated_by) VALUES (${q(C)}, ${q(C)}, 'My name is Ram. I am autistic. I may not answer when you talk to me.', 'Speak slowly and simply. Give me a little space. Please call my family.', 'Please don''t touch me, shout, or crowd around me.', ${q(JSON.stringify([M.dad, M.mum]))}, 1, 1, ${q(DAD)});`);

// Usual day: school days and weekends differ.
const WD = 'mon,tue,wed,thu,fri', WE = 'sat,sun';
const routine = [
  ['06:30', 'Wake up', 'wake', WD], ['06:45', 'Brush teeth', 'teeth', WD], ['07:30', 'Breakfast', 'breakfast', WD], ['08:15', 'Bus to school', 'bus', WD],
  ['13:00', 'Lunch', 'lunch', WD], ['16:00', 'Home', 'home', WD], ['16:30', 'Snack', 'snack', WD], ['17:30', 'Walk', 'walk', WD],
  ['08:00', 'Wake up', 'wake', WE], ['08:20', 'Brush teeth', 'teeth', WE], ['09:00', 'Breakfast', 'breakfast', WE], ['11:00', 'Swings at the park', 'play', WE], ['13:30', 'Lunch', 'lunch', WE],
  ['20:00', 'Dinner', 'dinner', `${WD},${WE}`], ['20:45', 'Bath', 'bath', `${WD},${WE}`], ['21:30', 'Bed', 'sleep', `${WD},${WE}`],
].map(([t, label, icon, days]) => ({ id: id('r'), t, label, icon, days }));
for (const r of routine) sql(`INSERT INTO routine_item (id, circle_id, time_hm, label, icon, earns_star, days, version) VALUES (${[r.id, C, r.t, r.label, r.icon, 1, r.days, 1].map(q).join(', ')});`);
const R_DAILY = id('rw'), R_WEEK = id('rw');
sql(`INSERT INTO reward (id, circle_id, name, icon, stars, daily, created_at) VALUES (${q(R_DAILY)}, ${q(C)}, 'Bag of chips', 'gift', 8, 1, ${q(iso(start))}), (${q(R_WEEK)}, ${q(C)}, 'Train puzzle', 'gift', 45, 0, ${q(iso(start))});`);
const places = [['Home', 17.4126, 78.4071, 150, null, null, null], ['Sunshine School', 17.4239, 78.4482, 200, '08:45', '15:30', WD], ['Sunshine Therapy Centre', 17.4401, 78.3489, 150, '10:00', '11:00', 'mon,wed,fri']];
for (const p of places) sql(`INSERT INTO place (id, circle_id, name, lat, lng, radius_m, hours_from, hours_to, days) VALUES (${[id('p'), C, ...p].map(q).join(', ')});`);

// ---------- 6 months of days ----------
const events = [];
const ev = (kind, when, by, extra = {}) => { const e = { id: id('e'), kind, at: iso(when), by, ...extra }; events.push(e); return e.id; };
const NOTES = [
  ['Ate all his breakfast, happy this morning', 'log'], ['Quiet on the bus, held the window', 'log'], ['Hummed his train song all through dinner', 'log'],
  ['Played with the puzzle for 20 minutes by himself', 'log'], ['Said "more swing" at the park', 'ram_says'], ['Slept well, woke up smiling', 'log'],
  ['Tried a new food: a little dosa', 'log'], ['Waited for his turn at the shop without fuss', 'log'], ['Brushed teeth by himself today', 'log'],
  ['Pointed to the music picture to ask for songs', 'log'], ['Said "bye Lakshmi" at the door', 'ram_says'], ['Looked tired after school, rested on the sofa', 'log'],
];
const HARD = [['Upset in the car, too much traffic noise', 'Noise'], ['Meltdown when the bus was late', 'Change of plan'], ['Cried at the shop, too many people', 'Too many people'], ['Upset before dinner, hungry', 'Hungry'], ['Hard time at bedtime, very tired', 'Tired'], ['Covered his ears when the mixer was on', 'Noise']];
const FEEL = ['Good', 'Good', 'Good', 'Okay', 'Okay', 'Not good'];
const GOALS = ['Asking for help with a picture', 'Waiting for a turn', 'Saying two words together', 'Sitting for a task'];
let stars = 0;
const now = Date.now();
for (let d = DAYS; d >= 0; d--) {
  const day = new Date(now - d * 86400000);
  const local = new Date(day.getTime() + IST * 60000);
  const dow = local.getUTCDay();
  const key = DAY_KEYS[dow];
  const school = dow >= 1 && dow <= 5;
  const progress = 1 - d / DAYS; // 0 at the start, 1 today: things slowly get better
  const dayStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
  const T = (min) => at(dayStart, min);
  const nowMin = (now - dayStart.getTime()) / 60000 + IST; // minutes into "today" (India time)
  const past = (min) => d > 0 || min < nowMin - 5;
  let dayStars = 0;

  // Night waking, logged from Ram's own phone (more often in the first months).
  if (chance(0.38 - 0.2 * progress) && past(150)) ev('ram_doing', T(90 + Math.round(rnd() * 90)), 'ram', { text: 'Woke up', rv: 1 });

  for (const r of routine.filter((x) => x.days.includes(key))) {
    let m = hmToMin(r.t);
    if (r.label === 'Wake up') m = school ? hmToMin('07:15') + jitter(15) : hmToMin('08:10') + jitter(25); // really later than the usual 6:30
    else if (r.label === 'Breakfast') m += school ? 20 + jitter(25) : jitter(30);
    else if (r.label === 'Bed') m += 10 + jitter(30);
    else m += jitter(15);
    if (!past(m) || !chance(0.72 + 0.2 * progress)) continue;
    const by = r.label === 'Wake up' || r.label === 'Bed' ? pick(['dad', 'mum']) : school && m > 540 && m < 1020 ? 'lakshmi' : pick(['dad', 'mum', 'ram', 'ram']);
    const did = ev('routine_done', T(m), by, { text: r.label, ref: r.id, rv: 1 });
    ev('star', T(m), by, { text: r.label, ref: did, rv: 1 });
    dayStars++;
  }
  // A nap on most weekend afternoons (not in his usual day: the learning should notice).
  if (!school && chance(0.7) && past(840)) ev('ram_doing', T(840 + jitter(25)), 'ram', { text: 'Going to sleep', rv: 1 });

  // Notes from the family, by voice.
  for (let k = 0; k < (chance(0.6) ? 2 : 1); k++) {
    const m = pick([480, 570, 750, 1020, 1230]) + jitter(20);
    if (!past(m)) continue;
    const [text, kind] = pick(NOTES);
    const by = pick(['dad', 'mum', 'mum']);
    const said = ev('said', T(m), by, { text, data: { source: chance(0.6) ? 'ai' : 'reader' } });
    ev(kind, T(m - 5), by, { text, data: { talk: said }, rv: kind === 'ram_says' ? 1 : 0 });
  }

  // Hard moments: mostly 4 to 6 PM, after the bus home; fewer as the months go by.
  if (chance(0.45 - 0.28 * progress)) {
    const m = chance(0.7) ? 960 + Math.round(rnd() * 120) : pick([480, 690, 1230]) + jitter(20);
    if (past(m)) {
      const [text, why] = pick(HARD);
      ev('hard_moment', T(m), pick(['dad', 'mum', 'lakshmi']), { text, data: { started: why } });
      // Sometimes it becomes an SOS.
      if (chance(0.45)) {
        const by = pick(['dad', 'mum']);
        const sos = ev('sos_open', T(m + 2), by, { text: `SOS opened by ${who[by].name}`, rv: 1 });
        const mins = Math.max(4, Math.round(28 - 16 * progress + jitter(6)));
        const helped = [];
        steps.slice(0, 3 + Math.floor(rnd() * 2)).forEach((s, i) => {
          const ok = s.title === 'Ear defenders on' ? chance(0.85) : s.title === 'Music on headphones' ? chance(0.6) : chance(0.4);
          if (ok && i > 0) helped.push(s.title);
          ev('sos_step', T(m + 3 + i * 3), by, { text: `${s.title}: ${ok ? 'done' : "didn't help"}`, ref: sos, data: { step: i + 1, result: ok ? 'done' : 'didnt_help' } });
        });
        ev('sos_close', T(m + 2 + mins), by, { text: `Calm again after ${mins} min · Started: ${why.toLowerCase()}${helped.length ? ` · Helped: ${helped.join(', ').toLowerCase()}` : ''}`, ref: sos, rv: 1, data: { minutes: mins, started: [why], helped, note: '' } });
      }
    }
  }

  // Ram's own answer on his phone.
  if (chance(0.7) && past(1110)) ev('ram_says', T(1080 + jitter(30)), 'ram', { text: pick(FEEL.slice(0, progress > 0.5 ? 5 : 6)), rv: 1, data: { question: 'How are you feeling?', key: 'feel' } });

  // Therapy on Monday, Wednesday and Friday, with goals that slowly improve.
  if ([1, 3, 5].includes(dow) && past(670)) {
    const goals = GOALS.filter(() => chance(0.6)).slice(0, 3).map((g, i) => ({ goal: g, score: Math.max(1, Math.min(4, Math.round(1 + 3 * progress + jitter(1) * 0.6 - i * 0.2))) }));
    if (goals.length) {
      const labels = ['Starting', 'With help', 'Sometimes', 'Often'];
      ev('session', T(660), 'priya', { text: `Speech session: ${goals.map((g) => `${g.goal} (${labels[g.score - 1]})`).join('; ')}`, data: { type: 'Speech', goals, worked: pick(['Picture cards', 'Short turns with a timer', 'Singing the words']), home: pick(['Use the "help" card at snack time', 'Practise waiting with a sand timer', 'Name two things at dinner']) } });
    }
  }

  // Lakshmi's end-of-shift summary on school days.
  if (school && past(1025)) ev('shift_summary', T(1020 + jitter(10)), 'lakshmi', { text: pick(['Calm day. Ate lunch well, played with the puzzle.', 'A bit tired after school. Rested, then happy on the walk.', 'Upset for a short time when the bus was late; ear defenders helped.', 'Good day. Asked for music with the picture card twice.']) });

  // Rewards given when earned.
  stars += dayStars;
  if (dayStars >= 8 && past(1230)) ev('reward_given', T(1230), pick(['dad', 'mum']), { text: 'Bag of chips', ref: R_DAILY, rv: 1 });
  if (dow === 0 && past(1110)) { if (stars >= 45) ev('reward_given', T(1110), 'dad', { text: 'Train puzzle', ref: R_WEEK, rv: 1 }); stars = 0; }
}

// Write events in batches.
for (let i = 0; i < events.length; i += 500) {
  const rows = events.slice(i, i + 500).map((e) => {
    const w = who[e.by];
    return `(${[e.id, C, e.kind, e.at, w.pid, w.name, w.role, e.text ?? null, e.data ? JSON.stringify(e.data) : null, e.rv ?? 0, e.ref ?? null, e.at].map(q).join(', ')})`;
  });
  sql(`INSERT INTO event (id, circle_id, kind, at, by_person_id, by_name, by_role, text, data, ram_visible, ref_id, created_at) VALUES\n${rows.join(',\n')};`);
}
sql('COMMIT;');
process.stdout.write(out.join('\n') + '\n');
console.error(`Demo family ready: ${events.length} events over ${DAYS} days. Log in with ${MOBILE} and PIN ${PIN}.`);
