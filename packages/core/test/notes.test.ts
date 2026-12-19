import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ev, todaysNotes } from '../src/logic/day';

const now = new Date(2026, 11, 15, 20, 0);
const iso = (h: number, m = 0, day = 15) => new Date(2026, 11, day, h, m).toISOString();
const ev = (id: string, kind: string, at: string, extra: Partial<Ev> = {}): Ev => ({ id, kind, at, text: null, data: null, ref_id: null, by_name: 'Raj', by_role: 'owner', by_person_id: 'p1', ...extra });

test("today's notes: a Talk save shows the words with what they were sorted into, newest first", () => {
  const said = 'He had idli at 8 and was upset at 11';
  const events = [
    ev('s1', 'said', iso(19, 30), { text: said }),
    ev('a', 'log', iso(8), { text: 'Breakfast: idli', data: JSON.stringify({ said }) }),
    ev('b', 'hard_moment', iso(11), { text: 'Upset', data: JSON.stringify({ said }) }),
    ev('c', 'routine_done', iso(13), { text: 'Lunch', by_name: 'Lakshmi', by_person_id: 'p2' }),
    ev('d', 'star', iso(13)),
    ev('old', 'log', iso(9, 0, 14), { text: 'Yesterday' }),
    // A note from a server copy: the time comes back with 6 digits after the seconds.
    ev('e', 'log', '2026-12-15T14:00:00.000000Z', { text: 'From the server' }),
  ];
  const blocks = todaysNotes(events, now);
  assert.deepEqual(blocks.map((b) => b.id), ['s1', 'e', 'c']);
  assert.equal(blocks[0].words, said);
  assert.deepEqual(blocks[0].items.map((e) => e.id), ['a', 'b']);
  assert.equal(blocks[2].by, 'Lakshmi');
});

test("today's notes: new entries link to the words by id, without a copy of the words", () => {
  const blocks = todaysNotes([
    ev('t1', 'said', iso(18), { text: 'He said bye to the bus driver' }),
    ev('y', 'ram_says', iso(17), { text: 'bye', data: JSON.stringify({ talk: 't1', source: 'typed' }) }),
  ], now);
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].items.map((e) => e.id), ['y']);
});

test("today's notes: words from another person are not merged", () => {
  const said = 'Walk in the park';
  const blocks = todaysNotes([
    ev('s1', 'said', iso(18), { text: said }),
    ev('x', 'log', iso(17), { text: 'Walk', data: JSON.stringify({ said }), by_person_id: 'p2', by_name: 'Mum' }),
  ], now);
  assert.equal(blocks.length, 2);
});

test("today's notes: a wake-up from last night stays with the words it came from (0.8.2)", () => {
  const blocks = todaysNotes([
    ev('t1', 'said', iso(9), { text: 'He woke up at 11 pm in the night and slept till 8:30' }),
    ev('n', 'log', iso(23, 0, 14), { text: 'Woke up in the night', data: JSON.stringify({ talk: 't1', source: 'reader' }) }),
    ev('w', 'routine_done', iso(8, 30), { text: 'Wake up', data: JSON.stringify({ talk: 't1', source: 'reader' }) }),
  ], now);
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].items.map((e) => e.id), ['n', 'w']);
});
