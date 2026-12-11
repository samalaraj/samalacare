import React, { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { useQuery, useStatus } from '@powersync/react';
import { useApp, useCircle, usePending } from '../app/AppContext';
import { Button, Card, Chip, Chips, Divider, Field, Gap, Label, Notice, Row, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { ago, clock, Ev, parseJson, starsToday, starsTotal, todaysRoutine } from '../logic/day';
import { iconFor } from '../logic/icons';
import { minutesOf, showTime, CalmStep } from '../logic/parser';
import { addFamilyMember, saveConsent, updateMembership } from '../data/actions';
import { ApiError } from '../data/api';
import { describe, useCircleData } from './ParentHome';

// ---------- Ram tab ----------

export function RamTab() {
  const { go } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const profile = useQuery<{ name: string; age: number | null; loves: string | null; about: string | null; hard: string | null; helps: string | null }>('SELECT * FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const plan = useQuery<{ steps: string; avoid: string | null; version: number | null }>('SELECT steps, avoid, version FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const p = profile.data[0];
  const steps = parseJson<CalmStep[]>(plan.data[0]?.steps, []);
  const routine = todaysRoutine(d.routine);

  return (
    <Screen>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <T title>{p?.name ?? c.ramName}{p?.age ? `, ${p.age}` : ''}</T>
            {p?.loves ? <T>Loves {p.loves}</T> : null}
          </View>
          <T bold style={{ color: colors.star, fontSize: 20 }}>★ {starsToday(d.events)}</T>
        </Row>
        {p?.about ? <T small mut numberOfLines={3}>{p.about}</T> : null}
        <Button variant="ghost" label="Edit profile" onPress={() => go('editProfile')} />
      </Card>

      <Card onPress={() => go('timeline')} testID="open-timeline">
        <Row><View style={{ flex: 1 }}><T bold>Timeline</T><T small mut>Everything logged, newest first</T></View><T bold style={{ color: colors.pri }}>Open</T></Row>
      </Card>

      <Card>
        <Label>Usual day</Label>
        {routine.map((i) => (
          <Row key={i.id}><T mut style={{ width: 78 }}>{showTime(minutesOf(i.time_hm))}</T><T>{iconFor(i.icon)}</T><T style={{ flex: 1 }}>{i.label}</T>{i.earns_star ? <T style={{ color: colors.star }}>★</T> : null}</Row>
        ))}
        <Button variant="ghost" label="Change the usual day" onPress={() => go('editRoutine')} testID="edit-routine" />
      </Card>

      <Card>
        <Label>Calm plan (for SOS)</Label>
        {steps.map((s, i) => <T key={i}>{i + 1}. {s.title}</T>)}
        {plan.data[0]?.avoid ? <T small mut>Avoid: {plan.data[0].avoid}</T> : null}
        <T small mut>On every phone in the circle. Works with no internet. Version {plan.data[0]?.version ?? 1}.</T>
        <Button variant="ghost" label="Change the calm plan" onPress={() => go('editCalmPlan')} testID="edit-plan" />
      </Card>

      <Card onPress={() => go('helpCard')} testID="open-help-card">
        <Row><View style={{ flex: 1 }}><T bold>Help card for strangers</T><T small mut>Lock screen of {c.ramName}'s phone, and a QR code for his bag</T></View><T bold style={{ color: colors.pri }}>Open</T></Row>
      </Card>

      <Card>
        <Label>Stars and reward</Label>
        <T>{d.reward ? `${d.reward.stars} stars in a day = ${d.reward.name}` : 'No reward yet'}</T>
        <T small mut>{starsTotal(d.events)} stars this week. Stars are never taken away.</T>
        <Button variant="ghost" label="Change the reward" onPress={() => go('editReward')} />
      </Card>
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
      <Row><Button variant="ghost" label="‹ Back" onPress={back} /></Row>
      <T title>{c.ramName}'s timeline</T>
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
      <T title>{c.ramName}'s care circle</T>
      <T mut>Each person has their own sign-in and sees only what they need.</T>
      {d.members.map((m) => (
        <Card key={m.id} testID={`member-${m.display_name}`}>
          <Row>
            <View style={{ flex: 1 }}>
              <T bold>{m.display_name}{m.person_id === c.actor?.personId ? ' (you)' : ''}</T>
              <T small mut>{m.role === 'ram' ? `${c.ramName} himself` : m.role === 'owner' ? 'Parent · set up the circle' : m.relation ?? m.role}{m.status === 'invited' ? ' · invited, not signed in yet' : ''}</T>
              {m.phone ? <T small mut>{m.phone}</T> : null}
              {m.role !== 'ram' && (isOwner || m.person_id === c.actor?.personId) ? (
                <Pressable accessibilityRole="button" onPress={() => go('editMember', { id: m.id })} testID={`edit-member-${m.display_name}`} style={{ paddingVertical: 6 }}>
                  <T bold style={{ color: colors.pri }}>Change name or number</T>
                </Pressable>
              ) : null}
            </View>
            {m.role !== 'ram' && (isOwner || m.person_id === c.actor?.personId) ? (
              <View style={{ alignItems: 'center' }}>
                <Switch value={m.alerts_on === 1} onValueChange={(v) => { if (db) updateMembership(db, m.id, { alerts_on: v ? 1 : 0 }); }} />
                <T small mut>SOS alerts</T>
              </View>
            ) : null}
          </Row>
        </Card>
      ))}
      {isOwner ? <Button testID="add-family" label="Add family member" icon="➕" onPress={() => go('addFamily')} /> : null}
      <Button testID="setup-ram-phone" variant="secondary" label={`Set up ${c.ramName}'s phone`} icon="📱" onPress={() => go('ramPhone')} />
      <Notice>Caregivers, therapists and centres join in the next phase, with their own shift-time view.</Notice>
    </Screen>
  );
}

export function AddFamily() {
  const { db, back } = useApp();
  const c = useCircle();
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('mother');
  const [mobile, setMobile] = useState('');
  const [saved, setSaved] = useState(false);
  const valid = name.trim() && mobile.replace(/\D/g, '').length >= 10;
  return (
    <Screen>
      <Row><Button variant="ghost" label="‹ Back" onPress={back} /></Row>
      <T title>Add family member</T>
      {saved ? (
        <>
          <Card tint={colors.okTint}><T style={{ color: colors.ok }}>{name} is added. When they sign in with {mobile}, they will see {c.ramName}'s circle. They also get SOS alerts.</T></Card>
          <Button label="Done" onPress={back} />
        </>
      ) : (
        <>
          <Field testID="family-name" label={`What does ${c.ramName} call them?`} value={name} onChangeText={setName} placeholder="Mum" />
          <Label>Who are they?</Label>
          <Chips>{['mother', 'father', 'sister', 'brother', 'grandparent', 'guardian'].map((r) => <Chip key={r} label={r[0].toUpperCase() + r.slice(1)} on={relation === r} onPress={() => setRelation(r)} />)}</Chips>
          <Field testID="family-mobile" label="Their mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="98765 43210" />
          <Button testID="family-save" label="Add" disabled={!valid} onPress={async () => {
            if (!db || !c.circleId) return;
            await addFamilyMember(db, c.circleId, { name: name.trim(), relation, mobile: mobile.trim() });
            setSaved(true);
          }} />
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
      <Row><Button variant="ghost" label="‹ Back" onPress={back} /></Row>
      <T title>Set up {c.ramName}'s phone</T>
      <T>1. Install SamalaCare on {c.ramName}'s phone.</T>
      <T>2. Open it and tap "Link this device with a code".</T>
      <T>3. Type the code below. It works for 15 minutes.</T>
      {code ? (
        <Card style={{ alignItems: 'center' }} testID="pair-code-card"><T style={{ fontSize: 40, letterSpacing: 10 }} bold>{code}</T></Card>
      ) : (
        <Button testID="make-pair-code" label="Show a code" busy={busy || !c.circleId} onPress={make} />
      )}
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <T small mut>This needs internet once. After that, {c.ramName}'s phone works offline. It shows only his own screen: now and next, his stars and his calm corner.</T>
    </Screen>
  );
}

/** Ram's own yes, asked with pictures, when the family is ready. */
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
      <Row><Button variant="ghost" label="‹ Back" onPress={back} /></Row>
      <T title>Ask {c.ramName}, with pictures</T>
      <T mut>Sit with {c.ramName} and show him this screen. Read it to him slowly.</T>
      <Card style={{ alignItems: 'center', padding: 20 }}>
        <T style={{ fontSize: 48 }}>👨‍👩‍👦 📱 ⭐</T>
        <T large center>Your family writes about your day here. It helps everyone help you. Is that okay?</T>
      </Card>
      {done ? <Card tint={colors.okTint}><T>Saved: {done}. Thank you.</T></Card> : (
        <Row>
          <Button big label="👍 Yes" style={{ flex: 1 }} onPress={() => answer('yes', 'Yes')} />
          <Button big variant="secondary" label="👎 No" style={{ flex: 1 }} onPress={() => answer('no', 'No')} />
        </Row>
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
  const methods = session?.person.sign_in_methods ?? [];
  return (
    <Screen>
      <T title>More</T>
      <Card>
        <Label>Your sign-in</Label>
        <T bold>{c.myName}</T>
        {methods.filter((m) => !m.is_backup).map((m) => <T key={m.masked}>{m.kind === 'mobile' ? 'Mobile' : 'Email'}: {m.masked}</T>)}
        <T>Backup email: {c.me?.backup_email ?? session?.person.backup_email ?? 'not added'}</T>
        <T small mut>Person ID {c.me?.person_code ?? session?.person.person_code} · never changes</T>
        <T small mut>{c.ramName}'s record belongs to this ID, not to a phone number.</T>
        {!(c.me?.backup_email ?? session?.person.backup_email) ? <Button variant="ghost" label="Add a backup email" onPress={() => go('backup')} /> : null}
        <Button testID="change-mobile" variant="ghost" label="Change my mobile number" onPress={() => go('changeMobile')} />
        <Button testID="change-pin" variant="ghost" label={session?.person.has_pin ? 'Change my PIN' : 'Make a PIN for quick log-in'} onPress={() => go('pin')} />
        <Button testID="sign-out-top" variant="secondary" icon="🚪" label="Log out of this device" onPress={signOut} />
      </Card>

      <Card>
        <Label>Voice</Label>
        <Row><T style={{ flex: 1 }}>Read questions aloud</T><Switch value={settings.readAloud} onValueChange={(v) => setSetting('readAloud', v)} /></Row>
      </Card>

      {services.lockScreen ? (
        <Card>
          <Label>Lock screen</Label>
          <Row><T style={{ flex: 1 }}>SOS card on my lock screen</T><Switch testID="sos-on-lock" value={settings.sosOnLock} onValueChange={(v) => setSetting('sosOnLock', v)} /></Row>
          <T small mut>A quiet card stays on your lock screen. Tap it to open {c.ramName}'s calm plan straight away, even with no internet.</T>
        </Card>
      ) : null}

      {services.ai ? <AiCard /> : null}

      <Card>
        <Label>Sync</Label>
        <T>{status.connected ? 'Online' : 'Offline'} · last synced {status.lastSyncedAt ? ago(status.lastSyncedAt.toISOString()) : 'not yet'}</T>
        <T small mut>Server: {serverUrl.replace(/^https?:\/\//, '')}</T>
        <T small mut>Everything on this phone keeps working with no internet. Changes send by themselves later.</T>
      </Card>

      <Card>
        <Label>About</Label>
        <T small>SamalaCare holds your family's own know-how about {c.ramName}. It gives no medical advice and is not a medical service.</T>
        <T small>For a copy of your data, or to delete it, email the SamalaCare support team.</T>
      </Card>
      <Button testID="sign-out" variant="secondary" label="Log out of this device" onPress={signOut} />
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
      <Label>{services.platform === 'web' ? 'Small AI in this browser' : 'Small AI on this phone'}</Label>
      {state === 'unsupported' ? <T small>{reason ?? 'This device is not strong enough for the small AI. Talk still works: it is sorted by the built-in reader.'}</T> : null}
      {state === 'missing' ? (
        services.platform === 'web'
          ? <><T small>Download once ({ai.downloadLabel ?? 'about 700 MB'}). It stays in this browser and then works with no internet. Best on a computer with Chrome or Edge.</T><Button testID="ai-download" label="Download the small AI" variant="secondary" onPress={download} /></>
          : <><T small>Download once, over Wi-Fi ({ai.downloadLabel ?? 'about 550 MB'}). Then it works with no internet.</T><Button testID="ai-download" label="Download on Wi-Fi" variant="secondary" onPress={download} /></>
      ) : null}
      {state === 'downloading' ? <T small>Downloading… {Math.round(progress * 100)}%</T> : null}
      {state === 'ready' ? <Row><T style={{ flex: 1 }}>Use the small AI for talk</T><Switch value={settings.aiEnabled} onValueChange={(v) => setSetting('aiEnabled', v)} /></Row> : null}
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
      <Row><Button variant="ghost" label="‹ Back" onPress={back} /></Row>
      <T title>{session?.person.has_pin ? 'Change my PIN' : 'Make a PIN'}</T>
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
