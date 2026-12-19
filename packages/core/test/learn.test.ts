import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learn, orderChoices } from '../src/logic/learn';

const now = new Date(2026, 11, 19, 20, 0); // a Saturday evening
const wake = { id: 'w', time_hm: '06:30', label: 'Wake up', icon: 'wake', earns_star: 1, days: 'mon,tue,wed,thu,fri', active: 1 };
const ev = (kind: string, d: Date, extra: Record<string, unknown> = {}) => ({ id: Math.random().toString(36), kind, at: d.toISOString(), text: null, data: null, ref_id: null, by_name: null, by_role: null, by_person_id: null, ...extra });

function days(n: number, fn: (d: Date, i: number) => void) {
  for (let i = 1; i <= n; i++) fn(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), i);
}

test('suggests a steady later wake-up, a weekend nap and the calm step that helps most', () => {
  const events: ReturnType<typeof ev>[] = [];
  days(27, (d, i) => {
    const wd = d.getDay() >= 1 && d.getDay() <= 5;
    if (wd) events.push(ev('routine_done', new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7, 15 + (i % 3) * 5), { ref_id: 'w' }));
    else events.push(ev('ram_doing', new Date(d.getFullYear(), d.getMonth(), d.getDate(), 14, 0), { text: 'Going to sleep' }));
    if (i % 3 === 0) {
      events.push(ev('hard_moment', new Date(d.getFullYear(), d.getMonth(), d.getDate(), 16, 40), { data: JSON.stringify({ started: ['Bus was late'] }) }));
      events.push(ev('sos_close', new Date(d.getFullYear(), d.getMonth(), d.getDate(), 17, 0), { data: JSON.stringify({ helped: ['Ear defenders'] }) }));
    }
    if (i <= 6 && i % 2 === 0) events.push(ev('ram_doing', new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 2, 10), { text: 'Woke up' }));
  });
  const l = learn({ events, routine: [wake], calmSteps: [{ title: 'Stay calm yourself', detail: '' }, { title: 'Ear defenders', detail: '' }], ram: 'Ram', now });
  assert.equal(l.suggestions[0].kind, 'time');
  assert.match(l.suggestions[0].title, /7:20 AM on school days, not 6:30 AM/);
  assert.ok(l.suggestions.some((s) => s.kind === 'nap' && /weekend/.test(s.title)));
  assert.ok(l.suggestions.some((s) => s.kind === 'calm' && s.step === 'Ear defenders'));
  assert.equal(l.nights.week, 3);
  assert.equal(l.hard?.trigger?.[0], 'Bus was late');
  assert.ok((l.hard?.from ?? 0) <= 16 * 60 + 40 && (l.hard?.to ?? 0) > 16 * 60 + 40);
});

test('free-time choices he picks most come first', () => {
  assert.deepEqual(orderChoices(['audio', 'photo'], { photo: 5, audio: 2 }), ['photo', 'audio']);
  assert.deepEqual(orderChoices(['audio', 'photo'], {}), ['audio', 'photo']);
});
