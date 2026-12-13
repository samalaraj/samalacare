// The built-in reader: turns what a parent says into timeline entries, with no AI and no
// network. It always works, on every phone and in the browser. When the on-phone AI
// (Gemma) is available, its answer is checked against the same shape and this reader is
// the fallback.

import { ACTIVITY_WORDS, CALM_WORDS, HARD_WORDS, IconKey } from './icons';

export type EntryKind = 'log' | 'routine_done' | 'hard_moment' | 'ram_says';

export interface ParsedEntry {
  kind: EntryKind;
  /** Minutes after midnight, local time. */
  minutes: number;
  timeGiven: boolean;
  label: string;
  icon: IconKey;
  text: string;
  routineItemId?: string;
}

export interface RoutineLike {
  id: string;
  time_hm: string | null;
  label: string | null;
  icon: string | null;
}

// ---------- time ----------

export const hm = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const minutesOf = (timeHm?: string | null) => {
  if (!timeHm) return 0;
  const [h, m] = timeHm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** "7:05 PM" style for showing to people. */
export const showTime = (minutes: number) => {
  const h24 = Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
  const m = ((minutes % 60) + 60) % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const MINUTE_WORDS: Record<string, number> = {
  ohfive: 5, five: 5, ten: 10, fifteen: 15, twenty: 20, twentyfive: 25, thirty: 30, thirtyfive: 35, forty: 40, fortyfive: 45, fifty: 50, fiftyfive: 55,
};

/** "usually", "every day": about the usual routine, not about what happened today. */
const HABIT = /\b(usually|typically|normally|generally|always|every ?day|most days|on weekdays|regularly)\b/i;

interface FoundTime { minutes: number; explicitHalf: boolean; index: number; length: number }

/**
 * Finds a time in a clause: "7:10", "7.10", "6:30 am", "at 7", "around 8 pm", "half past 7", "seven thirty".
 * A bare number only counts when it follows at/by/around/till/from, or comes right after an activity
 * word in routine mode ("brush 7").
 */
export function findTime(clause: string, routineMode = false): FoundTime | null {
  const s = clause.toLowerCase().replace(/(\d)\s*\.\s*(\d{2})\b/g, '$1:$2');
  const half = /half past (\d{1,2}|\w+)/.exec(s);
  if (half) {
    const h = Number(half[1]) || WORD_NUMBERS[half[1]];
    if (h) return { minutes: h * 60 + 30, explicitHalf: false, index: half.index, length: half[0].length };
  }
  // "quarter past eight", "quarter to nine"
  const quarter = /quarter (past|to) (\d{1,2}|\w+)/.exec(s);
  if (quarter) {
    const h = Number(quarter[2]) || WORD_NUMBERS[quarter[2]];
    if (h) return { minutes: quarter[1] === 'past' ? h * 60 + 15 : h * 60 - 15, explicitHalf: false, index: quarter.index, length: quarter[0].length };
  }
  // "seven thirty", "six fifteen", "eight o'clock", "at seven"
  const words = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join('|')})(?:\\s+(o'? ?clock|oh five|five|ten|fifteen|twenty|twenty[- ]five|thirty|thirty[- ]five|forty|forty[- ]five|fifty|fifty[- ]five))?\\b`).exec(s);
  if (words) {
    const before = s.slice(Math.max(0, words.index - 9), words.index);
    const cue = /(at|by|around|about|till|until|from|before|after|was|is)\s*$/.test(before);
    if (words[2] || cue) {
      const mins = words[2] && !/clock/.test(words[2]) ? MINUTE_WORDS[words[2].replace(/[- ]/g, '')] ?? 0 : 0;
      return { minutes: WORD_NUMBERS[words[1]] * 60 + mins, explicitHalf: false, index: words.index, length: words[0].length };
    }
  }
  const re = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|in the morning|in the evening|at night|in the afternoon)?(?=\W|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h > 23 || min > 59) continue;
    const suffix = m[3] ?? '';
    const before = s.slice(Math.max(0, m.index - 9), m.index);
    const cue = /(at|by|around|about|till|until|from|before|after|~)\s*$/.test(before);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 8);
    if (/^\s*(min|minute|hour|hr|year|yrs|time|star|km|metre|meter)/.test(after)) continue;
    if (!m[2] && !suffix && !cue && !routineMode) continue;
    if (!m[2] && !suffix && h > 12) continue;
    let hours = h;
    const pm = /^p|evening|night|afternoon/.test(suffix);
    const am = /^a|morning/.test(suffix);
    if (pm && hours < 12) hours += 12;
    if (am && hours === 12) hours = 0;
    return { minutes: hours * 60 + min, explicitHalf: Boolean(suffix) || h > 12, index: m.index, length: m[0].length };
  }
  return null;
}

// ---------- clauses ----------

/** "brushed his teeth at 7 and had breakfast" -> two parts, when each side names an activity. */
function splitOnActivities(text: string): string {
  return text.replace(/([^.,;]+?)\s+and\s+([^.,;]+)/gi, (all, a: string, b: string) => {
    const hasA = ACTIVITY_WORDS.some((x) => x.words.test(a));
    const hasB = ACTIVITY_WORDS.some((x) => x.words.test(b)) || HARD_WORDS.test(b);
    return hasA && hasB ? `${a}, ${b}` : all;
  });
}

export function splitClauses(text: string): string[] {
  return splitOnActivities(text.replace(/\s+/g, ' ').replace(/(\d)\.(\d{2})\b/g, '$1:$2'))
    .split(/(?:[.;!?\n]+|,\s*(?:and\s+)?then\b|,|\bthen\b|\band then\b|\bafter that\b|\bafterwards\b|\band\s+(?=(?:he|she|we|they|ram|i)\b)|\bbut\b|\bhowever\b|\bwhereas\b|\bthough\b)/i)
    .map((c) => c.trim().replace(/^(and|so|but|also)\s+/i, '').trim())
    .filter((c) => c.length > 1);
}

/** The activity mentioned first in the clause ("car to day centre" is a car ride). */

function matchActivity(clause: string) {
  let best: (typeof ACTIVITY_WORDS)[number] | undefined;
  let bestAt = Infinity;
  for (const a of ACTIVITY_WORDS) {
    const m = a.words.exec(clause);
    if (m && m.index < bestAt) { best = a; bestAt = m.index; }
  }
  // "ate well at lunch" is lunch, not just "ate".
  if (best?.icon === 'food') {
    const meal = ACTIVITY_WORDS.find((a) => ['breakfast', 'lunch', 'dinner', 'snack'].includes(a.icon) && a.words.test(clause));
    if (meal) best = meal;
  }
  return best;
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "he had his breakfast at 8" -> "Had his breakfast" */
export function tidy(clause: string) {
  return cap(
    clause
      .replace(/\b(at|by|around|about)\s+\d{1,2}([:.]\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?/gi, '')
      .replace(/^(today|this morning|in the morning|this evening|tonight)\s*,?\s*/i, '')
      .replace(/^(ram|he|she|my son|my daughter)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[,.]$/, ''),
  );
}

function routineMatch(icon: IconKey, clause: string, routine: RoutineLike[]) {
  const byIcon = routine.find((r) => r.icon === icon);
  if (byIcon) return byIcon;
  const words = clause.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  return routine.find((r) => words.some((w) => (r.label ?? '').toLowerCase().includes(w)));
}

/**
 * Turns a spoken update into timeline entries.
 * @param nowMinutes minutes after midnight right now (entries without a time are placed sensibly before it)
 */
export function parseDayTalk(text: string, routine: RoutineLike[], nowMinutes: number): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  const clauses = splitClauses(text);
  let lastMinutes: number | null = null;

  let lastAct: ReturnType<typeof matchActivity> | undefined;
  for (const clause of clauses) {
    // "Ram said 'train good'" / he says "car car"
    const said = /\b(?:ram|he|she)\s+(?:said|says|told me|was saying)\s*[:,]?\s*["“']?([^"”']+)["”']?/i.exec(clause);
    const t = findTime(clause);
    let act = matchActivity(clause);
    // "He usually gets up at 6:30": the usual routine, not today. Remember the activity for "but today it was 7:30".
    if (HABIT.test(clause) && !/\btoday\b/i.test(clause) && !said) { lastAct = act ?? lastAct; continue; }
    if (!act && t && lastAct && /^(today|it was|it's|was|this morning)\b/i.test(clause)) act = lastAct;
    lastAct = act ?? lastAct;
    // "a little bit late" is not biting.
    const hardText = clause.replace(/\b(a little bit|a bit|little bit)\b/gi, 'slightly');
    // "was not upset", "no meltdown", "never cried": not a hard moment.
    const negatedHard = new RegExp(`(?:\\b(?:not|never|no|without|hardly)\\b|n['’]t\\b)\\s*(?:\\w+\\s+){0,2}?(?:${HARD_WORDS.source})`, 'i').test(hardText);
    const hard = HARD_WORDS.test(hardText) && !negatedHard && !/\bno (meltdown|hard)/i.test(clause);
    // "did not eat lunch", "refused breakfast": it did not happen, so no routine tick and no star.
    const notDone = /\b(?:not|never|refused|skipped|missed|without)\b|n['’]t\b/i.test(clause);

    let minutes: number;
    let timeGiven = false;
    if (t) {
      minutes = t.minutes;
      timeGiven = true;
      // No am/pm said: pick the half of the day that is not in the future and fits the activity.
      if (!t.explicitHalf && minutes < 12 * 60) {
        const pmVersion = minutes + 12 * 60;
        if (act?.half === 'pm' || (act?.half !== 'am' && pmVersion <= nowMinutes && minutes < 7 * 60)) minutes = pmVersion;
        else if (act?.half !== 'am' && minutes > nowMinutes && pmVersion <= nowMinutes) minutes = pmVersion;
      }
    } else if (act) {
      const r = routineMatch(act.icon, clause, routine);
      const planned = r ? minutesOf(r.time_hm) : null;
      minutes = planned !== null && planned <= nowMinutes ? planned : lastMinutes !== null ? Math.min(lastMinutes + 5, nowMinutes) : nowMinutes;
    } else {
      minutes = lastMinutes ?? nowMinutes;
    }
    if (lastMinutes !== null && !timeGiven && minutes < lastMinutes) minutes = Math.min(lastMinutes + 5, nowMinutes);
    lastMinutes = minutes;

    if (said) {
      out.push({ kind: 'ram_says', minutes, timeGiven, label: `Ram said "${said[1].trim()}"`, icon: 'talk', text: said[1].trim() });
      continue;
    }
    if (hard) {
      out.push({ kind: 'hard_moment', minutes, timeGiven, label: tidy(clause), icon: 'hard', text: clause });
      continue;
    }
    if (act && notDone) {
      out.push({ kind: 'log', minutes, timeGiven, label: tidy(clause), icon: act.icon, text: clause });
      continue;
    }
    if (act) {
      const r = routineMatch(act.icon, clause, routine);
      out.push({
        kind: r ? 'routine_done' : 'log',
        minutes,
        timeGiven,
        label: (r?.label ?? act.label) + (/\blate\b/i.test(clause) ? ' (late)' : /\bearly\b/i.test(clause) ? ' (early)' : ''),
        icon: (r?.icon as IconKey) ?? act.icon,
        text: clause,
        routineItemId: r?.id,
      });
      continue;
    }
    if (CALM_WORDS.test(clause) || clause.split(' ').length >= 2) {
      out.push({ kind: 'log', minutes, timeGiven, label: tidy(clause), icon: CALM_WORDS.test(clause) ? 'calm' : 'talk', text: clause });
    }
  }
  return out.sort((a, b) => a.minutes - b.minutes);
}

// ---------- onboarding ----------

export interface RoutineDraft { time_hm: string; label: string; icon: IconKey }

/** "Up 6:30, brush 7, breakfast 8, car to day centre 8:30, home 4:30, dinner 8, bed 10" */
export function parseRoutine(text: string): RoutineDraft[] {
  // "walk at 5 and sleeps at 10" is two items: split at "and" when a time follows it.
  const parts = text.split(/[,;\n]+|\bthen\b|\. |\band\b(?=[^,;]*\d)/i).map((p) => p.trim()).filter(Boolean);
  const items: RoutineDraft[] = [];
  let last = -1;
  for (const p of parts) {
    const t = findTime(p, true);
    if (!t) continue;
    const act = matchActivity(p);
    let minutes = t.minutes;
    if (!t.explicitHalf) {
      if (act?.half === 'pm' && minutes < 12 * 60) minutes += 12 * 60;
      // Times go forward through the day: "home 4:30" after "car 8:30" means 4:30 PM.
      while (minutes <= last && minutes < 12 * 60) minutes += 12 * 60;
    }
    last = minutes;
    const words = tidy(p.replace(/\b\d{1,2}([:.]\d{2})?\s*(am|pm)?\b/gi, '').replace(/\b(at|by|around)\s*$/i, ''));
    // Only the activity word itself ("brush", "wakes up") becomes the standard name. For school or the bus
    // the parent's own word is kept: "school" must not turn into "Day centre", or "bus" into "Car ride".
    const rest = act ? words.replace(new RegExp(act.words.source, 'gi'), '').replace(/\b(up|at|to|a|the)\b/gi, '').trim() : words;
    const keepOwnWord = act?.icon === 'centre' || act?.icon === 'car';
    const label = act && !rest && !keepOwnWord ? act.plan ?? act.label : cap(words || act?.plan || 'Activity');
    items.push({ time_hm: hm(minutes), label, icon: act?.icon ?? 'star' });
  }
  return items.sort((a, b) => minutesOf(a.time_hm) - minutesOf(b.time_hm));
}

export interface AboutDraft { name: string | null; age: number | null; relation: string | null; chips: string[]; loves: string[]; about: string }

const RELATIONS = ['son', 'daughter', 'brother', 'sister', 'nephew', 'niece', 'grandson', 'granddaughter', 'child', 'ward'];
const NOT_NAMES = new Set(['My', 'He', 'She', 'His', 'Her', 'I', 'We', 'Our', 'The', 'A', 'An', 'Is', 'It', 'This', 'Loves', 'Likes', 'Autistic', 'Speaks', 'Yes', 'No']);

/** "My son Ram. He's 20, autistic, speaks a few words. He loves trains and music." */
export function parseAbout(text: string): AboutDraft {
  const rel = new RegExp(`\\b(${RELATIONS.join('|')})\\b[,]?\\s+(?:is\\s+|called\\s+|named\\s+)?([A-Za-z][a-z]+)`, 'i').exec(text);
  let name: string | null = rel && !NOT_NAMES.has(cap(rel[2])) ? cap(rel[2]) : null;
  if (!name) {
    const named = /\b(?:name is|called|named)\s+([A-Za-z][a-z]+)/i.exec(text);
    if (named) name = cap(named[1]);
  }
  if (!name) {
    const capWord = text.match(/\b[A-Z][a-z]+\b/g)?.find((w) => !NOT_NAMES.has(w));
    if (capWord) name = capWord;
  }
  if (!name && text.trim().split(/\s+/).length <= 2) name = cap(text.trim().split(/\s+/)[0].replace(/\W/g, '')) || null;
  const ageMatch = /\b(\d{1,2})\s*(?:years?|yrs?|y\/o)?\s*(?:old)?\b/.exec(text);
  const age = ageMatch ? Number(ageMatch[1]) : null;
  const relation = rel ? rel[1].toLowerCase() : null;

  const chips: string[] = [];
  if (/autis/i.test(text)) chips.push('Autistic');
  if (/few words/i.test(text)) chips.push('Speaks a few words');
  if (/non.?verbal|non.?speaking|doesn'?t speak|does not speak/i.test(text)) chips.push('Non-speaking');
  if (/\bADHD\b/i.test(text)) chips.push('ADHD');
  if (/down'?s? syndrome/i.test(text)) chips.push('Down syndrome');

  const lovesMatch = /\b(?:loves?|likes?|enjoys?|is into|is crazy about)\s+([^.]+)/i.exec(text);
  const loves = lovesMatch
    ? lovesMatch[1].split(/,|\band\b|&/).map((x) => x.trim().replace(/^(the|his|her)\s+/i, '')).filter(Boolean)
    : [];
  return { name, age: age && age < 100 ? age : null, relation, chips, loves, about: text.trim() };
}

export interface HardHelpsDraft { hard: string[]; helps: string[] }

/** "Loud noise, like the mixer. Quiet and a firm hug help him." */
export function parseHardHelps(text: string): HardHelpsDraft {
  // "Loud noise is hard, headphones help" is two thoughts: split where the helping part starts.
  const sentences = text.split(/[.;\n]+/).flatMap((s) => {
    const cut = /^(.*\b(?:hard|difficult|tough|upsets?|scary|triggers?)\b[^,]*),\s*((?:[^,]*\b(?:helps?|calms?|works?|settles?)\b).*)$/i.exec(s);
    return cut ? [cut[1], cut[2]] : [s];
  }).map((s) => s.trim()).filter(Boolean);
  const hard: string[] = [];
  const helps: string[] = [];
  for (const s of sentences) {
    const h = /^(.*?)\b(?:helps?|calms? (?:him|her) down|calms?|works?|settles? (?:him|her))\b(.*)$/i.exec(s);
    const what = /\bwhat helps(?: is)?[:]?\s*(.*)$/i.exec(s);
    if (what) helps.push(...splitList(what[1]));
    else if (h) helps.push(...splitList(h[1] || h[2]));
    else hard.push(...splitList(s
      .replace(/^(what'?s hard(?: is)?|hardest(?: is)?|he hates|she hates|he can'?t stand)[:]?\s*/i, '')
      // "Loud noise is hard", "crowds are very difficult", "queues upset him": keep only the thing itself.
      .replace(/\s+(?:is|are|was|can be|gets?|become|becomes)?\s*(?:very|really|so|too|quite)?\s*(?:hard|difficult|tough|scary|a problem|upsetting|stressful)(?:\s+for\s+(?:him|her))?\s*$/i, '')
      .replace(/\s+(?:upsets?|scares?|stresses)\s+(?:him|her)\s*$/i, '')));
  }
  return { hard, helps };
}

function splitList(s: string) {
  return s
    .split(/,|\band\b|\bor\b|&/i)
    .map((x) => x.trim().replace(/^(like|such as|e\.g\.)\s+/i, '').replace(/^(a|the|his|her|some)\s+/i, '').replace(/\s+(him|her)$/i, ''))
    .filter((x) => x.length > 1)
    .map((x) => cap(x));
}

export interface CalmStep { title: string; detail: string }

/** A starter calm plan from what the parent said. The family checks and changes it. */
export function starterCalmPlan(d: HardHelpsDraft): { steps: CalmStep[]; avoid: string; early: string } {
  const steps: CalmStep[] = [
    { title: 'Stay calm yourself', detail: 'Slow breath. Speak little, in a soft, low voice.' },
  ];
  if (d.hard.some((h) => /noise|loud|sound|mixer|crowd/i.test(h)))
    steps.push({ title: 'Make it quiet', detail: 'TV off, lights low. Move other people out of the room if you can.' });
  for (const h of d.helps.slice(0, 4)) {
    if (/quiet/i.test(h) && steps.some((s) => s.title === 'Make it quiet')) continue;
    steps.push({ title: cap(h), detail: `Offer it calmly. If it doesn't help, go to the next step.` });
  }
  steps.push({ title: 'Give space', detail: 'About 2 metres. Stay nearby. No touching unless he leans in.' });
  return { steps, avoid: d.hard.join(', '), early: '' };
}
