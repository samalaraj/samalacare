import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthStats, monthStory } from '../src/logic/month';
import type { Ev } from '../src/logic/day';

const ev = (kind: string, at: string, extra: Partial<Ev> = {}) => ({ id: Math.random().toString(36), kind, at: new Date(at).toISOString(), text: null, data: null, by_role: 'owner', ...extra }) as unknown as Ev;
const now = new Date(2027, 0, 5, 12); // December is complete, so it is compared with all of November

test('counts a month and compares it with the one before', () => {
  const events: Ev[] = [
    ev('hard_moment', '2026-11-03T17:00:00', { data: JSON.stringify({ started: 'Noise' }) } as Partial<Ev>),
    ev('hard_moment', '2026-11-05T16:30:00', { data: JSON.stringify({ started: 'Noise' }) } as Partial<Ev>),
    ev('hard_moment', '2026-11-08T17:10:00'),
    ev('sos_open', '2026-11-08T17:12:00'),
    ev('sos_close', '2026-11-08T17:40:00', { data: JSON.stringify({ minutes: 28, helped: ['Ear defenders on'] }) } as Partial<Ev>),
    ev('star', '2026-11-09T08:00:00'),
    ev('hard_moment', '2026-12-04T17:00:00'),
    ev('sos_open', '2026-12-10T11:00:00'),
    ev('sos_close', '2026-12-10T11:12:00', { data: JSON.stringify({ minutes: 12, helped: ['Ear defenders on'] }) } as Partial<Ev>),
    ev('star', '2026-12-05T08:00:00'), ev('star', '2026-12-06T08:00:00'),
    ev('ram_doing', '2026-12-07T02:10:00', { text: 'Woke up' } as Partial<Ev>),
  ];
  const nov = monthStats(events, 2026, 10, now);
  const dec = monthStats(events, 2026, 11, now);
  assert.equal(nov.hard, 3, 'an SOS right after a hard moment counts once');
  assert.equal(dec.hard, 2);
  assert.equal(dec.stars, 2);
  assert.equal(dec.nights, 1);
  assert.equal(dec.calmMinutes, 12);
  assert.deepEqual(nov.triggers[0], ['Noise', 2]);
  const story = monthStory(dec, nov, 'Ram');
  assert.match(story.headline, /fewer hard moments/);
  assert.ok(story.working.some((l) => /Ear defenders/.test(l)));
  assert.ok(story.working.some((l) => /12 minutes, down from 28/.test(l)));
});

test('a month still in progress is compared with the same number of days of the month before', () => {
  const events: Ev[] = [
    ...Array.from({ length: 6 }, (_, i) => ev('hard_moment', `2026-11-${String(i * 5 + 1).padStart(2, '0')}T17:00:00`)),
    ev('hard_moment', '2026-12-04T17:00:00'),
  ];
  const mid = new Date(2026, 11, 15, 12);
  const story = monthStory(monthStats(events, 2026, 11, mid), monthStats(events, 2026, 10, mid), 'Ram');
  assert.match(story.headline, /2 fewer hard moments than November by this point/);
});
