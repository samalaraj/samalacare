// "What we're learning": patterns in one child's own notes, worked out on this phone.
// Nothing is sent anywhere and nothing changes until a parent says yes. Every line says how many
// notes it comes from. Plain counting and medians: small, explainable, and right for one child.

import type { Ev, RoutineItem } from './day';
import type { CalmStep } from './parser';
import { hm, minutesOf, showTime } from './parser';
import { parseJson } from './day';
import { asChild, ChildWords } from './child';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_MS = 86400000;
export const LEARN_DAYS = 28;

const mins = (d: Date) => d.getHours() * 60 + d.getMinutes();
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const round5 = (m: number) => Math.round(m / 5) * 5;
const daysOf = (item: RoutineItem) => (item.days ?? '').split(',').filter(Boolean);
const isWeekdays = (d: string[]) => d.length === 5 && ['mon', 'tue', 'wed', 'thu', 'fri'].every((k) => d.includes(k));
const isWeekend = (d: string[]) => d.length === 2 && d.includes('sat') && d.includes('sun');
export const daysWord = (d: string[]) => (!d.length || d.length === 7 ? 'days' : isWeekdays(d) ? 'school days' : isWeekend(d) ? 'weekend days' : 'days');

export interface RealTime {
  item: RoutineItem;
  usual: number;          // minutes after midnight in the routine
  real: number;           // median of when it was really done
  from: number; to: number; // where most of the days fall
  samples: number;        // days it was noted
  steady: number;         // of those, days within 25 minutes of the median
  suggest: boolean;       // differs enough, steadily enough, to suggest a change
}

export interface Learning {
  days: number;
  realDay: RealTime[];
  nap: { at: number; days: string[]; seen: number; of: number } | null;
  nights: { week: number; perDay: number[]; dayLabels: string[]; around: number | null; month: number };
  hard: { total: number; inWindow: number; from: number; to: number; trigger: [string, number] | null } | null;
  helps: { step: string; helped: number; of: number; position: number } | null;
  suggestions: Suggestion[];
}

export type Suggestion =
  | { key: string; kind: 'time'; title: string; detail: string; action: string; itemId: string; to: string }
  | { key: string; kind: 'nap'; title: string; detail: string; action: string; at: string; days: string }
  | { key: string; kind: 'calm'; title: string; detail: string; action: string; step: string };

/** Hard moments and SOS a few minutes apart are one hard moment. */
function hardTimes(events: Ev[]) {
  const out: Date[] = [];
  const list = events.filter((e) => (e.kind === 'hard_moment' || e.kind === 'sos_open') && e.at).map((e) => new Date(e.at!)).sort((a, b) => a.getTime() - b.getTime());
  for (const t of list) if (!out.length || t.getTime() - out[out.length - 1].getTime() > 15 * 60000) out.push(t);
  return out;
}

export function learn(input: { events: Ev[]; routine: RoutineItem[]; calmSteps: CalmStep[]; ram: ChildWords | string; now?: Date }): Learning {
  const now = input.now ?? new Date();
  const since = now.getTime() - LEARN_DAYS * DAY_MS;
  const ev = input.events.filter((e) => e.at && new Date(e.at).getTime() >= since && new Date(e.at).getTime() <= now.getTime());
  const child = asChild(input.ram);
  const ram = child.name;
  const loggedDays = new Set(ev.map((e) => dayKey(new Date(e.at!)))).size;

  // ---- His real day: when each routine item is really done ----
  const items = input.routine.filter((r) => (r.active ?? 1) === 1 && r.time_hm);
  const realDay: RealTime[] = [];
  for (const item of items) {
    const byDay = new Map<string, number>();
    for (const e of ev) if (e.kind === 'routine_done' && e.ref_id === item.id) { const d = new Date(e.at!); if (!byDay.has(dayKey(d))) byDay.set(dayKey(d), mins(d)); }
    const xs = [...byDay.values()];
    if (xs.length < 4) continue;
    const usual = minutesOf(item.time_hm);
    const real = round5(median(xs));
    const sorted = [...xs].sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.15)]; const hi = sorted[Math.ceil(sorted.length * 0.85) - 1];
    const steady = xs.filter((x) => Math.abs(x - real) <= 25).length;
    realDay.push({ item, usual, real, from: round5(lo), to: round5(hi), samples: xs.length, steady, suggest: xs.length >= 6 && Math.abs(real - usual) >= 20 && steady / xs.length >= 0.7 });
  }
  realDay.sort((a, b) => Number(b.suggest) - Number(a.suggest) || Math.abs(b.real - b.usual) - Math.abs(a.real - a.usual));

  // ---- A nap that is not in his day ----
  let nap: Learning['nap'] = null;
  const hasRest = items.some((r) => /nap|rest|sleep/i.test(r.label ?? '') && minutesOf(r.time_hm) >= 660 && minutesOf(r.time_hm) <= 1080);
  if (!hasRest) {
    const naps = ev.filter((e) => e.kind === 'ram_doing' && /sleep|nap/i.test(e.text ?? '')).map((e) => new Date(e.at!)).filter((d) => mins(d) >= 660 && mins(d) <= 1080);
    for (const group of [['sat', 'sun'], ['mon', 'tue', 'wed', 'thu', 'fri']]) {
      const inGroup = naps.filter((d) => group.includes(DAY_KEYS[d.getDay()]));
      const seen = new Set(inGroup.map(dayKey)).size;
      let of = 0;
      for (let t = since; t <= now.getTime(); t += DAY_MS) if (group.includes(DAY_KEYS[new Date(t).getDay()])) of++;
      if (seen >= 3 && seen / Math.max(1, of) >= 0.4 && (!nap || seen / of > nap.seen / nap.of)) nap = { at: round5(median(inGroup.map(mins))), days: group, seen, of };
    }
  }

  // ---- Nights ----
  const isNight = (d: Date) => mins(d) >= 22 * 60 || mins(d) < 5 * 60;
  const wakings = ev.filter((e) => e.kind === 'ram_doing' && /woke/i.test(e.text ?? '') && isNight(new Date(e.at!))).map((e) => new Date(e.at!));
  const perDay: number[] = []; const dayLabels: string[] = [];
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // Night of day D = 22:00 on D to 05:00 on D+1; the last 7 nights, oldest first.
  for (let i = 7; i >= 1; i--) {
    const start = today0 - i * DAY_MS + 22 * 3600000; const end = start + 7 * 3600000;
    perDay.push(wakings.filter((d) => d.getTime() >= start && d.getTime() < end).length);
    dayLabels.push(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(start).getDay()]);
  }
  const week = perDay.reduce((a, b) => a + b, 0);
  const recent = wakings.filter((d) => d.getTime() >= today0 - 7 * DAY_MS);
  const nightMin = (d: Date) => (mins(d) < 12 * 60 ? mins(d) + 1440 : mins(d));
  const around = recent.length ? round5(median(recent.map(nightMin))) % 1440 : null;

  // ---- Hard moments: when, and what starts them ----
  let hard: Learning['hard'] = null;
  const hm2 = hardTimes(ev);
  if (hm2.length >= 3) {
    const last = hm2.slice(-10);
    let best = { from: 0, n: 0 };
    for (let f = 6 * 60; f <= 21 * 60; f += 30) { const n = last.filter((d) => mins(d) >= f && mins(d) < f + 120).length; if (n > best.n) best = { from: f, n }; }
    const triggers = new Map<string, number>();
    for (const e of ev) {
      if (e.kind !== 'hard_moment' && e.kind !== 'sos_close') continue;
      const started = parseJson<{ started?: string | string[] }>(e.data, {}).started;
      for (const t of started ? ([] as string[]).concat(started) : []) if (t) triggers.set(t, (triggers.get(t) ?? 0) + 1);
    }
    const top = [...triggers.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
    hard = { total: last.length, inWindow: best.n, from: best.from, to: best.from + 120, trigger: top && top[1] >= 2 ? top : null };
  }

  // ---- What helps most when he is upset ----
  let helps: Learning['helps'] = null;
  const closes = ev.filter((e) => e.kind === 'sos_close').map((e) => parseJson<{ helped?: string[] }>(e.data, {}).helped ?? []);
  if (closes.length >= 3) {
    const counts = new Map<string, number>();
    for (const c of closes) for (const s of new Set(c)) counts.set(s, (counts.get(s) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) helps = { step: top[0], helped: top[1], of: closes.length, position: input.calmSteps.findIndex((s) => s.title === top[0]) };
  }

  // ---- Suggestions, best first ----
  const suggestions: Suggestion[] = [];
  for (const r of realDay.filter((x) => x.suggest).slice(0, 3)) {
    const d = daysOf(r.item);
    suggestions.push({
      key: `time:${r.item.id}:${hm(r.real)}`, kind: 'time', itemId: r.item.id, to: hm(r.real),
      title: `${ram}'s ${(r.item.label ?? '').toLowerCase()} is really around ${showTime(r.real)} on ${daysWord(d)}, not ${showTime(r.usual)}.`,
      detail: `From ${r.steady} of the last ${r.samples} ${daysWord(d)} noted. Change ${child.his} usual day?`,
      action: `Change to ${showTime(r.real)}`,
    });
  }
  if (nap) suggestions.push({
    key: `nap:${nap.days.join(',')}:${hm(nap.at)}`, kind: 'nap', at: hm(nap.at), days: nap.days.join(','),
    title: `${ram} naps most ${isWeekend(nap.days) ? 'weekend days' : 'school days'}, around ${showTime(nap.at)}.`,
    detail: `Seen on ${nap.seen} of the last ${nap.of} ${isWeekend(nap.days) ? 'weekend days' : 'school days'}. It is not in ${child.his} day yet. Add it?`,
    action: 'Add nap',
  });
  if (helps && helps.position > 0 && helps.helped >= 3) suggestions.push({
    key: `calm:${helps.step}`, kind: 'calm', step: helps.step,
    title: `"${helps.step}" helped ${helps.helped} of ${helps.of} times, more than any other step.`,
    detail: `It is step ${helps.position + 1} of the calm plan now. Move it to step 1?`,
    action: 'Move to step 1',
  });

  return { days: loggedDays, realDay, nap, nights: { week, perDay, dayLabels, around, month: wakings.length }, hard, helps, suggestions };
}

/** Free-time choices on the child's phone, most picked first (counted on that phone only). */
export function orderChoices<T extends string>(choices: T[], counts: Record<string, number>): T[] {
  return [...choices].sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
}
