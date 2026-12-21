// The monthly lift: plain counts for each calendar month, a gentle comparison with the
// month before, and "what's working / what isn't" drawn only from the family's own entries.
// Counted on the device. No AI, so the same entries always give the same words.

import { Ev, parseJson } from './day';
import { asChild, ChildWords } from './child';

export interface MonthStats {
  key: string;            // "2026-11"
  label: string;          // "November 2026"
  days: number;           // days of the month covered so far
  partial: boolean;       // the month is still going on
  loggedDays: number;     // days with anything logged
  stars: number;
  routineDays: number;    // days with at least one routine item done
  hard: number;           // hard moments + SOS (one SOS with its hard moment counts once)
  sos: number;
  calmMinutes: number | null; // average minutes to calm after SOS
  calmDays: number;       // logged days with no hard moment and no SOS
  nights: number;         // night wakings (10 PM to 5 AM) logged
  sessions: number;
  helped: Array<[string, number]>;   // calm steps that helped, most first
  triggers: Array<[string, number]>; // what started hard moments, most first
  hardHours: Array<[number, number]>; // hour of day -> hard moments
  goals: Array<{ goal: string; first: number; last: number }>;
  feelGood: number; feelTotal: number;
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const count = <T,>(list: T[]) => { const m = new Map<T, number>(); for (const x of list) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); };

export function monthStats(events: Ev[], year: number, month: number, now: Date = new Date()): MonthStats {
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 1);
  const inMonth = events.filter((e) => { if (!e.at) return false; const t = new Date(e.at); return t >= start && t < end; });
  const dayOf = (e: Ev) => new Date(e.at!).toDateString();
  const days = Math.max(0, Math.min(Math.ceil((Math.min(end.getTime(), now.getTime()) - start.getTime()) / 86400000), new Date(year, month + 1, 0).getDate()));
  const hardEv = inMonth.filter((e) => e.kind === 'hard_moment' || e.kind === 'sos_open');
  const sos = inMonth.filter((e) => e.kind === 'sos_open');
  const closes = inMonth.filter((e) => e.kind === 'sos_close').map((e) => parseJson<{ minutes?: number; helped?: string[]; started?: string[] }>(e.data, {}));
  const mins = closes.map((c) => c.minutes).filter((x): x is number => typeof x === 'number');
  const loggedDays = new Set(inMonth.map(dayOf));
  const hardDays = new Set(hardEv.map(dayOf));
  // An SOS right after a hard moment is the same moment: count it once.
  const hardMoments = inMonth.filter((e) => e.kind === 'hard_moment').length + sos.filter((s) => !inMonth.some((h) => h.kind === 'hard_moment' && Math.abs(new Date(h.at!).getTime() - new Date(s.at!).getTime()) < 15 * 60000)).length;
  const triggers = [
    ...closes.flatMap((c) => c.started ?? []),
    ...inMonth.filter((e) => e.kind === 'hard_moment').map((e) => parseJson<{ started?: string }>(e.data, {}).started).filter((x): x is string => !!x && x !== 'Not sure'),
  ];
  const nights = inMonth.filter((e) => e.kind === 'ram_doing' && e.text === 'Woke up' && (new Date(e.at!).getHours() >= 22 || new Date(e.at!).getHours() < 5)).length;
  const sessions = inMonth.filter((e) => e.kind === 'session');
  const goalScores = new Map<string, number[]>();
  for (const s of [...sessions].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')))
    for (const g of parseJson<{ goals?: Array<{ goal: string; score: number }> }>(s.data, {}).goals ?? []) goalScores.set(g.goal, [...(goalScores.get(g.goal) ?? []), g.score]);
  const feel = inMonth.filter((e) => e.kind === 'ram_says' && e.by_role === 'ram' && parseJson<{ key?: string }>(e.data, {}).key === 'feel');
  return {
    key: monthKey(start),
    label: start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    days,
    partial: days < new Date(year, month + 1, 0).getDate(),
    loggedDays: loggedDays.size,
    stars: inMonth.filter((e) => e.kind === 'star').length,
    routineDays: new Set(inMonth.filter((e) => e.kind === 'routine_done').map(dayOf)).size,
    hard: hardMoments,
    sos: sos.length,
    calmMinutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
    calmDays: [...loggedDays].filter((d) => !hardDays.has(d)).length,
    nights,
    sessions: sessions.length,
    helped: count(closes.flatMap((c) => c.helped ?? [])),
    triggers: count(triggers),
    hardHours: count(hardEv.map((e) => new Date(e.at!).getHours())),
    goals: [...goalScores.entries()].map(([goal, s]) => ({ goal, first: s[0], last: s[s.length - 1] })),
    feelGood: feel.filter((e) => e.text === 'Good').length,
    feelTotal: feel.length,
  };
}

/** The last n months, newest first. */
export function lastMonths(events: Ev[], n: number, now: Date = new Date()): MonthStats[] {
  const out: MonthStats[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(monthStats(events, d.getFullYear(), d.getMonth(), now));
  }
  return out;
}

/**
 * For a month still in progress, the month before scaled to the same number of days, so
 * "fewer" and "more" compare like with like.
 */
export function fairPrev(m: MonthStats, prev: MonthStats | null): MonthStats | null {
  if (!prev || !prev.days || !m.partial || m.days >= prev.days) return prev;
  const f = m.days / prev.days;
  const r = (x: number) => Math.round(x * f);
  return { ...prev, label: `${prev.label.split(' ')[0]} (same days)`, days: m.days, loggedDays: r(prev.loggedDays), stars: r(prev.stars), routineDays: r(prev.routineDays), hard: r(prev.hard), sos: r(prev.sos), calmDays: r(prev.calmDays), nights: r(prev.nights), sessions: r(prev.sessions) };
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const hourWords = (h: number) => {
  const f = (x: number) => (x === 0 ? '12 AM' : x < 12 ? `${x} AM` : x === 12 ? '12 PM' : `${x - 12} PM`);
  return `${f(h)} and ${f((h + 2) % 24)}`;
};

/** "What's working" and "what isn't", in plain words, for one month compared with the one before. */
export function monthStory(m: MonthStats, prevFull: MonthStats | null, child: ChildWords | string) {
  const c = asChild(child);
  const ram = c.name;
  const prev = fairPrev(m, prevFull);
  const working: string[] = [];
  const notYet: string[] = [];
  if (m.loggedDays === 0) return { headline: `Nothing logged in ${m.label} yet.`, working, notYet };
  const calmShare = pct(m.calmDays, m.loggedDays);
  const headline = prev && prev.loggedDays
    ? (m.hard < prev.hard
      ? `A calmer month: ${m.calmDays} calm days, and ${prev.hard - m.hard} fewer hard moments than ${prev.label.split(' ')[0]}${m.partial ? ' by this point' : ''}.`
      : m.stars > prev.stars
        ? `${ram} earned ${m.stars} stars, ${m.stars - prev.stars} more than ${prev.label.split(' ')[0]}${m.partial ? ' by this point' : ''}.`
        : `${m.calmDays} calm days out of ${m.loggedDays} logged.`)
    : `${m.calmDays} calm days out of ${m.loggedDays} logged (${calmShare}%).`;

  if (m.helped[0]) working.push(`"${m.helped[0][0]}" helped most in hard moments (${m.helped[0][1]} time${m.helped[0][1] === 1 ? '' : 's'}).`);
  if (prev?.calmMinutes && m.calmMinutes && m.calmMinutes < prev.calmMinutes) working.push(`Calm again faster after SOS: about ${m.calmMinutes} minutes, down from ${prev.calmMinutes}.`);
  const better = m.goals.filter((g) => g.last > g.first);
  if (better.length) working.push(`Therapy goals moving forward: ${better.slice(0, 2).map((g) => g.goal.toLowerCase()).join(', ')}.`);
  if (prev && m.routineDays / Math.max(1, m.days) > prev.routineDays / Math.max(1, prev.days) + 0.05) working.push(`${c.His} routine was followed on more days (${m.routineDays} of ${m.days}).`);
  if (m.feelTotal >= 5 && m.feelGood / m.feelTotal >= 0.5) working.push(`${ram} said "Good" ${m.feelGood} of ${m.feelTotal} times when asked how ${c.he} felt.`);
  if (prev && m.nights < prev.nights) working.push(`Fewer night wakings (${m.nights}, down from ${prev.nights}).`);

  const peak = m.hardHours.length ? [...m.hardHours].sort((a, b) => b[1] - a[1]) : [];
  if (peak.length && m.hard >= 3) {
    // The busiest two-hour window.
    let best = 0, bestH = 0;
    for (let h = 0; h < 24; h++) { const n = m.hardHours.filter(([x]) => x === h || x === (h + 1) % 24).reduce((a, [, c]) => a + c, 0); if (n > best) { best = n; bestH = h; } }
    if (best >= 2) notYet.push(`${best} of ${m.hard} hard moments were between ${hourWords(bestH)}.`);
  }
  if (m.triggers[0] && m.triggers[0][1] >= 2) notYet.push(`"${m.triggers[0][0]}" started hard moments most often (${m.triggers[0][1]} times).`);
  if (prev && m.hard > prev.hard) notYet.push(`More hard moments than ${prev.label.split(' ')[0]}${m.partial ? ' by this point' : ''} (${m.hard}, against ${prev.hard}).`);
  if (m.nights >= 4) notYet.push(`Woke at night ${m.nights} times.`);
  return { headline, working: working.slice(0, 4), notYet: notYet.slice(0, 3) };
}
