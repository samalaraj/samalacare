// Each family's child is their own: no text may say "Ram", "he" or "his" unless that is this child.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { childWords, fill, guessPronoun, pronounFromRelation } from '../src/logic/child';
import { needsYou } from '../src/logic/day';
import { helpFor, HELP, HelpKey } from '../src/logic/helpText';
import { passportText, sections, passportSuggestions } from '../src/logic/passport';
import { weekNews } from '../src/logic/care';
import { parseDayTalk, parseRoutine } from '../src/logic/parser';
import { buildPrompt } from '../src/logic/interpret';
import type { Ev } from '../src/logic/day';

const MALE = /\b(Ram|he|his|him|He|His|himself)\b/;
const she = childWords('Chinmayee', 'she');
const they = childWords('Aarav', null);

test('pronouns: from the profile, from setup words, and "they" when unclear', () => {
  assert.equal(she.his, 'her');
  assert.equal(she.He, 'She');
  assert.equal(they.pronoun, 'they');
  assert.equal(`${they.he} ${they.is}`, 'they are');
  assert.equal(childWords('Ram', 'he').his, 'his');
  assert.equal(childWords(null).name, 'your child');
  assert.equal(pronounFromRelation('daughter'), 'she');
  assert.equal(pronounFromRelation('son'), 'he');
  assert.equal(pronounFromRelation('child'), null);
  assert.equal(guessPronoun('My daughter Chinmayee. She is 9 and loves music.'), 'she');
  assert.equal(guessPronoun('Aarav is 17, autistic, and loves trains.'), null);
  assert.equal(childWords('Chinmayee', null, 'She loves the swing').pronoun, 'she');
  assert.equal(fill('How {he} communicate{s}', they), 'How they communicate');
  assert.equal(fill('How {he} communicate{s}', she), 'How she communicates');
});

test('"Needs you" uses the child\'s own name and pronouns (the friend\'s screenshot)', () => {
  const events: Ev[] = [
    { id: '1', kind: 'ram_help', at: new Date().toISOString(), text: null, data: null, ref_id: null, by_name: 'Chinmayee', by_role: 'ram', by_person_id: 'x' },
  ];
  const items = needsYou({ events, hasBackupEmail: true, backupSkippedAt: null, ramConsent: 'later', ramPhoneSetUp: false, familyCount: 0, hasHelpCard: false, child: she });
  const all = [
    ...needsYou({ events: [], hasBackupEmail: true, backupSkippedAt: null, ramConsent: 'later', ramPhoneSetUp: false, familyCount: 1, hasHelpCard: false, child: she }),
    ...items,
  ];
  const text = all.map((i) => `${i.title} ${i.detail}`).join(' | ');
  assert.match(text, /Set up Chinmayee's phone/);
  assert.match(text, /Make Chinmayee's help card/);
  assert.match(text, /if she is upset or alone\. Goes on her lock screen/);
  assert.match(text, /Chinmayee asked for help/);
  assert.doesNotMatch(text, MALE, text);
});

test('every help text is filled with the child\'s words', () => {
  for (const k of Object.keys(HELP) as HelpKey[]) {
    const t = helpFor(k, she);
    const all = [t.title, t.short, t.about, ...(t.steps ?? []), ...(t.buttons ?? []).flat(), t.note ?? ''].join(' ');
    assert.doesNotMatch(all, MALE, `${k}: ${all}`);
    assert.doesNotMatch(all, /\{[a-zA-Z]+\}/, `${k} has an unfilled placeholder: ${all}`);
  }
});

test('Care Passport, week news, Talk and the small AI prompt use the child\'s words', () => {
  const now = new Date();
  const closes: Ev[] = [3, 5].map((m, i) => ({ id: `c${i}`, kind: 'sos_close', at: now.toISOString(), text: null, data: JSON.stringify({ minutes: m }), ref_id: null, by_name: null, by_role: null, by_person_id: null }));
  const lines = passportSuggestions(closes, null, she).map((s) => s.text).join(' ');
  assert.match(lines, /She is usually calm again/);
  const pass = passportText(she, [{ section: 'calm', text: 'Quiet room' }]) + sections(she).flat().join(' ');
  assert.doesNotMatch(pass, MALE, pass);
  const done: Ev[] = [{ id: 'r', kind: 'routine_done', at: now.toISOString(), text: 'Bath', data: null, ref_id: null, by_name: null, by_role: null, by_person_id: null }];
  assert.ok(weekNews(done, she, now).some((l) => /^Her routine/.test(l)));
  const said = parseDayTalk('Chinmayee said "park please"', [], 12 * 60, 'Chinmayee');
  assert.equal(said[0].kind, 'ram_says');
  assert.equal(said[0].label, 'Chinmayee said "park please"');
  const prompt = buildPrompt('she had lunch', [], 12 * 60, 'Chinmayee');
  assert.doesNotMatch(prompt.split('Example.')[0], /\b(son|His)\b/);
});

test('setup routine keeps only the activity ("So she wake up at 7 a.m." is "Wake up")', () => {
  const r = parseRoutine('So she wake up at 7 a.m., then she brushes at 7:30, breakfast 8', 'Chinmayee');
  assert.deepEqual(r.map((i) => i.label), ['Wake up', 'Brush teeth', 'Breakfast']);
  assert.equal(parseRoutine('Chinmayee wakes up at 6:30 am', 'Chinmayee')[0].label, 'Wake up');
});

test('no screen text says "Ram" (code comments may)', () => {
  const roots = ['../src', '../../../apps/web/app', '../../../apps/mobile/src'].map((r) => path.join(__dirname, r));
  const found: string[] = [];
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'node_modules' && f.name !== '.next') walk(p); continue; }
      if (!/\.(ts|tsx)$/.test(f.name)) continue;
      fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
        const code = l.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
        if (/^\s*(\*|\/\*)/.test(l)) return;
        // Words like "ram" inside regexes and the role name 'ram' are code, not text.
        if (/["'`>][^"'`<]*\bRam('s)?\b/.test(code)) found.push(`${path.relative(path.join(__dirname, '../../..'), p)}:${i + 1}: ${l.trim()}`);
      });
    }
  };
  roots.forEach((r) => fs.existsSync(r) && walk(r));
  const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../apps/mobile/app.json'), 'utf8'));
  if (/\bRam\b/.test(JSON.stringify(app))) found.push('apps/mobile/app.json: a permission text says Ram');
  assert.deepEqual(found, []);
});
