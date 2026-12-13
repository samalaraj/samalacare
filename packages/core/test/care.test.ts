import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayStory, draftSummary, inShiftWindow, rewardStatus, shiftText, storyQuestions } from '../src/logic/care';

const at = (h: number, m = 0, day = 15) => new Date(2026, 11, day, h, m); // Tue 15 Dec 2026

test('caregiver window: 2 hours before to 1 hour after, only on shift days', () => {
  const s = { shift_start: '09:00', shift_end: '17:00', shift_days: 'mon,tue,wed,thu,fri' };
  assert.equal(inShiftWindow(s, at(6, 59)), false);
  assert.equal(inShiftWindow(s, at(7, 0)), true);
  assert.equal(inShiftWindow(s, at(18, 0)), true);
  assert.equal(inShiftWindow(s, at(18, 1)), false);
  assert.equal(inShiftWindow(s, at(12, 0, 13)), false); // Sunday
  assert.equal(inShiftWindow({ shift_start: null, shift_end: null, shift_days: null }, at(3)), true);
});

test('night shift crosses midnight', () => {
  const s = { shift_start: '22:00', shift_end: '06:00', shift_days: 'mon,tue,wed,thu,fri,sat,sun' };
  assert.equal(inShiftWindow(s, at(2, 0)), true);
  assert.equal(inShiftWindow(s, at(12, 0)), false);
  assert.equal(shiftText(s), 'Every day, 10:00 PM to 6:00 AM');
});

test('summary draft lists what was done and notes', () => {
  const ev = (kind: string, h: number, text: string) => ({ id: kind + h, kind, at: at(h).toISOString(), text, data: null, ref_id: null, by_name: 'Lakshmi', by_role: 'caregiver', by_person_id: 'p' });
  const t = draftSummary([ev('routine_done', 10, 'Bath'), ev('star', 10, 'Bath'), ev('log', 13, 'Ate all his lunch')], 'Ram', at(9).toISOString(), at(17));
  assert.match(t, /Done: Bath/);
  assert.match(t, /1 star/);
  assert.match(t, /Ate all his lunch/);
});

test('rewards: daily and weekly, earned and given', () => {
  const star = (d: number) => ({ id: 's' + d + Math.random(), kind: 'star', at: at(10, 0, d).toISOString(), text: null, data: null, ref_id: null, by_name: null, by_role: null, by_person_id: null });
  const events = [star(14), star(15), star(15), { ...star(15), kind: 'reward_given', ref_id: 'r1' }];
  const r = rewardStatus([{ id: 'r1', name: 'Chips', stars: 2, daily: 1 }, { id: 'r2', name: 'Park', stars: 3, daily: 0 }], events, at(18));
  assert.deepEqual(r.map((x) => [x.have, x.earned, x.given]), [[2, true, true], [3, true, false]]);
});

test('story questions after school, and the day story', () => {
  const qs = storyQuestions({ now: at(16), doneToday: [{ label: 'Swimming', icon: '🏊' }], people: ['Lakshmi'] });
  assert.deepEqual(qs.map((q) => q.key), ['did', 'who', 'day']);
  const story = dayStory({ ramName: 'Ram', done: [{ label: 'Swimming', at: at(10).toISOString() }], answers: [{ key: 'who', answer: 'Lakshmi' }, { key: 'day', answer: 'Good' }], stars: 3 });
  assert.ok(story.includes('I saw Lakshmi.'));
  assert.ok(story.includes('It was a good day.'));
});
