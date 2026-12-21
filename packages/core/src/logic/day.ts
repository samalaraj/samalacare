// Plain rules that build the child's day, their stars and the parent's "needs you" list from local data.
// No network and no AI: these always work, and always give the same answer.

import { minutesOf } from './parser';
import { ChildWords, childWords } from './child';

export interface RoutineItem { id: string; time_hm: string | null; label: string | null; icon: string | null; earns_star: number | null; days: string | null; active: number | null }
export interface Ev { id: string; kind: string | null; at: string | null; text: string | null; data: string | null; ref_id: string | null; by_name: string | null; by_role: string | null; by_person_id: string | null; to_person_id?: string | null }

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const localMinutes = (d: Date = new Date()) => d.getHours() * 60 + d.getMinutes();

export const startOfToday = (d: Date = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const isToday = (iso: string | null | undefined, now: Date = new Date()) => {
  if (!iso) return false;
  const t = new Date(iso);
  return t >= startOfToday(now) && t < new Date(startOfToday(now).getTime() + 86400000);
};

/** An ISO time for "today at this many minutes after midnight". */
export const todayAt = (minutes: number, now: Date = new Date()) => {
  const d = startOfToday(now);
  d.setMinutes(minutes);
  return d.toISOString();
};

export function todaysRoutine(items: RoutineItem[], now: Date = new Date()) {
  const key = DAY_KEYS[now.getDay()];
  return items
    .filter((i) => (i.active ?? 1) === 1 && (i.days ?? key).includes(key))
    .sort((a, b) => minutesOf(a.time_hm) - minutesOf(b.time_hm));
}

export function doneToday(events: Ev[], now: Date = new Date()) {
  const done = new Set<string>();
  for (const e of events) if (e.kind === 'routine_done' && e.ref_id && isToday(e.at, now)) done.add(e.ref_id);
  return done;
}

/** What Ram is doing now, and what comes next. "Now" is the latest item that has started and isn't done. */
export function nowAndNext(items: RoutineItem[], events: Ev[], now: Date = new Date()) {
  const list = todaysRoutine(items, now);
  const done = doneToday(events, now);
  const m = localMinutes(now);
  const started = list.filter((i) => minutesOf(i.time_hm) <= m);
  const upcoming = list.filter((i) => minutesOf(i.time_hm) > m);
  const current = [...started].reverse().find((i) => !done.has(i.id)) ?? null;
  // Only offer an old item as "now" if it started in the last 3 hours.
  const nowItem = current && m - minutesOf(current.time_hm) <= 180 ? current : null;
  const next = upcoming.find((i) => !done.has(i.id)) ?? null;
  return { now: nowItem, next, list, done };
}

export function starsToday(events: Ev[], now: Date = new Date()) {
  return events.filter((e) => e.kind === 'star' && isToday(e.at, now)).length;
}

export function starsTotal(events: Ev[]) {
  return events.filter((e) => e.kind === 'star').length;
}

/** The open SOS, if any: opened in the last 3 hours and not closed yet. */
export function openSos(events: Ev[], now: Date = new Date()) {
  const closed = new Set(events.filter((e) => e.kind === 'sos_close').map((e) => e.ref_id));
  return (
    events
      .filter((e) => e.kind === 'sos_open' && !closed.has(e.id) && e.at && now.getTime() - new Date(e.at).getTime() < 3 * 3600000)
      .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))[0] ?? null
  );
}

export const parseJson = <T,>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
};

export interface NeedItem { key: string; title: string; detail: string; action: string; priority: number }

/** At most three things that need a parent, most important first. Urgent things come as alerts instead. */
export function needsYou(input: {
  events: Ev[];
  hasBackupEmail: boolean;
  backupSkippedAt: string | null;
  ramConsent: string | null;
  ramPhoneSetUp: boolean;
  familyCount: number;
  hasHelpCard?: boolean;
  /** The child's own name and pronouns. Every text below uses them, never a fixed name. */
  child?: ChildWords;
  now?: Date;
}): NeedItem[] {
  const now = input.now ?? new Date();
  const c = input.child ?? childWords(null);
  const { name, he, his, His, is } = c;
  const items: NeedItem[] = [];
  const sos = openSos(input.events, now);
  if (sos) items.push({ key: 'sos', title: 'SOS still open', detail: `Opened by ${sos.by_name ?? 'someone'}. Close it when ${name} ${is} calm.`, action: 'Open', priority: 0 });
  const help = input.events.find((e) => e.kind === 'ram_help' && e.at && now.getTime() - new Date(e.at).getTime() < 3600000);
  if (help) items.push({ key: 'help', title: `${name} asked for help`, detail: `${c.He} pressed "I need help" on ${his} phone.`, action: 'See', priority: 1 });
  const left = input.events.find((e) => (e.kind === 'fence_exit' || e.kind === 'trip_late') && e.at && now.getTime() - new Date(e.at).getTime() < 2 * 3600000);
  if (left) items.push({ key: 'fence', title: left.text ?? `${name}'s phone left a safe place`, detail: `At ${clock(left.at)}. Tap to see where ${his} phone is now.`, action: 'See', priority: 0.5 });
  const doneConflicts = new Set(input.events.filter((e) => e.kind === 'plan_conflict_done').map((e) => e.ref_id));
  const conflict = input.events.find((e) => e.kind === 'plan_conflict' && !doneConflicts.has(e.id));
  if (conflict) items.push({ key: 'plan_conflict', title: 'Two versions of the calm plan', detail: `${conflict.by_name ?? 'Someone'} changed it with no internet while it was also changed on another phone. Pick the one to keep.`, action: 'Pick', priority: 0.8 });
  const weekAgo = now.getTime() - 7 * 86400000;
  if (!input.hasBackupEmail && input.backupSkippedAt && new Date(input.backupSkippedAt).getTime() < weekAgo)
    items.push({ key: 'backup', title: 'Add a backup email', detail: 'Keeps your account safe if you lose your phone.', action: 'Add', priority: 3 });
  if (input.ramConsent === 'later') items.push({ key: 'ram_consent', title: `Ask ${name}, with pictures`, detail: `${name} can say yes in ${his} own way.`, action: 'Start', priority: 4 });
  if (!input.ramPhoneSetUp) items.push({ key: 'ram_phone', title: `Set up ${name}'s phone`, detail: `${His} own calm screen with now, next and stars.`, action: 'Set up', priority: 5 });
  if (input.hasHelpCard === false) items.push({ key: 'help_card', title: `Make ${name}'s help card`, detail: `For strangers if ${he} ${is} upset or alone. Goes on ${his} lock screen.`, action: 'Make', priority: 5.5 });
  if (input.familyCount === 0) items.push({ key: 'family', title: 'Add your co-parent', detail: 'They get their own sign-in and SOS alerts.', action: 'Add', priority: 6 });
  return items.sort((a, b) => a.priority - b.priority).slice(0, 3);
}

export function greeting(now: Date = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function ago(iso: string | null | undefined, now: Date = new Date()) {
  if (!iso) return '';
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(iso).toLocaleDateString();
}

export function clock(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** One thing noted today: what someone said (in their own words) and what it was sorted into. */
export interface NoteBlock { id: string; at: string; by: string | null; words: string | null; items: Ev[] }

const NOTE_KINDS = new Set(['ram_doing', 'log', 'note', 'hard_moment', 'ram_says', 'routine_done', 'sos_open', 'sos_close', 'ram_help', 'shift_summary', 'session', 'fence_exit', 'trip_late', 'reward_given', 'calm_open']);

/**
 * Today's notes for the home screen, newest first. A Talk save stores the person's words (a "said"
 * entry) plus the entries it was sorted into; those are shown together as one block.
 */
export function todaysNotes(events: Ev[], now: Date = new Date()): NoteBlock[] {
  const today = events.filter((e) => isToday(e.at, now));
  const used = new Set<string>();
  const blocks: NoteBlock[] = [];
  for (const s of today.filter((e) => e.kind === 'said')) {
    const words = (s.text ?? '').trim();
    // Linked entries can be from last night ("woke up at 11 pm"), so look beyond today for them.
    const items = events.filter((e) => {
      if (e.kind === 'said' || used.has(e.id) || e.by_person_id !== s.by_person_id) return false;
      const d = parseJson<{ talk?: string; said?: string }>(e.data, {});
      // New entries point to the words by id; older ones carried a copy of the words.
      return d.talk ? d.talk === s.id : isToday(e.at, now) && words !== '' && (d.said ?? '').trim() === words;
    });
    items.forEach((e) => used.add(e.id));
    used.add(s.id);
    blocks.push({ id: s.id, at: s.at!, by: s.by_name, words, items: items.sort((a, b) => ms(a.at) - ms(b.at)) });
  }
  for (const e of today) {
    if (used.has(e.id) || !NOTE_KINDS.has(e.kind ?? '')) continue;
    blocks.push({ id: e.id, at: e.at!, by: e.by_name, words: null, items: [e] });
  }
  return blocks.sort((a, b) => ms(b.at) - ms(a.at));
}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);
