// Safe places: time slots (several per place, overlaps allowed), "We're out" places and car trips.
// The server makes the same decisions (server/api/Care/LocationEndpoints.cs); this copy is for
// what the family sees on screen.

import { WEEK_DAYS } from './care';
import { minutesOf, showTime } from './parser';

export interface Slot { from: string; to: string; days: string }
export interface PlaceLike {
  id: string; name: string; radius_m: number;
  hours_from: string | null; hours_to: string | null; days: string | null;
  slots?: string | null; kind?: string | null; until?: string | null; drive_min?: number | null;
}

const KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const WEEKDAYS = 'mon,tue,wed,thu,fri';

/** Time text from the database ("2026-12-19 10:00:00Z" or ISO) as a Date. */
export function when(text: string | null | undefined): Date | null {
  if (!text) return null;
  const d = new Date(text.includes('T') ? text : text.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function slotsOf(p: PlaceLike): Slot[] {
  if (p.slots) {
    try {
      const list = JSON.parse(p.slots) as Array<Partial<Slot>>;
      if (Array.isArray(list)) return list.filter((s) => s.from && s.to).map((s) => ({ from: s.from!, to: s.to!, days: s.days ?? '' }));
    } catch { /* fall back */ }
  }
  return p.hours_from && p.hours_to ? [{ from: p.hours_from, to: p.hours_to, days: p.days ?? '' }] : [];
}

/** The first slot also goes in hours_from/hours_to/days, so an older app version still works. */
export function slotColumns(slots: Slot[]) {
  if (!slots.length) return { slots: null, hours_from: null, hours_to: null, days: null };
  return { slots: JSON.stringify(slots), hours_from: slots[0].from, hours_to: slots[0].to, days: slots[0].days || null };
}

export function daysText(days: string) {
  const d = days.split(',').filter(Boolean);
  if (!d.length || d.length === 7) return 'every day';
  if (d.join(',') === WEEKDAYS) return 'Mon to Fri';
  if (d.join(',') === 'sat,sun') return 'weekends';
  return WEEK_DAYS.filter(([k]) => d.includes(k)).map(([, l]) => l).join(', ');
}

export const slotText = (s: Slot) => `${showTime(minutesOf(s.from))} to ${showTime(minutesOf(s.to))}, ${daysText(s.days)}`;

function inSlot(s: Slot, at: Date) {
  const f = minutesOf(s.from); const t = minutesOf(s.to);
  const now = at.getHours() * 60 + at.getMinutes();
  const dayOk = (d: Date) => !s.days || s.days.split(',').includes(KEYS[d.getDay()]);
  if (f <= t) return dayOk(at) && now >= f && now <= t;
  const yesterday = new Date(at.getTime() - 86400000);
  return (now >= f && dayOk(at)) || (now <= t && dayOk(yesterday));
}

export const isOut = (p: PlaceLike) => p.kind === 'out';
export const outLive = (p: PlaceLike, at: Date) => isOut(p) && (!p.until || (when(p.until)?.getTime() ?? 0) > at.getTime());

/** Is the place watched at this moment? (No slots = any time.) */
export function watched(p: PlaceLike, at: Date) {
  if (isOut(p)) return outLive(p, at);
  const s = slotsOf(p);
  return !s.length || s.some((x) => inSlot(x, at));
}

/** Pairs of usual places whose times overlap at least once in the week: shown as travel time. */
export function overlaps(places: PlaceLike[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const usual = places.filter((p) => !isOut(p) && slotsOf(p).length);
  const base = new Date(2026, 0, 4); // a Sunday
  for (let i = 0; i < usual.length; i++)
    for (let j = i + 1; j < usual.length; j++) {
      for (let m = 0; m < 7 * 24 * 60; m += 15) {
        const at = new Date(base.getTime() + m * 60000);
        if (watched(usual[i], at) && watched(usual[j], at)) { out.push([usual[i].name, usual[j].name]); break; }
      }
    }
  return out;
}

export function hoursText(p: PlaceLike) {
  if (isOut(p)) { const u = when(p.until); return u ? `Until ${showTime(u.getHours() * 60 + u.getMinutes())}` : 'Until we end it'; }
  const s = slotsOf(p);
  return s.length ? s.map(slotText).join(' · ') : 'Any time';
}
