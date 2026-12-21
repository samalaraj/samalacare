// The child's own name and pronouns, for every text the app shows. Each family's child is their own:
// nothing on screen may say "Ram" or "he" unless that is this child's name and the family's choice.
//
// Pronouns come from the child's profile ("he", "she" or "they"). Profiles made before 0.8.4 have
// none, so they are guessed from what the family wrote ("my daughter…", "she loves…"); if that is
// unclear the app says "they".

export type Pronoun = 'he' | 'she' | 'they';

export interface ChildWords {
  name: string;
  pronoun: Pronoun;
  /** he / she / they */
  he: string;
  /** him / her / them */
  him: string;
  /** his / her / their */
  his: string;
  He: string;
  His: string;
  /** "is" or "are", to follow `he` */
  is: string;
  /** "has" or "have", to follow `he` */
  has: string;
  /** "s" or "", for a verb that follows `he` ("he leans" / "they lean") */
  s: string;
}

const FORMS: Record<Pronoun, Pick<ChildWords, 'he' | 'him' | 'his' | 'is' | 'has' | 's'>> = {
  he: { he: 'he', him: 'him', his: 'his', is: 'is', has: 'has', s: 's' },
  she: { he: 'she', him: 'her', his: 'her', is: 'is', has: 'has', s: 's' },
  they: { he: 'they', him: 'them', his: 'their', is: 'are', has: 'have', s: '' },
};

/** What the app calls the child before the family has given a name. */
export const NO_NAME = 'your child';

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function asPronoun(v: unknown): Pronoun | null {
  return v === 'he' || v === 'she' || v === 'they' ? v : null;
}

/** From a relation word ("son", "daughter") said during setup. */
export function pronounFromRelation(relation: string | null | undefined): Pronoun | null {
  if (!relation) return null;
  if (/\b(daughter|sister|niece|granddaughter|girl)\b/i.test(relation)) return 'she';
  if (/\b(son|brother|nephew|grandson|boy)\b/i.test(relation)) return 'he';
  return null;
}

/** A careful guess from the family's own words. Returns null when the words don't say, or say both. */
export function guessPronoun(text: string | null | undefined): Pronoun | null {
  if (!text) return null;
  const her = (text.match(/\b(she|she's|her|hers|herself|daughter|sister|niece|granddaughter|girl)\b/gi) || []).length;
  const him = (text.match(/\b(he|he's|him|his|himself|son|brother|nephew|grandson|boy)\b/gi) || []).length;
  if (her > 0 && him === 0) return 'she';
  if (him > 0 && her === 0) return 'he';
  if (her >= 2 * him && her > 0) return 'she';
  if (him >= 2 * her && him > 0) return 'he';
  return null;
}

/** The words for this child. `about` is used only when the profile has no pronoun yet. */
export function childWords(name: string | null | undefined, pronoun?: string | null, about?: string | null): ChildWords {
  const p = asPronoun(pronoun) ?? guessPronoun(about) ?? 'they';
  const f = FORMS[p];
  return { name: name?.trim() || NO_NAME, pronoun: p, ...f, He: cap(f.he), His: cap(f.his) };
}

/**
 * Fills a text written with placeholders: {ram} (the name), {he} {him} {his} {He} {His},
 * {is} {has} (to follow {he}) and {s} (a verb ending after {he}: "{he} lean{s} in").
 */
export function fill(text: string, c: ChildWords): string {
  return text.replace(/\{(ram|he|him|his|He|His|is|has|s)\}/g, (_, k: string) => (k === 'ram' ? c.name : (c as unknown as Record<string, string>)[k]));
}

/** Accepts the words, or just a name (older callers), or nothing. */
export function asChild(c: ChildWords | string | null | undefined): ChildWords {
  return typeof c === 'string' ? childWords(c) : c ?? childWords(null);
}
