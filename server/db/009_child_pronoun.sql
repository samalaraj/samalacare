-- 0.8.4: each child's own pronouns ("he", "she" or "they"), so no screen or text says "he" or "his"
-- for a child the family calls "she" or "they". Empty means not chosen yet: the app guesses from the
-- family's own words (as below) and otherwise says "they".
ALTER TABLE ram_profile ADD COLUMN IF NOT EXISTS pronoun text;

-- Profiles made before 0.8.4: a careful guess from what the family wrote during setup.
-- Only when the words point one way; otherwise it stays empty ("they" until the family picks).
UPDATE ram_profile SET pronoun = 'she'
 WHERE pronoun IS NULL
   AND coalesce(about, '') ~* '\m(she|her|hers|herself|daughter|sister|niece|granddaughter|girl)\M'
   AND coalesce(about, '') !~* '\m(he|him|his|himself|son|brother|nephew|grandson|boy)\M';
UPDATE ram_profile SET pronoun = 'he'
 WHERE pronoun IS NULL
   AND coalesce(about, '') ~* '\m(he|him|his|himself|son|brother|nephew|grandson|boy)\M'
   AND coalesce(about, '') !~* '\m(she|her|hers|herself|daughter|sister|niece|granddaughter|girl)\M';
