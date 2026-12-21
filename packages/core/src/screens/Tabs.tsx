import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Switch, useWindowDimensions, View } from 'react-native';
import { useQuery, useStatus } from '@powersync/react';
import { useApp, useCircle, usePending } from '../app/AppContext';
import { useIntro } from '../app/Intro';
import { PermissionsButton } from './Permissions';
import { Button, Card, Chip, Chips, Divider, Field, Gap, Label, Notice, Row, Screen, T, Buttons } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { colors, WEB_SWITCH } from '../theme';
import { ago, clock, Ev, parseJson, starsToday, starsTotal, todaysRoutine } from '../logic/day';
import { iconFor } from '../logic/icons';
import { findTime, hm, minutesOf, showTime, CalmStep } from '../logic/parser';
import { addPerson, saveConsent, updateMembership } from '../data/actions';
import { shiftText, WEEK_DAYS } from '../logic/care';
import { ApiError } from '../data/api';
import { describe, useCircleData, WeekCard } from './ParentHome';
import { aiTimings } from '../logic/interpret';
import { Replies, SessionCard } from './Session';
import { Info } from '../ui/page';
import type { HelpKey } from '../logic/helpText';

// ---------- The child's tab ----------

export function RamTab() {
  const { go } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const { width } = useWindowDimensions();
  const profile = useQuery<{ name: string; age: number | null; loves: string | null; about: string | null; hard: string | null; helps: string | null }>('SELECT * FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const plan = useQuery<{ steps: string; avoid: string | null; version: number | null }>('SELECT steps, avoid, version FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const places = useQuery<{ n: number }>('SELECT count(*) AS n FROM place WHERE circle_id = ?', [c.circleId ?? '']);
  const media = useQuery<{ n: number }>('SELECT count(*) AS n FROM media WHERE circle_id = ?', [c.circleId ?? '']);
  const p = profile.data[0];
  const steps = parseJson<CalmStep[]>(plan.data[0]?.steps, []);
  const routine = todaysRoutine(d.routine);
  const sessionCount = d.events.filter((e) => e.kind === 'session').length;
  const ram = c.ramName;
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const cols = width >= 900 ? 4 : width >= 560 ? 3 : 2;
  const [hovered, setHovered] = useState<string | null>(null);

  const tiles: Array<{ key: string; icon: string; label: string; sub: string; help: HelpKey; route: string; tint: string }> = [
    { key: 'profile', icon: '🙂', label: 'Profile', sub: p?.age ? `${p.age} years` : 'Name, likes, needs', help: 'profile', route: 'editProfile', tint: colors.tint },
    { key: 'timeline', icon: '🕒', label: 'Timeline', sub: 'Everything logged', help: 'timeline', route: 'timeline', tint: colors.lavender },
    { key: 'routine', icon: '☀️', label: 'Usual day', sub: n(routine.length, 'activity', 'activities'), help: 'routine', route: 'editRoutine', tint: colors.mint },
    { key: 'plan', icon: '🌿', label: 'Calm plan', sub: steps.length ? n(steps.length, 'step', 'steps') : 'Not set yet', help: 'calmPlan', route: 'editCalmPlan', tint: colors.mint },
    { key: 'learning', icon: '✨', label: "What we're learning", sub: `${c.child.His} real day, nights, what helps`, help: 'learning', route: 'learning', tint: colors.lavender },
    { key: 'progress', icon: '📈', label: 'Month by month', sub: 'Calm days, stars, trends', help: 'progress', route: 'progress', tint: colors.lavender },
    { key: 'passport', icon: '📘', label: 'Care Passport', sub: 'For doctors, school', help: 'passport', route: 'passport', tint: colors.tint },
    { key: 'places', icon: '📍', label: 'Safe places', sub: places.data[0]?.n ? n(places.data[0].n, 'place', 'places') : 'Add home, school', help: 'places', route: 'places', tint: colors.rose },
    { key: 'media', icon: '🖼️', label: 'Photos & music', sub: media.data[0]?.n ? n(media.data[0].n, 'item', 'items') : `${ram}'s space`, help: 'media', route: 'media', tint: colors.lavender },
    { key: 'sessions', icon: '🧩', label: 'Sessions', sub: sessionCount ? `${sessionCount} this week` : 'Therapy, classes', help: 'sessions', route: 'sessions', tint: colors.mint },
    { key: 'help-card', icon: '🪪', label: 'Help card', sub: 'For strangers', help: 'helpCard', route: 'helpCard', tint: colors.tint },
    { key: 'rewards', icon: '🎁', label: 'Rewards', sub: `${starsTotal(d.events)} stars this week`, help: 'rewards', route: 'editReward', tint: colors.rose },
  ];

  return (
    <Screen>
      <View style={{ backgroundColor: colors.pri, borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <T bold style={{ color: colors.pri, fontSize: 26, lineHeight: 30 }}>{(p?.name ?? ram).slice(0, 1).toUpperCase()}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T bold numberOfLines={1} style={{ color: '#fff', fontSize: 22, lineHeight: 28 }}>{p?.name ?? ram}{p?.age ? `, ${p.age}` : ''}</T>
          {p?.loves ? <T small numberOfLines={2} style={{ color: '#E3E7F7' }}>Loves {p.loves}</T> : null}
        </View>
        <View style={{ alignItems: 'center' }}>
          <T bold style={{ color: '#EFDBA5', fontSize: 22 }}>★ {starsToday(d.events)}</T>
          <T small style={{ color: '#E3E7F7', fontSize: 12 }}>today</T>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 }}>
        {tiles.map((t) => (
          <View key={t.key} style={{ width: `${100 / cols}%`, padding: 6, zIndex: hovered === t.key ? 20 : 0 }}>
            <Pressable
              testID={`open-${t.key}`}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              onPress={() => go(t.route)}
              style={({ pressed }) => ({
                backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: pressed ? colors.pri : colors.line,
                padding: 14, minHeight: 132, gap: 8, opacity: pressed ? 0.9 : 1,
                shadowColor: '#0B2A55', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1,
              })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <T maxFontSizeMultiplier={1} style={{ fontSize: 28, lineHeight: 34 }}>{t.icon}</T>
                </View>
                <Info k={t.help} ram={ram} testID={`info-tile-${t.key}`} onHover={(on) => setHovered(on ? t.key : null)} />
              </View>
              <View>
                <T bold numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ fontSize: 16, lineHeight: 21 }}>{t.label}</T>
                <T small mut numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 13, lineHeight: 18 }}>{t.sub}</T>
              </View>
            </Pressable>
          </View>
        ))}
      </View>

      <WeekCard events={d.events} ram={c.child} always />
    </Screen>
  );
}

export function Timeline() {
  const { back } = useApp();
  const c = useCircle();
  const pending = usePending();
  const events = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND kind <> 'star' AND kind <> 'sos_step' ORDER BY at DESC LIMIT 200", [c.circleId ?? '']);
  let lastDay = '';
  return (
    <Screen>
      <Top title={`${c.ramName}'s timeline`} help="timeline" />
      {events.data.length === 0 ? <T mut>Nothing yet. Tap Talk on the home screen to start.</T> : null}
      {events.data.map((e) => {
        const day = e.at ? new Date(e.at).toDateString() : '';
        const header = day !== lastDay ? day : null;
        lastDay = day;
        return (
          <View key={e.id}>
            {header ? <Label>{new Date(e.at!).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</Label> : null}
            <Row style={{ paddingVertical: 6, alignItems: 'flex-start' }}>
              <T mut style={{ width: 78 }}>{clock(e.at)}</T>
              <View style={{ flex: 1 }}>
                <T style={e.kind === 'hard_moment' || e.kind === 'sos_open' ? { color: colors.sos } : e.kind === 'said' ? { fontStyle: 'italic', color: colors.mut } : undefined}>{describe(e)}</T>
                <T small mut>{e.by_name ? `by ${e.by_name}` : ''}{pending.has(e.id) ? ' · waiting to send' : ''}</T>
              </View>
            </Row>
          </View>
        );
      })}
    </Screen>
  );
}

// ---------- Care circle ----------

export function CircleTab() {
  const { go, db } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const isOwner = c.role === 'owner';
  return (
    <Screen>
      <HelpLabel help="circle">People in {c.ramName}'s circle</HelpLabel>
      <T mut>Each person has their own sign-in and sees only what they need.</T>
      {d.members.map((m) => (
        <Card key={m.id} testID={`member-${m.display_name}`}>
          <Row>
            <View style={{ flex: 1 }}>
              <T bold>{m.display_name}{m.person_id === c.actor?.personId ? ' (you)' : ''}</T>
              <T small mut>{m.role === 'ram' ? `${c.ramName} (${c.child.his} own phone)` : m.role === 'owner' ? 'Parent · set up the circle' : m.role === 'caregiver' ? `Caregiver · ${shiftText(m)}` : m.role === 'centre' ? `${m.relation || 'Therapist or centre'}` : m.relation ?? m.role}{m.status === 'invited' ? ' · invited, not signed in yet' : ''}</T>
              {m.phone ? <T small mut>{m.phone}</T> : null}
              {m.role !== 'ram' && (isOwner || m.person_id === c.actor?.personId) ? (
                <Pressable accessibilityRole="button" onPress={() => go('editMember', { id: m.id })} testID={`edit-member-${m.display_name}`} style={{ paddingVertical: 6 }}>
                  <T bold style={{ color: colors.pri }}>Change name or number</T>
                </Pressable>
              ) : null}
            </View>
            {m.role !== 'ram' && (isOwner || m.person_id === c.actor?.personId) ? (
              <View style={{ alignItems: 'center' }}>
                <Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={m.alerts_on === 1} onValueChange={(v) => { if (db) updateMembership(db, m.id, { alerts_on: v ? 1 : 0 }); }} />
                <T small mut>SOS alerts</T>
              </View>
            ) : null}
          </Row>
        </Card>
      ))}
      {isOwner ? <Button testID="add-family" label="Add family member" icon="➕" onPress={() => go('addFamily', { role: 'family' })} /> : null}
      {isOwner ? <Button testID="add-caregiver" variant="secondary" label="Add a caregiver or therapist" icon="🤝" onPress={() => go('addFamily', { role: 'caregiver' })} /> : null}
      <Button testID="setup-ram-phone" variant="secondary" label={`Set up ${c.ramName}'s phone`} icon="📱" onPress={() => go('ramPhone')} />
      <Notice>Caregivers see {c.ramName}'s day only around their shift. Therapists and centres see only the help card, the calm plan and their own sessions.</Notice>
    </Screen>
  );
}

export function AddFamily() {
  const { db, back, route } = useApp();
  const c = useCircle();
  const [role, setRole] = useState<'family' | 'caregiver' | 'centre'>((route.params?.role as 'family' | 'caregiver' | 'centre') ?? 'family');
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('mother');
  const [mobile, setMobile] = useState('');
  const [shift, setShift] = useState({ start: '9:00 am', end: '5:00 pm', days: ['mon', 'tue', 'wed', 'thu', 'fri'] });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim() && mobile.replace(/\D/g, '').length >= 10;
  const roleWord = role === 'family' ? 'family member' : role === 'caregiver' ? 'caregiver' : 'therapist or centre';
  const save = async () => {
    if (!db || !c.circleId) { setError(`Still getting ${c.ramName}'s circle ready. Please try again in a moment.`); return; }
    setError(null);
    let extra = {};
    if (role === 'caregiver') {
      const s = findTime(shift.start); const e = findTime(shift.end);
      if (!s || !e) { setError('Please type the shift times like 9:00 am and 5:00 pm.'); return; }
      extra = { shift_start: hm(s.minutes), shift_end: hm(e.minutes), shift_days: shift.days.join(',') };
    }
    try {
      await addPerson(db, c.circleId, { name: name.trim(), relation: role === 'family' ? relation : role === 'caregiver' ? 'caregiver' : relation, mobile: mobile.trim(), role, ...extra });
      setSaved(true);
    } catch (e) {
      setError(`Could not add ${name.trim()}: ${e instanceof Error ? e.message : 'please try again'}.`);
    }
  };
  return (
    <Screen>
      <Top title={`Add someone to ${c.ramName}'s circle`} help="addFamily" />
      {saved ? (
        <>
          <Card tint={colors.okTint}><T style={{ color: colors.ok }}>{role === 'family'
            ? `${name} is added. When they sign in with ${mobile}, they will see ${c.ramName}'s circle. They also get SOS alerts.`
            : role === 'caregiver'
              ? `${name} is added. When they sign in with ${mobile}, they see ${c.ramName}'s day, calm plan and help card, only around their shift (${shiftText({ shift_start: findTime(shift.start) ? hm(findTime(shift.start)!.minutes) : null, shift_end: findTime(shift.end) ? hm(findTime(shift.end)!.minutes) : null, shift_days: shift.days.join(',') })}).`
              : `${name} is added. When they sign in with ${mobile}, they can add therapy sessions and see ${c.ramName}'s help card and calm plan. Nothing else.`}</T></Card>
          <Button label="Done" onPress={back} />
        </>
      ) : (
        <>
          <Chips>
            <Chip testID="role-family" label="Family" on={role === 'family'} onPress={() => setRole('family')} />
            <Chip testID="role-caregiver" label="Caregiver" on={role === 'caregiver'} onPress={() => setRole('caregiver')} />
            <Chip testID="role-centre" label="Therapist or centre" on={role === 'centre'} onPress={() => { setRole('centre'); setRelation('Speech therapist'); }} />
          </Chips>
          <T small mut>{role === 'family' ? 'Sees everything about ' + c.ramName + ' and gets SOS alerts.'
            : role === 'caregiver' ? `Sees ${c.ramName}'s day, calm plan and help card, only around their shift. Sends you a summary at the end.`
            : `Adds therapy sessions and sees the help card and calm plan. Nothing else.`}</T>
          <Field testID="family-name" label={role === 'family' ? `What does ${c.ramName} call them?` : 'Name'} value={name} onChangeText={setName} placeholder={role === 'family' ? 'Mum' : role === 'caregiver' ? 'Lakshmi' : 'Dr. Meera'} />
          {role === 'family' ? (
            <>
              <Label>Who are they?</Label>
              <Chips>{['mother', 'father', 'sister', 'brother', 'grandparent', 'guardian'].map((r) => <Chip key={r} label={r[0].toUpperCase() + r.slice(1)} on={relation === r} onPress={() => setRelation(r)} />)}</Chips>
            </>
          ) : role === 'centre' ? (
            <Field testID="centre-kind" label="What do they do?" value={relation} onChangeText={setRelation} placeholder="Speech therapist" />
          ) : (
            <>
              <Row>
                <View style={{ flex: 1 }}><Field testID="shift-start" label="Shift starts" value={shift.start} onChangeText={(v) => setShift({ ...shift, start: v })} /></View>
                <View style={{ flex: 1 }}><Field testID="shift-end" label="Shift ends" value={shift.end} onChangeText={(v) => setShift({ ...shift, end: v })} /></View>
              </Row>
              <Label>Days</Label>
              <Chips>{WEEK_DAYS.map(([k, l]) => <Chip key={k} label={l} on={shift.days.includes(k)} onPress={() => setShift({ ...shift, days: shift.days.includes(k) ? shift.days.filter((x) => x !== k) : [...shift.days, k] })} />)}</Chips>
            </>
          )}
          <Field testID="family-mobile" label="Their mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="98765 43210" />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="family-save" label={`Add ${roleWord}`} disabled={!valid} onPress={save} />
          <T small mut>We send them a text when you're online. Works offline too: it sends later.</T>
        </>
      )}
    </Screen>
  );
}

export function RamPhone() {
  const { api, back } = useApp();
  const c = useCircle();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    if (!c.circleId) return;
    setBusy(true); setError(null);
    try { setCode((await api.ramPairing(c.circleId)).code); } catch (e) { setError(e instanceof ApiError ? e.message : 'Please try again.'); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Top title={`Set up ${c.ramName}'s phone`} help="ramPhone" />
      <T>1. Install SamalaCare on {c.ramName}'s phone.</T>
      <T>2. Open it and tap "Link this device with a code".</T>
      <T>3. Type the code below. It works for 15 minutes.</T>
      {code ? (
        <Card style={{ alignItems: 'center' }} testID="pair-code-card"><T style={{ fontSize: 40, letterSpacing: 10 }} bold>{code}</T></Card>
      ) : (
        <Button testID="make-pair-code" label="Show a code" busy={busy || !c.circleId} onPress={make} />
      )}
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <T small mut>This needs internet once. After that, {c.ramName}'s phone works offline. It shows only {c.child.his} own screen: now and next, {c.child.his} stars and {c.child.his} calm corner.</T>
    </Screen>
  );
}

/** The child's own yes, asked with pictures, when the family is ready. */
export function RamConsent() {
  const { db, back } = useApp();
  const c = useCircle();
  const [done, setDone] = useState<string | null>(null);
  const answer = async (a: 'yes' | 'later' | 'no', label: string) => {
    if (db && c.circleId && c.actor) await saveConsent(db, c.circleId, c.actor.personId, 'ram_overall', a);
    setDone(label);
  };
  return (
    <Screen>
      <Top title={`Ask ${c.ramName}, with pictures`} help="ramConsent" />
      <T mut>Sit with {c.ramName} and show {c.child.him} this screen. Read it to {c.child.him} slowly.</T>
      <Card style={{ alignItems: 'center', padding: 20 }}>
        <T style={{ fontSize: 48 }}>👨‍👩‍👦 📱 ⭐</T>
        <T large center>Your family writes about your day here. It helps everyone help you. Is that okay?</T>
      </Card>
      {done ? <Card tint={colors.okTint}><T>Saved: {done}. Thank you.</T></Card> : (
        <Buttons>
          <Button big label="👍 Yes" onPress={() => answer('yes', 'Yes')} />
          <Button big variant="secondary" label="👎 No" onPress={() => answer('no', 'No')} />
        </Buttons>
      )}
      {!done ? <Button variant="ghost" label="Not now" onPress={() => answer('later', 'Later')} /> : <Button label="Done" onPress={back} />}
    </Screen>
  );
}

// ---------- More ----------

export function MoreTab() {
  const { session, signOut, go, settings, setSetting, services, serverUrl } = useApp();
  const c = useCircle();
  const status = useStatus();
  const pending = usePending();
  const methods = session?.person.sign_in_methods ?? [];
  const intro = useIntro();
  return (
    <Screen>
      <Card>
        <HelpLabel help="signIn">Your sign-in</HelpLabel>
        <T bold>{c.myName}</T>
        {methods.filter((m) => !m.is_backup).map((m) => <T key={m.masked}>{m.kind === 'mobile' ? 'Mobile' : 'Email'}: {m.masked}</T>)}
        <T>Backup email: {c.me?.backup_email ?? session?.person.backup_email ?? 'not added'}</T>
        <T small mut>Person ID {c.me?.person_code ?? session?.person.person_code} · never changes</T>
        <T small mut>{c.ramName}'s record belongs to this ID, not to a phone number.</T>
        {!(c.me?.backup_email ?? session?.person.backup_email) ? <Button variant="ghost" label="Add a backup email" onPress={() => go('backup')} /> : null}
        <Button testID="change-mobile" variant="ghost" label="Change my mobile number" onPress={() => go('changeMobile')} />
        <Button testID="change-pin" variant="ghost" label={session?.person.has_pin ? 'Change my PIN' : 'Make a PIN for quick log-in'} onPress={() => go('pin')} />
        <Button testID="sign-out-top" variant="secondary" icon="🚪" label="Log out of this device" onPress={() => signOut()} />
      </Card>

      <Card>
        <HelpLabel help="voice">Voice</HelpLabel>
        <Row><T style={{ flex: 1 }}>Read questions aloud</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={settings.readAloud} onValueChange={(v) => setSetting('readAloud', v)} /></Row>
      </Card>

      {services.chime && c.role !== 'caregiver' ? (
        <Card>
          <HelpLabel help="cues">Gentle reminders</HelpLabel>
          <Row><T style={{ flex: 1 }}>A chime when I'm up, and a midday catch-up</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="cues" value={settings.cues} onValueChange={(v) => setSetting('cues', v)} /></Row>
          <T small mut>Two a day at most, never at night. Skipped in the morning if you already added a note.</T>
        </Card>
      ) : null}

      {services.lockScreen ? (
        <Card>
          <HelpLabel help="lockScreen">Lock screen</HelpLabel>
          <Row><T style={{ flex: 1 }}>SOS card on my lock screen</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="sos-on-lock" value={settings.sosOnLock} onValueChange={(v) => setSetting('sosOnLock', v)} /></Row>
          <T small mut>A quiet card stays on your lock screen. Tap it to open {c.ramName}'s calm plan straight away, even with no internet.</T>
        </Card>
      ) : null}

      {services.ai ? <AiCard /> : null}

      <PhoneCheck />

      <Card>
        <HelpLabel help="sync">Sync</HelpLabel>
        <T>{status.connected ? 'Online' : 'Offline'} · last synced {status.lastSyncedAt ? ago(status.lastSyncedAt.toISOString()) : 'not yet'}</T>
        <T testID="sync-outbox" bold style={{ color: pending.size ? colors.waiting : colors.ok }}>
          {!pending.checked ? 'Checking what is waiting to send…' : pending.size ? `${pending.size} change${pending.size === 1 ? '' : 's'} on this phone waiting to send` : 'Everything from this phone has been sent'}
        </T>
        <T small mut>Server: {serverUrl.replace(/^https?:\/\//, '')}</T>
        <T small mut>Everything on this phone keeps working with no internet. Changes send by themselves later.</T>
      </Card>

      <Card>
        <T bold large>Permissions</T>
        <T small mut>See what this {services.platform === 'web' ? 'browser' : 'phone'} lets SamalaCare use: notifications, microphone, camera and location.</T>
        <PermissionsButton variant="secondary" />
      </Card>

      <PrivacyCard serverUrl={serverUrl} />

      <Card>
        <HelpLabel help="appAbout">About</HelpLabel>
        <T small>SamalaCare holds your family's own know-how about {c.ramName}. It gives no medical advice and is not a medical service.</T>
        <T small>For a copy of your data, or to delete it, email the SamalaCare support team.</T>
        {intro.available ? <Button testID="intro-replay-more" variant="ghost" icon="▶️" label="Watch the 90-second intro again" onPress={intro.show} /> : null}
      </Card>
      <Button testID="sign-out" variant="secondary" label="Log out of this device" onPress={() => signOut()} />
      <T testID="app-version" small mut center>SamalaCare · version {services.appVersion}</T>
    </Screen>
  );
}

function AiCard() {
  const { services, settings, setSetting, serverUrl } = useApp();
  const ai = services.ai!;
  const [state, setState] = useState<'missing' | 'downloading' | 'ready' | 'unsupported'>('missing');
  const [reason, setReason] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    ai.supported().then((s) => {
      if (!s.ok) { setState('unsupported'); setReason(s.reason ?? null); return; }
      ai.status().then(setState);
    });
  }, [ai]);
  const download = async () => {
    setState('downloading');
    try { await ai.download(`${serverUrl}/models/samalacare-model.litertlm`, setProgress); setState('ready'); }
    catch (e) { setState('missing'); setReason(e instanceof Error ? e.message : 'Download failed. Try again on Wi-Fi.'); }
  };
  return (
    <Card>
      <HelpLabel help="smallAi">{services.platform === 'web' ? 'Small AI in this browser' : 'Small AI on this phone'}</HelpLabel>
      {state === 'unsupported' ? <T small>{reason ?? 'This device is not strong enough for the small AI. Talk still works: it is sorted by the built-in reader.'}</T> : null}
      {state === 'missing' ? (
        services.platform === 'web'
          ? <><T small>Download once ({ai.downloadLabel ?? 'about 700 MB'}). It stays in this browser and then works with no internet. Best on a computer with Chrome or Edge.</T><Button testID="ai-download" label="Download the small AI" variant="secondary" onPress={download} /></>
          : <><T small>Download once, over Wi-Fi ({ai.downloadLabel ?? 'about 550 MB'}). Then it works with no internet.</T><Button testID="ai-download" label="Download on Wi-Fi" variant="secondary" onPress={download} /></>
      ) : null}
      {state === 'downloading' ? <T small>Downloading… {Math.round(progress * 100)}%</T> : null}
      {state === 'ready' ? <Row><T style={{ flex: 1 }}>Use the small AI for talk</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={settings.aiEnabled} onValueChange={(v) => setSetting('aiEnabled', v)} /></Row> : null}
      {reason && state !== 'unsupported' ? <T small style={{ color: colors.sos }}>{reason}</T> : null}
      <Divider />
      <T small mut>SOS and the calm plan never use AI.</T>
    </Card>
  );
}

export { Gap };

// ---------- PIN ----------

export function ChangePin() {
  const { api, back, session, updateSession } = useApp();
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const digits = (t: string) => t.replace(/\D/g, '').slice(0, 6);
  const style = { fontSize: 28, letterSpacing: 10, textAlign: 'center' as const };
  const save = async () => {
    if (pin !== pin2) { setError("The two PINs don't match. Please type them again."); setPin(''); setPin2(''); return; }
    setBusy(true); setError(null);
    try {
      const person = await api.setPin(pin);
      if (session) await updateSession({ person: { ...session.person, ...person } });
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Top title={session?.person.has_pin ? 'Change my PIN' : 'Make a PIN'} help="pin" />
      {done ? (
        <>
          <Card tint={colors.okTint}><T style={{ color: colors.ok }}>Your PIN is saved. Next time, log in with your number and this PIN.</T></Card>
          <Button label="Done" onPress={back} />
        </>
      ) : (
        <>
          <T mut>Choose 4 to 6 numbers. You use it with your mobile number or email to log in on any phone or computer.</T>
          <Field testID="new-pin" label="New PIN" value={pin} onChangeText={(t) => setPin(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={6} style={style} />
          <Field testID="new-pin-2" label="Type it again" value={pin2} onChangeText={(t) => setPin2(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={6} style={style} onSubmitEditing={save} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="save-pin" label="Save PIN" busy={busy} disabled={pin.length < 4 || pin2.length < 4} onPress={save} />
        </>
      )}
    </Screen>
  );
}

export function Sessions() {
  const { back, go } = useApp();
  const c = useCircle();
  const sessions = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND kind = 'session' ORDER BY at DESC LIMIT 30", [c.circleId ?? '']);
  return (
    <Screen>
      <Top title={`${c.ramName}'s sessions`} help="sessions" />
      <Button testID="add-session" icon="📝" label="Add a session" onPress={() => go('session')} />
      {sessions.data.length === 0 ? <T mut>No sessions yet. Therapists you add in Care circle can add their own.</T> : null}
      {sessions.data.map((e) => (
        <View key={e.id} style={{ gap: 4 }}>
          <SessionCard e={e} />
          <Replies e={e} canReply={e.by_person_id !== c.actor?.personId} />
        </View>
      ))}
    </Screen>
  );
}

/** This phone's tier (from the build plan), and, with the person's yes, sending its details to set the minimum phone. */
function PhoneCheck() {
  const { services, api, settings, setSetting } = useApp();
  const c = useCircle();
  const [facts, setFacts] = useState<Awaited<ReturnType<NonNullable<typeof services.deviceFacts>>> | null>(null);
  const [aiOk, setAiOk] = useState<boolean | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    services.deviceFacts?.().then(setFacts).catch(() => undefined);
    services.ai?.supported().then((s) => setAiOk(s.ok)).catch(() => setAiOk(false));
  }, [services]);
  async function report() {
    if (!facts) return;
    const runs = aiTimings.length;
    try {
      await api.call('/api/devices/report', {
        id: facts.id, platform: facts.platform, model: facts.model, os_version: facts.osVersion, ram_gb: facts.ramGb, free_gb: facts.freeGb,
        abi64: facts.abi64, tier, app_version: services.appVersion, ai_runs: runs,
        ai_avg_ms: runs ? Math.round(aiTimings.reduce((a, b) => a + b, 0) / runs) : null, ai_max_ms: runs ? Math.max(...aiTimings) : null,
      });
      setSent('Sent. Thank you for helping.');
    } catch { setSent('Could not send now. It tries again next time.'); }
  }
  const reported = React.useRef(false);
  useEffect(() => { if (facts && settings.shareDevice && !reported.current && services.platform !== 'web') { reported.current = true; report(); } }); // keep the numbers fresh
  if (!facts || services.platform === 'web') return null;
  const ram = facts.ramGb ?? 0;
  const api_ = facts.apiLevel ?? 0;
  const tier = aiOk || (ram >= 5.3 && api_ >= 30 && facts.abi64 !== false && (facts.freeGb ?? 99) >= 4) ? 'Full'
    : ram >= 3.5 && api_ >= 29 ? 'Standard' : ram >= 2.8 && api_ >= 29 ? "Child's phone" : 'Not supported';
  const tierText: Record<string, string> = {
    Full: 'Everything works here, including the small AI with no internet.',
    Standard: 'Everything works offline. Talk is sorted by the built-in reader instead of the small AI.',
    "Child's phone": `Good for ${c.ramName}'s own screen, calm screen, media and help card.`,
    'Not supported': 'This phone is below the minimum. Some things may be slow or not work.',
  };
  return (
    <Card testID="phone-check">
      <HelpLabel help="thisPhone">This phone</HelpLabel>
      <T bold>{tier}</T>
      <T small>{tierText[tier]}</T>
      <T small mut>{facts.model} · {facts.osVersion} · {facts.ramGb ? `${facts.ramGb.toFixed(1)} GB memory` : ''}{facts.freeGb ? ` · ${facts.freeGb.toFixed(1)} GB free` : ''}</T>
      <Row><T small style={{ flex: 1 }}>Help set the minimum phone: send this phone's model, memory and how long the small AI takes (nothing about {c.ramName})</T>
        <Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="phone-report" value={settings.shareDevice} onValueChange={(v) => { setSetting('shareDevice', v); if (v) report(); }} /></Row>
      {sent ? <T small mut>{sent}</T> : null}
    </Card>
  );
}

/** What SamalaCare keeps, and who to write to for a copy or to delete it. */
function PrivacyCard({ serverUrl }: { serverUrl: string }) {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${serverUrl.replace(/\/+$/, '')}/api/info`).then((r) => r.json()).then((j: { contact_email?: string }) => { if (live) setEmail(j.contact_email || null); }).catch(() => undefined);
    return () => { live = false; };
  }, [serverUrl]);
  return (
    <Card testID="privacy">
      <HelpLabel help="privacy">Privacy and your data</HelpLabel>
      <T small>Only your care circle sees your family's information, each person only their part. The small AI runs on this phone. Location history is deleted after 30 days.</T>
      {email ? <T small>To get a copy of your family's information, or to have it deleted, write to <T small bold>{email}</T>.</T> : null}
      <Button variant="secondary" label="Read the privacy page" onPress={() => Linking.openURL(`${serverUrl.replace(/\/+$/, '')}/privacy`)} />
    </Card>
  );
}
