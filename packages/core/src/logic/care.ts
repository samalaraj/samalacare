// Plain rules for phase 2: caregiver shifts and summaries, rewards, the child's day story.
// No network and no AI: these always work and always give the same answer.

import { clock, Ev, isToday, parseJson, RoutineItem, startOfToday } from './day';
import { minutesOf, showTime } from './parser';
import { asChild, ChildWords } from './child';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const WEEK_DAYS: Array<[string, string]> = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];

export interface Shift { shift_start: string | null; shift_end: string | null; shift_days: string | null }

/** Same rule as the server: from 2 hours before the shift until 1 hour after. No hours = always. */
export function inShiftWindow(s: Shift | null, now: Date = new Date()) {
  if (!s?.shift_start || !s.shift_end) return true;
  const start = minutesOf(s.shift_start);
  const end = minutesOf(s.shift_end);
  const days = (s.shift_days || DAY_KEYS.join(',')).split(',');
  for (const back of [0, 1]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    if (!days.includes(DAY_KEYS[day.getDay()])) continue;
    const from = day.getTime() + (start - 120) * 60000;
    const to = day.getTime() + (end + (end <= start ? 1440 : 0) + 60) * 60000;
    if (now.getTime() >= from && now.getTime() <= to) return true;
  }
  return false;
}

export function shiftText(s: Shift | null) {
  if (!s?.shift_start || !s.shift_end) return 'Any time';
  const days = (s.shift_days || '').split(',').filter(Boolean);
  const dayText = days.length === 7 || days.length === 0 ? 'Every day'
    : days.join(',') === 'mon,tue,wed,thu,fri' ? 'Mon to Fri'
    : days.join(',') === 'mon,tue,wed,thu,fri,sat' ? 'Mon to Sat'
    : WEEK_DAYS.filter(([k]) => days.includes(k)).map(([, l]) => l).join(', ');
  return `${dayText}, ${showTime(minutesOf(s.shift_start))} to ${showTime(minutesOf(s.shift_end))}`;
}

/** The caregiver's own events since they started today's shift. */
export function myShift(events: Ev[], personId: string, now: Date = new Date()) {
  const mine = events.filter((e) => e.by_person_id === personId && isToday(e.at, now));
  const start = mine.filter((e) => e.kind === 'shift_start').sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))[0] ?? null;
  const ended = mine.some((e) => e.kind === 'shift_summary' && start && (e.at ?? '') >= (start.at ?? ''));
  return { start, ended, mine };
}

/** A plain first draft of the end-of-shift summary, from what the caregiver logged. */
export function draftSummary(mine: Ev[], ramName: string, startAt: string | null, now: Date = new Date()) {
  const inShift = mine.filter((e) => !startAt || (e.at ?? '') >= startAt).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const lines: string[] = [];
  lines.push(`Shift ${startAt ? clock(startAt) : ''} to ${clock(now.toISOString())}.`.replace('Shift  to', 'Shift until'));
  const done = inShift.filter((e) => e.kind === 'routine_done');
  if (done.length) lines.push(`Done: ${done.map((e) => `${e.text ?? 'routine'} (${clock(e.at)})`).join(', ')}.`);
  const stars = inShift.filter((e) => e.kind === 'star').length;
  if (stars) lines.push(`${ramName} earned ${stars} star${stars === 1 ? '' : 's'}.`);
  const hard = inShift.filter((e) => e.kind === 'hard_moment');
  for (const h of hard) lines.push(`Hard moment at ${clock(h.at)}: ${h.text ?? ''}`.trim());
  const sos = inShift.filter((e) => e.kind === 'sos_close');
  for (const s of sos) lines.push(`SOS: ${s.text ?? 'calm again'}.`);
  const notes = inShift.filter((e) => e.kind === 'log' || e.kind === 'note');
  for (const n of notes) lines.push(`${clock(n.at)}: ${n.text ?? ''}`);
  if (lines.length === 1) lines.push(`A calm shift. Nothing special to report about ${ramName}.`);
  return lines.join('\n');
}

export interface RewardRow { id: string; name: string; stars: number; daily: number | null; icon?: string | null }

/** Monday 00:00 of this week. */
export const startOfWeek = (now: Date = new Date()) => {
  const d = startOfToday(now);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

/** For each reward: stars so far in its period, whether it is earned, and whether a parent gave it. */
export function rewardStatus(rewards: RewardRow[], events: Ev[], now: Date = new Date()) {
  return rewards.map((r) => {
    const from = (r.daily ?? 1) === 1 ? startOfToday(now) : startOfWeek(now);
    const inPeriod = (e: Ev) => !!e.at && new Date(e.at) >= from && new Date(e.at) <= now;
    const stars = events.filter((e) => e.kind === 'star' && inPeriod(e)).length;
    const given = events.some((e) => e.kind === 'reward_given' && e.ref_id === r.id && inPeriod(e));
    return { ...r, period: (r.daily ?? 1) === 1 ? 'today' : 'this week', have: stars, earned: stars >= r.stars, given };
  });
}

// ---------- The child's story questions ----------

export interface StoryQuestion { key: string; question: string; answers: Array<{ label: string; icon?: string }> }

/** The questions the child is asked today, in order. Never more than three answers a day. */
export function storyQuestions(input: { now: Date; doneToday: Array<{ label: string; icon: string }>; people: string[] }): StoryQuestion[] {
  const h = input.now.getHours();
  const feel: StoryQuestion = { key: 'feel', question: 'How are you feeling?', answers: [{ label: 'Good', icon: '😊' }, { label: 'Okay', icon: '😐' }, { label: 'Not good', icon: '😟' }] };
  if (h < 15) return [feel];
  const did: StoryQuestion = {
    key: 'did', question: 'What did you do today?',
    answers: [...input.doneToday.slice(0, 5).map((d) => ({ label: d.label, icon: d.icon })), { label: 'Something else', icon: '✨' }],
  };
  const who: StoryQuestion = { key: 'who', question: 'Who did you see today?', answers: [...input.people.slice(0, 5).map((p) => ({ label: p, icon: '🙂' })), { label: 'No one', icon: '🏠' }] };
  const best: StoryQuestion = { key: 'day', question: 'How was your day?', answers: [{ label: 'Good', icon: '😊' }, { label: 'Okay', icon: '😐' }, { label: 'Hard', icon: '😟' }] };
  return input.doneToday.length ? [did, who, best] : [who, best, feel];
}

/** "My day" story, in the child's own voice, from their day and their answers. Read aloud on their phone. */
export function dayStory(input: { ramName: string; done: Array<{ label: string; at: string | null }>; answers: Array<{ key: string; answer: string }>; stars: number }) {
  const out: string[] = [`This is ${input.ramName}'s day.`];
  const did = [...input.done].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  if (did.length) {
    out.push(`Today I did ${did.length} thing${did.length === 1 ? '' : 's'}.`);
    did.slice(0, 6).forEach((d, i) => out.push(`${i === 0 ? 'First' : i === did.length - 1 ? 'Then' : 'Next'} I did ${d.label.toLowerCase()}.`));
  }
  const ans = (k: string) => input.answers.find((a) => a.key === k)?.answer;
  const who = ans('who');
  if (who && who !== 'No one') out.push(`I saw ${who}.`);
  const what = ans('did');
  if (what && what !== 'Something else') out.push(`I liked ${what.toLowerCase()}.`);
  if (input.stars) out.push(`I got ${input.stars} star${input.stars === 1 ? '' : 's'}.`);
  const day = ans('day') ?? ans('feel');
  if (day) out.push(day === 'Good' ? 'It was a good day.' : day === 'Okay' ? 'It was an okay day.' : 'Some of today was hard. That is okay.');
  out.push('Tomorrow is a new day.');
  return out;
}

/** What the answers were, from ram_says events today. */
export function storyAnswers(events: Ev[], now: Date = new Date()) {
  return events
    .filter((e) => e.kind === 'ram_says' && e.by_role === 'ram' && isToday(e.at, now))
    .map((e) => ({ key: parseJson<{ key?: string }>(e.data, {}).key ?? 'feel', answer: e.text ?? '' }));
}

export const SESSION_TYPES = ['Speech', 'Occupational', 'Behaviour (ABA)', 'Special education', 'Music', 'Sport', 'Other'];
export const SCORE_LABELS = ['Not yet', 'Starting', 'With help', 'Mostly', 'Independent'];

export interface SessionData { type: string; goals: Array<{ goal: string; score: number }>; worked?: string; home?: string; place?: string }

export function sessionText(d: SessionData) {
  const g = d.goals.filter((x) => x.goal.trim());
  return `${d.type} session${g.length ? `: ${g.map((x) => `${x.goal} (${SCORE_LABELS[x.score - 1] ?? x.score})`).join('; ')}` : ''}`;
}

export const routineIcon = (items: RoutineItem[], id: string | null) => items.find((i) => i.id === id)?.icon ?? 'star';

/** Weekly good news: plain, kind counts from this week compared with last week. Never a long report. */
export function weekNews(events: Ev[], child: ChildWords | string, now: Date = new Date()) {
  const c = asChild(child);
  const ramName = c.name;
  const day = 86400000;
  const t = now.getTime();
  const inRange = (e: Ev, from: number, to: number) => !!e.at && new Date(e.at).getTime() >= from && new Date(e.at).getTime() < to;
  const thisWeek = events.filter((e) => inRange(e, t - 7 * day, t + 1));
  const lastWeek = events.filter((e) => inRange(e, t - 14 * day, t - 7 * day));
  const count = (list: Ev[], k: string) => list.filter((e) => e.kind === k).length;
  const lines: string[] = [];
  const stars = count(thisWeek, 'star');
  const starsBefore = count(lastWeek, 'star');
  if (stars) lines.push(`${ramName} earned ${stars} star${stars === 1 ? '' : 's'}${starsBefore && stars > starsBefore ? `, ${stars - starsBefore} more than last week` : ''}.`);
  const days = new Set(thisWeek.filter((e) => e.kind === 'routine_done').map((e) => new Date(e.at!).toDateString())).size;
  if (days) lines.push(`${c.His} routine was followed on ${days} of 7 days.`);
  const hard = count(thisWeek, 'hard_moment') + count(thisWeek, 'sos_open');
  const hardBefore = count(lastWeek, 'hard_moment') + count(lastWeek, 'sos_open');
  if (hard === 0 && thisWeek.length > 5) lines.push('No hard moments were logged.');
  else if (hardBefore > hard) lines.push(`Fewer hard moments than last week (${hard}, down from ${hardBefore}).`);
  const before = new Set(events.filter((e) => e.kind === 'routine_done' && !inRange(e, t - 7 * day, t + 1)).map((e) => e.text));
  const firsts = [...new Set(thisWeek.filter((e) => e.kind === 'routine_done' && e.text && !before.has(e.text)).map((e) => e.text!))].slice(0, 2);
  if (firsts.length && before.size) lines.push(`New this week: ${firsts.join(', ').toLowerCase()}.`);
  const good = thisWeek.filter((e) => e.kind === 'ram_says' && e.by_role === 'ram' && e.text === 'Good').length;
  if (good) lines.push(`${ramName} said "Good" ${good} time${good === 1 ? '' : 's'}.`);
  const sessions = count(thisWeek, 'session');
  if (sessions) lines.push(`${sessions} therapy or class session${sessions === 1 ? '' : 's'}.`);
  return lines;
}
