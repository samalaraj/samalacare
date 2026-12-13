import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDayTalk, parseRoutine, parseAbout, parseHardHelps, starterCalmPlan, findTime, hm } from '../src/logic/parser';

const routine = [
  { id: 'r1', time_hm: '06:30', label: 'Wake up', icon: 'wake' },
  { id: 'r2', time_hm: '07:00', label: 'Brush teeth', icon: 'brush' },
  { id: 'r3', time_hm: '08:00', label: 'Breakfast', icon: 'breakfast' },
  { id: 'r4', time_hm: '08:30', label: 'Car to day centre', icon: 'car' },
  { id: 'r5', time_hm: '20:00', label: 'Dinner', icon: 'dinner' },
];

test('finds times', () => {
  assert.equal(findTime('he woke up at 6:30')!.minutes, 390);
  assert.equal(findTime('brushed at 7')!.minutes, 420);
  assert.equal(findTime('bath at 6 pm')!.minutes, 18 * 60);
  assert.equal(findTime('he is 20 years old'), null);
  assert.equal(findTime('took 20 minutes'), null);
  assert.equal(findTime('dinner 8', true)!.minutes, 480);
  assert.equal(findTime('half past seven')!.minutes, 450);
});

test('a busy morning becomes routine entries and stars', () => {
  const e = parseDayTalk('Ram woke up at 6:30, brushed his teeth at 7.10 and then had breakfast. He was calm in the car.', routine, 8 * 60 + 45);
  const kinds = e.map((x) => `${hm(x.minutes)} ${x.kind} ${x.label}`);
  assert.deepEqual(kinds, [
    '06:30 routine_done Wake up',
    '07:10 routine_done Brush teeth',
    '08:00 routine_done Breakfast',
    '08:30 routine_done Car to day centre',
  ]);
});

test('hard moments and Ram says', () => {
  const e = parseDayTalk('He had a meltdown at 4:40 because of the mixer. Ram said "train good"', routine, 18 * 60);
  assert.equal(e[0].kind, 'hard_moment');
  assert.equal(hm(e[0].minutes), '16:40');
  assert.equal(e[1].kind, 'ram_says');
  assert.equal(e[1].text, 'train good');
});

test('weekday routine in one breath', () => {
  const r = parseRoutine('Up 6:30, brush 7, breakfast 8, car to day centre 8:30, home 4:30, dinner 8, bed 10');
  assert.deepEqual(r.map((x) => `${x.time_hm} ${x.label} ${x.icon}`), [
    '06:30 Wake up wake',
    '07:00 Brush teeth brush',
    '08:00 Breakfast breakfast',
    '08:30 Car to day centre car',
    '16:30 Home home',
    '20:00 Dinner dinner',
    '22:00 Bed bed',
  ]);
});

test('about Ram', () => {
  const a = parseAbout("My son Ram. He's 20, autistic, speaks a few words. He loves trains and music.");
  assert.equal(a.name, 'Ram');
  assert.equal(a.age, 20);
  assert.equal(a.relation, 'son');
  assert.deepEqual(a.chips, ['Autistic', 'Speaks a few words']);
  assert.deepEqual(a.loves, ['trains', 'music']);
  assert.equal(parseAbout('Ram').name, 'Ram');
});

test('what is hard and what helps makes a starter calm plan', () => {
  const d = parseHardHelps('Loud noise, like the mixer. Quiet and a firm hug help him.');
  assert.deepEqual(d.hard, ['Loud noise', 'Mixer']);
  assert.deepEqual(d.helps, ['Quiet', 'Firm hug']);
  const plan = starterCalmPlan(d);
  assert.deepEqual(plan.steps.map((s) => s.title), ['Stay calm yourself', 'Make it quiet', 'Firm hug', 'Give space']);
});

test('"and" between two activities splits them', () => {
  const e = parseDayTalk('brushed his teeth at 7.10 and had breakfast', routine, 9 * 60);
  assert.deepEqual(e.map((x) => `${hm(x.minutes)} ${x.label}`), ['07:10 Brush teeth', '08:00 Breakfast']);
  const f = parseDayTalk('he ate well and was happy', routine, 13 * 60);
  assert.equal(f.length, 1);
});

test('usual times are ignored; what happened today is kept (Raj, 0.2.0 test)', () => {
  const show = (t: string) => parseDayTalk(t, routine, 12 * 60).map((x) => `${hm(x.minutes)} ${x.kind} ${x.label}`);
  assert.deepEqual(show('Ram typically gets up at 6:30 but today he got up a little bit late by around 7:30'), ['07:30 routine_done Wake up (late)']);
  assert.deepEqual(show('normally he gets up at six thirty but today it was seven thirty'), ['07:30 routine_done Wake up']);
  assert.deepEqual(show('He usually wakes at 6:30, today he woke up at 7:30 and had breakfast at 8:15'), ['07:30 routine_done Wake up', '08:15 routine_done Breakfast']);
});

test('spoken times in words', () => {
  assert.equal(findTime('breakfast at about quarter past eight')!.minutes, 8 * 60 + 15);
  assert.equal(findTime('left at quarter to nine')!.minutes, 8 * 60 + 45);
  assert.equal(findTime('it was seven thirty')!.minutes, 7 * 60 + 30);
  assert.equal(findTime('at seven')!.minutes, 7 * 60);
  assert.equal(findTime('he has seven toys'), null);
});

test('"a little bit late" is not a hard moment', () => {
  const e = parseDayTalk('He was a bit slow getting up', routine, 12 * 60);
  assert.ok(e.every((x) => x.kind !== 'hard_moment'));
});

test('the routine example from the testing guide: two items joined by "and"', () => {
  const r = parseRoutine('He wakes up at 7, brushes, breakfast at 7.30, bus at 8.15, lunch at 1, walk at 5 and sleeps at 10.');
  assert.deepEqual(r.map((x) => `${x.time_hm} ${x.label}`), ['07:00 Wake up', '07:30 Breakfast', '08:15 Bus', '13:00 Lunch', '17:00 Walk', '22:00 Bed']);
});

test('school and bus keep the parent\'s own word', () => {
  const r = parseRoutine('Up 6:30, school 9, bus 8, home 4, school bus 7.45');
  assert.ok(r.some((x) => x.label === 'School' && x.icon === 'centre'));
  assert.ok(r.some((x) => x.label === 'Bus' && x.icon === 'car'));
  assert.ok(r.some((x) => x.label === 'School bus'));
  assert.ok(!r.some((x) => x.label === 'Day centre' || x.label === 'Car ride'));
});

test('"not upset" and "no meltdown" are not hard moments', () => {
  for (const t of ['He was not upset today', 'He never cried', 'No meltdown at all', "He wasn't angry at all", 'He went without a tantrum']) {
    assert.ok(parseDayTalk(t, routine, 12 * 60).every((x) => x.kind !== 'hard_moment'), t);
  }
  assert.equal(parseDayTalk('He was upset and cried at 4', routine, 18 * 60)[0].kind, 'hard_moment');
});

test('"did not eat lunch" does not tick the routine or give a star', () => {
  const lunchRoutine = [...routine, { id: 'r6', time_hm: '13:00', label: 'Lunch', icon: 'lunch' }];
  for (const t of ['He did not eat lunch', 'He refused lunch', "He skipped lunch today"]) {
    const e = parseDayTalk(t, lunchRoutine, 15 * 60);
    assert.ok(e.every((x) => x.kind !== 'routine_done'), t);
  }
  assert.equal(parseDayTalk('He had lunch at 1', lunchRoutine, 15 * 60)[0].kind, 'routine_done');
});

test('"Loud noise is hard" keeps just the thing that is hard', () => {
  assert.deepEqual(parseHardHelps('Loud noise is hard. Quiet and ear defenders help.'), { hard: ['Loud noise'], helps: ['Quiet', 'Ear defenders'] });
  assert.deepEqual(parseHardHelps('Crowds are very difficult, headphones help'), { hard: ['Crowds'], helps: ['Headphones'] });
  assert.deepEqual(parseHardHelps('Waiting in queues upsets him. A quiet room helps.'), { hard: ['Waiting in queues'], helps: ['Quiet room'] });
});
