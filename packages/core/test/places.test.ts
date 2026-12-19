import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlaps, slotColumns, slotsOf, watched, outLive } from '../src/logic/places';

const home = { id: 'h', name: 'Home', radius_m: 200, hours_from: null, hours_to: null, days: null,
  ...slotColumns([{ from: '06:00', to: '09:00', days: 'mon,tue,wed,thu,fri' }, { from: '16:00', to: '07:00', days: '' }]) };
const school = { id: 's', name: 'School', radius_m: 200, hours_from: '08:45', hours_to: '15:30', days: 'mon,tue,wed,thu,fri' };

test('reads several slots, and the old single window', () => {
  assert.equal(slotsOf(home).length, 2);
  assert.deepEqual(slotsOf(school), [{ from: '08:45', to: '15:30', days: 'mon,tue,wed,thu,fri' }]);
});
test('watches a place in any of its slots, including past midnight', () => {
  assert.equal(watched(home, new Date(2026, 11, 21, 7, 30)), true); // Monday morning
  assert.equal(watched(home, new Date(2026, 11, 21, 12, 0)), false);
  assert.equal(watched(home, new Date(2026, 11, 22, 2, 0)), true); // night slot from Monday
});
test('finds overlapping times', () => {
  assert.deepEqual(overlaps([home, school]), [['Home', 'School']]);
});
test('ends a We are out place by itself', () => {
  const out = { ...school, kind: 'out', until: '2026-12-21T12:00:00.000Z' };
  assert.equal(outLive(out, new Date('2026-12-21T11:00:00Z')), true);
  assert.equal(outLive(out, new Date('2026-12-21T13:00:00Z')), false);
});
