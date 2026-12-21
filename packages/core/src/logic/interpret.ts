// Routing for talk-to-timeline (build plan section 6):
//   1. Safety: no AI (SOS never comes here).
//   2. Personal, quick or offline: the small model on the phone, when it is downloaded and the phone can run it.
//   3. Otherwise, or if the model is slow or unsure: the built-in reader (always works, same answer every time).

import type { OnDeviceAi } from '../services';
import { ParsedEntry, parseDayTalk, RoutineLike, hm, minutesOf } from './parser';
import { ICONS, IconKey } from './icons';

export interface Interpretation { entries: ParsedEntry[]; by: 'ai' | 'reader'; ms: number }

export function buildPrompt(text: string, routine: RoutineLike[], nowMinutes: number, name?: string | null) {
  const child = name?.trim() || 'their child';
  const r = routine.map((i) => `${i.id}|${i.time_hm}|${i.label}`).join('\n');
  return `You turn a parent's spoken update about ${child} into timeline entries for TODAY.
Current time: ${hm(nowMinutes)} (24h).
${child}'s usual routine (id|time|activity):
${r}

Rules:
- Only things that happened today. Ignore what "usually", "typically" or "normally" happens.
- Use the exact time the parent said for that thing. If no time was said, use the routine time if it has passed, else the current time.
- One entry for each thing that happened. Never drop a time the parent said.
- "kind": "routine_done" if it matches a routine activity, "hard_moment" for meltdowns or upsets, "ram_says" for ${child}'s own words, otherwise "log".
- "label": 2 to 6 words. "routine_id": from the list, or null.
- Do not invent anything that was not said.

Example. Parent said: "He usually gets up at 6:30 but today he got up late around 7:30, then he was upset in the car"
JSON: [{"time":"07:30","kind":"routine_done","label":"Woke up late","routine_id":"<id of wake up>"},{"time":"07:35","kind":"hard_moment","label":"Upset in the car","routine_id":null}]

Parent said: "${text.replace(/"/g, "'")}"
JSON:`;
}

/** The small AI must not lose a time the parent clearly said; the reader finds those reliably. */
function aiMissesSaidTimes(ai: ParsedEntry[], reader: ParsedEntry[]) {
  return reader.some((r) => r.timeGiven && !ai.some((a) => Math.abs(a.minutes - r.minutes) <= 5));
}

export function parseAiReply(reply: string, routine: RoutineLike[]): ParsedEntry[] | null {
  const start = reply.indexOf('[');
  const end = reply.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(reply.slice(start, end + 1)) as Array<Record<string, unknown>>;
    const out: ParsedEntry[] = [];
    for (const x of raw) {
      const time = String(x.time ?? '');
      if (!/^\d{1,2}:\d{2}$/.test(time)) continue;
      const kind = ['routine_done', 'hard_moment', 'ram_says', 'log'].includes(String(x.kind)) ? (String(x.kind) as ParsedEntry['kind']) : 'log';
      const r = routine.find((i) => i.id === x.routine_id);
      const label = String(x.label ?? '').slice(0, 60) || r?.label || 'Update';
      out.push({
        kind: kind === 'routine_done' && !r ? 'log' : kind,
        minutes: minutesOf(time),
        timeGiven: true,
        label: r?.label ?? label,
        icon: ((r?.icon as IconKey) in ICONS ? (r?.icon as IconKey) : kind === 'hard_moment' ? 'hard' : kind === 'ram_says' ? 'talk' : 'star'),
        text: label,
        routineItemId: r?.id,
      });
    }
    return out.length ? out.sort((a, b) => a.minutes - b.minutes) : null;
  } catch {
    return null;
  }
}

/** How long the small AI took for each answer since the app started (for the minimum-phone check). */
export const aiTimings: number[] = [];

export async function interpretTalk(text: string, routine: RoutineLike[], nowMinutes: number, ai?: OnDeviceAi | null, name?: string | null): Promise<Interpretation> {
  const t0 = Date.now();
  if (ai) {
    try {
      if ((await ai.status()) === 'ready') {
        const g0 = Date.now();
        const reply = await Promise.race([
          ai.generate(buildPrompt(text, routine, nowMinutes, name)),
          new Promise<string>((_, rej) => setTimeout(() => rej(new Error('slow')), 12000)),
        ]);
        aiTimings.push(Date.now() - g0);
        const entries = parseAiReply(reply, routine);
        // Future times are never right for "what happened", and a time the parent said must not be lost:
        // fall back to the reader if the model drifted.
        const reader = parseDayTalk(text, routine, nowMinutes, name);
        if (entries && entries.every((e) => e.minutes <= nowMinutes + 5) && !aiMissesSaidTimes(entries, reader))
          return { entries, by: 'ai', ms: Date.now() - t0 };
      }
    } catch {
      /* fall through to the reader */
    }
  }
  return { entries: parseDayTalk(text, routine, nowMinutes, name), by: 'reader', ms: Date.now() - t0 };
}
