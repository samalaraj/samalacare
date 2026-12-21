// Care Passport: short lines about the child, each built by plain rules from the family's own entries,
// with the entries it came from (its sources). The family keeps, changes or removes each line.
// No cloud and no AI needed; works offline.

import { Ev, parseJson } from './day';
import { SCORE_LABELS, SessionData } from './care';
import { showTime } from './parser';
import { asChild, ChildWords, fill } from './child';

export interface PassportSuggestion { rule_key: string; section: string; text: string; sources: string[] }

const SECTION_TEXT: Array<[string, string]> = [
  ['calm', 'What helps when {he} {is} upset'],
  ['triggers', 'What can upset {him}'],
  ['day', '{His} day'],
  ['talk', 'How {he} communicate{s}'],
  ['learning', 'What {he} {is} working on'],
  ['loves', 'What {he} love{s}'],
];

/** The passport's sections, in the child's own pronouns. */
export function sections(child: ChildWords | string): Array<[string, string]> {
  const c = asChild(child);
  return SECTION_TEXT.map(([k, t]) => [k, fill(t, c)]);
}

const PLAIN = new Set(['good', 'okay', 'not good', 'hard', 'something else', 'no one']);

function top<T>(m: Map<string, T[]>, n: number) {
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, n);
}

export function passportSuggestions(events: Ev[], profile: { loves?: string | null; helps?: string | null; hard?: string | null } | null, child?: ChildWords | string): PassportSuggestion[] {
  const c = asChild(child);
  const out: PassportSuggestion[] = [];

  // What helped during SOS, and how long until calm.
  const closes = events.filter((e) => e.kind === 'sos_close');
  const helped = new Map<string, string[]>();
  const started = new Map<string, string[]>();
  const minutes: number[] = [];
  for (const e of closes) {
    const d = parseJson<{ helped?: string[]; started?: string[]; minutes?: number }>(e.data, {});
    for (const h of d.helped ?? []) helped.set(h, [...(helped.get(h) ?? []), e.id]);
    for (const s of d.started ?? []) if (s !== 'Not sure') started.set(s, [...(started.get(s) ?? []), e.id]);
    if (d.minutes) minutes.push(d.minutes);
  }
  for (const [step, ids] of top(helped, 2))
    out.push({ rule_key: `calm:${step}`, section: 'calm', text: `"${step}" helps (it helped ${ids.length} of ${closes.length} times).`, sources: ids });
  if (minutes.length >= 2) {
    const avg = Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length);
    out.push({ rule_key: 'calm:minutes', section: 'calm', text: `${c.He} ${c.is} usually calm again in about ${avg} minutes.`, sources: closes.map((e) => e.id) });
  }
  if (profile?.helps) out.push({ rule_key: 'calm:profile', section: 'calm', text: profile.helps, sources: [] });

  for (const [s, ids] of top(started, 3))
    out.push({ rule_key: `trigger:${s}`, section: 'triggers', text: `${s} (${ids.length} time${ids.length === 1 ? '' : 's'}).`, sources: ids });
  if (profile?.hard) out.push({ rule_key: 'trigger:profile', section: 'triggers', text: profile.hard, sources: [] });

  // His usual times, from what was done (at least 4 days).
  const done = events.filter((e) => e.kind === 'routine_done' && e.text && e.at);
  const byLabel = new Map<string, Ev[]>();
  for (const e of done) byLabel.set(e.text!, [...(byLabel.get(e.text!) ?? []), e]);
  const usual = [...byLabel.entries()].filter(([, list]) => new Set(list.map((e) => new Date(e.at!).toDateString())).size >= 4)
    .sort((a, b) => b[1].length - a[1].length).slice(0, 4);
  for (const [label, list] of usual) {
    const mins = list.map((e) => { const d = new Date(e.at!); return d.getHours() * 60 + d.getMinutes(); }).sort((a, b) => a - b);
    const median = mins[Math.floor(mins.length / 2)];
    const days = new Set(list.map((e) => new Date(e.at!).toDateString())).size;
    out.push({ rule_key: `day:${label}`, section: 'day', text: `${label}: usually around ${showTime(Math.round(median / 5) * 5)} (on ${days} days).`, sources: list.map((e) => e.id) });
  }

  // Words he uses.
  const words = new Map<string, string[]>();
  for (const e of events.filter((x) => x.kind === 'ram_says' && x.text)) {
    const w = e.text!.trim();
    if (PLAIN.has(w.toLowerCase()) || parseJson<{ key?: string }>(e.data, {}).key) continue;
    words.set(w.toLowerCase(), [...(words.get(w.toLowerCase()) ?? []), e.id]);
  }
  const said = top(words, 4);
  if (said.length)
    out.push({ rule_key: 'talk:words', section: 'talk', text: `Says things like ${said.map(([w]) => `"${w}"`).join(', ')}.`, sources: said.flatMap(([, ids]) => ids) });

  // Therapy goals: latest result, and how it was before.
  const sessions = events.filter((e) => e.kind === 'session').sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const goals = new Map<string, Array<{ score: number; id: string }>>();
  for (const e of sessions) {
    const d = parseJson<SessionData | null>(e.data, null);
    for (const g of d?.goals ?? []) if (g.goal.trim()) goals.set(g.goal.trim(), [...(goals.get(g.goal.trim()) ?? []), { score: g.score, id: e.id }]);
  }
  for (const [goal, list] of [...goals.entries()].slice(-4)) {
    const now = list[list.length - 1];
    const first = list[0];
    const change = list.length > 1 && first.score !== now.score ? ` (was "${SCORE_LABELS[first.score - 1]}")` : '';
    out.push({ rule_key: `learn:${goal}`, section: 'learning', text: `${goal}: now "${SCORE_LABELS[now.score - 1] ?? now.score}"${change}.`, sources: list.map((x) => x.id) });
  }

  if (profile?.loves) out.push({ rule_key: 'loves:profile', section: 'loves', text: `Loves ${profile.loves}.`, sources: [] });
  return out;
}

/** The passport as plain text, for sharing with a doctor, school or new caregiver. */
export function passportText(child: ChildWords | string, lines: Array<{ section: string; text: string }>) {
  const c = asChild(child);
  const parts = [`${c.name}'s Care Passport (from SamalaCare, written by ${c.his} family)`, ''];
  for (const [key, title] of sections(c)) {
    const l = lines.filter((x) => x.section === key);
    if (!l.length) continue;
    parts.push(title.toUpperCase());
    for (const x of l) parts.push(`• ${x.text}`);
    parts.push('');
  }
  parts.push("This is the family's own know-how. It is not medical advice.");
  return parts.join('\n');
}
