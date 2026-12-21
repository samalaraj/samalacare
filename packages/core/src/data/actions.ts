// Every change is written to the local database first (so it works offline),
// shown as "waiting" until it is sent, and synced by PowerSync when there is internet.

import type { AbstractPowerSyncDatabase } from '@powersync/common';
import type { CalmStep, RoutineDraft } from '../logic/parser';
import type { Pronoun } from '../logic/child';

export function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const nowIso = () => new Date().toISOString();

export const CONSENT_VERSION = '2026-12-v1';
/** The consent words, with this family's child's name. */
export const consentText = (name: string) =>
  `SamalaCare keeps what you share about ${name} and your family, so the people you choose in ${name}'s circle can see it. ` +
  'It is your family’s own know-how. SamalaCare is not a medical service and gives no medical advice. ' +
  'Your data is kept in India and is never sold. To ask for a copy or for deletion, email support.';

export interface Actor { personId: string; name: string; role: string; circleId: string }

/** Events are added, never changed. Kinds: log, routine_done, star, ram_says, hard_moment, sos_open, sos_step, sos_close, ram_help, calm_open, note. */
export async function addEvent(
  db: AbstractPowerSyncDatabase,
  who: Actor,
  e: { kind: string; at?: string; text?: string | null; data?: unknown; ramVisible?: boolean; refId?: string | null; id?: string; toPersonId?: string | null },
) {
  const id = e.id ?? uuid();
  await db.execute(
    `INSERT INTO event (id, circle_id, kind, at, by_person_id, by_name, by_role, text, data, ram_visible, ref_id, to_person_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, who.circleId, e.kind, e.at ?? nowIso(), who.personId, who.name, who.role, e.text ?? null,
      e.data === undefined ? null : JSON.stringify(e.data), e.ramVisible ? 1 : 0, e.refId ?? null, e.toPersonId ?? null, nowIso()],
  );
  return id;
}

/** Marks a routine item done and gives the child a star (once per item per day). Returns true if a star was given. */
export async function completeRoutine(
  db: AbstractPowerSyncDatabase,
  who: Actor,
  item: { id: string; label: string | null; earns_star: number | null },
  at?: string,
  alreadyDone = false,
  data?: unknown,
) {
  if (alreadyDone) return false;
  const doneId = await addEvent(db, who, { kind: 'routine_done', at, text: item.label, refId: item.id, ramVisible: true, data });
  if ((item.earns_star ?? 1) === 1) {
    await addEvent(db, who, { kind: 'star', at, text: item.label, refId: doneId, ramVisible: true });
    return true;
  }
  return false;
}

/** First step of setup: the child's circle, with this person as its owner. */
export async function createCircle(db: AbstractPowerSyncDatabase, me: { id: string; name: string }, relation: string, childName?: string | null) {
  const circleId = uuid();
  const ramName = relation === 'mother' ? 'Mum' : relation === 'father' ? 'Dad' : me.name;
  await db.writeTransaction(async (tx) => {
    await tx.execute('INSERT INTO circle (id, name, created_by, created_at) VALUES (?, ?, ?, ?)', [circleId, `${childName?.trim() || 'Our'}${childName?.trim() ? "'s" : ''} circle`, me.id, nowIso()]);
    await tx.execute(
      `INSERT INTO membership (id, circle_id, person_id, role, display_name, relation, alerts_on, status, created_at)
       VALUES (?, ?, ?, 'owner', ?, ?, 1, 'active', ?)`,
      [uuid(), circleId, me.id, ramName, relation, nowIso()],
    );
  });
  return circleId;
}

export async function saveConsent(db: AbstractPowerSyncDatabase, circleId: string, personId: string, kind: 'guardian_overall' | 'ram_overall' | 'location', answer: 'yes' | 'later' | 'no') {
  await db.execute(
    'INSERT INTO consent (id, circle_id, person_id, kind, answer, text_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [uuid(), circleId, personId, kind, answer, CONSENT_VERSION, nowIso()],
  );
}

export async function saveRamProfile(
  db: AbstractPowerSyncDatabase,
  circleId: string,
  p: { name?: string | null; pronoun?: Pronoun | null; age?: number | null; about?: string | null; loves?: string | null; hard?: string | null; helps?: string | null },
) {
  const existing = await db.getOptional<{ id: string }>('SELECT id FROM ram_profile WHERE id = ?', [circleId]);
  if (!existing) {
    await db.execute(
      'INSERT INTO ram_profile (id, circle_id, name, pronoun, age, about, loves, hard, helps, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)',
      [circleId, circleId, p.name?.trim() || 'My child', p.pronoun ?? null, p.age ?? null, p.about ?? null, p.loves ?? null, p.hard ?? null, p.helps ?? null, nowIso()],
    );
    return;
  }
  const cols = Object.entries(p).filter(([, v]) => v !== undefined);
  if (!cols.length) return;
  await db.execute(
    `UPDATE ram_profile SET ${cols.map(([k]) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    [...cols.map(([, v]) => v), nowIso(), circleId],
  );
}

export async function replaceRoutine(db: AbstractPowerSyncDatabase, circleId: string, items: RoutineDraft[]) {
  await db.writeTransaction(async (tx) => {
    const old = await tx.getAll<{ id: string }>('SELECT id FROM routine_item WHERE circle_id = ? AND active = 1', [circleId]);
    for (const o of old) await tx.execute('UPDATE routine_item SET active = 0 WHERE id = ?', [o.id]);
    for (const i of items) {
      await tx.execute(
        `INSERT INTO routine_item (id, circle_id, time_hm, label, icon, earns_star, days, active, version, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'mon,tue,wed,thu,fri,sat,sun', 1, 1, ?)`,
        [uuid(), circleId, i.time_hm, i.label, i.icon, nowIso()],
      );
    }
  });
}

export async function saveRoutineItem(db: AbstractPowerSyncDatabase, circleId: string, item: { id?: string; time_hm: string; label: string; icon: string; earns_star: number }) {
  if (item.id) {
    await db.execute('UPDATE routine_item SET time_hm = ?, label = ?, icon = ?, earns_star = ?, updated_at = ? WHERE id = ?',
      [item.time_hm, item.label, item.icon, item.earns_star, nowIso(), item.id]);
  } else {
    await db.execute(
      `INSERT INTO routine_item (id, circle_id, time_hm, label, icon, earns_star, days, active, version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'mon,tue,wed,thu,fri,sat,sun', 1, 1, ?)`,
      [uuid(), circleId, item.time_hm, item.label, item.icon, item.earns_star, nowIso()],
    );
  }
}

export async function removeRoutineItem(db: AbstractPowerSyncDatabase, id: string) {
  await db.execute('UPDATE routine_item SET active = 0 WHERE id = ?', [id]);
}

export async function saveCalmPlan(db: AbstractPowerSyncDatabase, circleId: string, plan: { steps: CalmStep[]; avoid?: string; early_signs?: string; call_after_min?: number; baseVersion?: number | null }) {
  const existing = await db.getOptional<{ id: string; version: number | null }>('SELECT id, version FROM calm_plan WHERE id = ?', [circleId]);
  const steps = JSON.stringify(plan.steps);
  if (!existing) {
    await db.execute(
      'INSERT INTO calm_plan (id, circle_id, early_signs, steps, avoid, call_after_min, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      [circleId, circleId, plan.early_signs ?? '', steps, plan.avoid ?? '', plan.call_after_min ?? 20, nowIso()],
    );
  } else {
    const base = plan.baseVersion ?? existing.version ?? 0;
    await db.execute('UPDATE calm_plan SET steps = ?, avoid = ?, early_signs = ?, call_after_min = ?, updated_at = ?, edit_base = ? WHERE id = ?',
      [steps, plan.avoid ?? '', plan.early_signs ?? '', plan.call_after_min ?? 20, nowIso(), `${base}|${uuid().slice(0, 8)}`, circleId]);
  }
}

export async function saveReward(db: AbstractPowerSyncDatabase, circleId: string, r: { id?: string; name: string; stars: number; icon?: string; daily?: number }) {
  if (r.id) await db.execute('UPDATE reward SET name = ?, stars = ?, daily = ? WHERE id = ?', [r.name, r.stars, r.daily ?? 1, r.id]);
  else
    await db.execute('INSERT INTO reward (id, circle_id, name, icon, stars, daily, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      [uuid(), circleId, r.name, r.icon ?? 'gift', r.stars, r.daily ?? 1, nowIso()]);
}

export async function removeReward(db: AbstractPowerSyncDatabase, id: string) {
  await db.execute('UPDATE reward SET active = 0 WHERE id = ?', [id]);
}

export async function updateMedia(db: AbstractPowerSyncDatabase, id: string, m: { title?: string; for_ram?: number; removed?: number }) {
  const cols = Object.entries(m).filter(([, v]) => v !== undefined);
  if (!cols.length) return;
  await db.execute(`UPDATE media SET ${cols.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map(([, v]) => v), id]);
}

export async function addFamilyMember(db: AbstractPowerSyncDatabase, circleId: string, m: { name: string; relation: string; mobile: string }) {
  await addPerson(db, circleId, { ...m, role: 'family' });
}

/** Adds family, a caregiver (with shift hours) or a therapist/centre. They join when they sign in with this number. */
export async function addPerson(
  db: AbstractPowerSyncDatabase,
  circleId: string,
  m: { name: string; relation: string; mobile: string; role: 'family' | 'caregiver' | 'centre'; shift_start?: string; shift_end?: string; shift_days?: string },
) {
  await db.execute(
    `INSERT INTO membership (id, circle_id, person_id, role, display_name, relation, phone, invite_phone, alerts_on, status, shift_start, shift_end, shift_days, on_shift, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 'invited', ?, ?, ?, 0, ?)`,
    [uuid(), circleId, m.role, m.name, m.relation, m.mobile, m.mobile, m.role === 'family' ? 1 : 0,
      m.shift_start ?? null, m.shift_end ?? null, m.shift_days ?? null, nowIso()],
  );
}

export async function setShift(db: AbstractPowerSyncDatabase, id: string, s: { shift_start: string; shift_end: string; shift_days: string }) {
  await db.execute('UPDATE membership SET shift_start = ?, shift_end = ?, shift_days = ? WHERE id = ?', [s.shift_start, s.shift_end, s.shift_days, id]);
}

export async function updateMembership(db: AbstractPowerSyncDatabase, id: string, m: { display_name?: string; phone?: string; alerts_on?: number; relation?: string }) {
  const cols = Object.entries(m).filter(([, v]) => v !== undefined);
  if (!cols.length) return;
  await db.execute(`UPDATE membership SET ${cols.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map(([, v]) => v), id]);
}

export async function updatePerson(db: AbstractPowerSyncDatabase, id: string, p: { display_name?: string; backup_skipped_at?: string }) {
  const cols = Object.entries(p).filter(([, v]) => v !== undefined);
  if (!cols.length) return;
  const exists = await db.getOptional('SELECT id FROM person WHERE id = ?', [id]);
  if (!exists) return; // not synced yet; the next sign-in sets it
  await db.execute(`UPDATE person SET ${cols.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map(([, v]) => v), id]);
}

export interface HelpCardDraft { know: string; helps: string; avoid: string; contacts: string[]; on_lock: number }

export const DEFAULT_HELP = (name: string): HelpCardDraft => ({
  know: `My name is ${name}. I am autistic. I may not answer when you talk to me, and loud places can upset me.`,
  helps: 'Speak slowly and simply. Give me a little space. Please call my family.',
  avoid: "Please don't touch me, shout, or crowd around me.",
  contacts: [],
  on_lock: 1,
});

/** The child's help card (what a stranger may see). Saved on this device first, like everything else. */
export async function saveHelpCard(db: AbstractPowerSyncDatabase, circleId: string, h: HelpCardDraft) {
  const existing = await db.getOptional<{ id: string }>('SELECT id FROM help_card WHERE id = ?', [circleId]);
  const contacts = JSON.stringify(h.contacts);
  if (!existing)
    await db.execute('INSERT INTO help_card (id, circle_id, know, helps, avoid, contacts, on_lock, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
      [circleId, circleId, h.know, h.helps, h.avoid, contacts, h.on_lock, nowIso()]);
  else
    await db.execute('UPDATE help_card SET know = ?, helps = ?, avoid = ?, contacts = ?, on_lock = ?, updated_at = ? WHERE id = ?',
      [h.know, h.helps, h.avoid, contacts, h.on_lock, nowIso(), circleId]);
}

export async function setChimes(db: AbstractPowerSyncDatabase, circleId: string, on: boolean) {
  await db.execute('UPDATE ram_profile SET chimes = ?, updated_at = ? WHERE id = ?', [on ? 1 : 0, nowIso(), circleId]);
}

export async function removeMember(db: AbstractPowerSyncDatabase, id: string) {
  await db.execute("UPDATE membership SET status = 'removed' WHERE id = ?", [id]);
}

export interface PlaceDraft {
  id?: string; name: string; lat: number; lng: number; radius_m: number;
  hours_from: string | null; hours_to: string | null; days: string | null;
  slots?: string | null; kind?: 'place' | 'out'; until?: string | null; drive_min?: number | null;
}

export async function savePlace(db: AbstractPowerSyncDatabase, circleId: string, p: PlaceDraft) {
  const extra = [p.slots ?? null, p.kind ?? 'place', p.until ?? null, p.drive_min ?? null];
  if (p.id) {
    await db.execute('UPDATE place SET name = ?, lat = ?, lng = ?, radius_m = ?, hours_from = ?, hours_to = ?, days = ?, slots = ?, kind = ?, until = ?, drive_min = ? WHERE id = ?',
      [p.name, p.lat, p.lng, p.radius_m, p.hours_from, p.hours_to, p.days, ...extra, p.id]);
    return p.id;
  }
  const id = uuid();
  await db.execute('INSERT INTO place (id, circle_id, name, lat, lng, radius_m, hours_from, hours_to, days, slots, kind, until, drive_min, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)',
    [id, circleId, p.name, p.lat, p.lng, p.radius_m, p.hours_from, p.hours_to, p.days, ...extra, nowIso()]);
  return id;
}

/** Ends a "We're out" place now. */
export async function endOutPlace(db: AbstractPowerSyncDatabase, id: string) {
  await db.execute('UPDATE place SET until = ?, active = 0 WHERE id = ?', [nowIso(), id]);
}

/** "In the car now": pauses leaving alerts until the phone reaches the place (or the family ends it). */
export async function startTrip(db: AbstractPowerSyncDatabase, circleId: string, t: { toPlaceId: string | null; toName: string; minutes: number; byName: string | null }) {
  const now = new Date();
  await db.execute("UPDATE trip SET status = 'ended', ended_at = ? WHERE circle_id = ? AND status IN ('on', 'late')", [now.toISOString(), circleId]);
  await db.execute("INSERT INTO trip (id, circle_id, to_place_id, to_name, started_at, due_at, status, by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, 'on', ?, ?)",
    [uuid(), circleId, t.toPlaceId, t.toName, now.toISOString(), new Date(now.getTime() + t.minutes * 60000).toISOString(), t.byName, now.toISOString()]);
}

export async function endTrip(db: AbstractPowerSyncDatabase, id: string, arrived: boolean) {
  await db.execute('UPDATE trip SET status = ?, ended_at = ? WHERE id = ?', [arrived ? 'arrived' : 'ended', nowIso(), id]);
}

export async function removePlace(db: AbstractPowerSyncDatabase, id: string) {
  await db.execute('UPDATE place SET active = 0 WHERE id = ?', [id]);
}

/** Location sharing on the child's phone. Turning it on records the parent's yes. */
export async function setLocationOn(db: AbstractPowerSyncDatabase, circleId: string, personId: string, on: boolean) {
  if (on) await saveConsent(db, circleId, personId, 'location', 'yes');
  await db.execute('UPDATE ram_profile SET location_on = ?, updated_at = ? WHERE id = ?', [on ? 1 : 0, nowIso(), circleId]);
}

export async function savePassportLine(db: AbstractPowerSyncDatabase, circleId: string, l: { id?: string; section: string; text: string; sources: string[]; status: 'kept' | 'removed'; rule_key?: string | null }) {
  const sources = JSON.stringify(l.sources);
  if (l.id && (await db.getOptional('SELECT id FROM passport_line WHERE id = ?', [l.id])))
    await db.execute('UPDATE passport_line SET text = ?, sources = ?, status = ?, updated_at = ? WHERE id = ?', [l.text, sources, l.status, nowIso(), l.id]);
  else
    await db.execute('INSERT INTO passport_line (id, circle_id, section, text, sources, status, rule_key, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [l.id ?? uuid(), circleId, l.section, l.text, sources, l.status, l.rule_key ?? null, nowIso()]);
}

/** "What we're learning": change one routine item's time after the parent's yes. */
export async function setRoutineTime(db: AbstractPowerSyncDatabase, id: string, timeHm: string) {
  await db.execute('UPDATE routine_item SET time_hm = ?, updated_at = ? WHERE id = ?', [timeHm, nowIso(), id]);
}

/** Adds an item on some days only (such as a weekend nap). */
export async function addRoutineItem(db: AbstractPowerSyncDatabase, circleId: string, item: { time_hm: string; label: string; icon: string; days: string }) {
  await db.execute(
    `INSERT INTO routine_item (id, circle_id, time_hm, label, icon, earns_star, days, active, version, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, 1, 1, ?)`,
    [uuid(), circleId, item.time_hm, item.label, item.icon, item.days, nowIso()],
  );
}
