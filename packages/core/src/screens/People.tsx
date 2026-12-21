import React, { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Top } from '../ui/page';
import { colors, WEB_SWITCH } from '../theme';
import { removeMember, setShift, updateMembership } from '../data/actions';
import { WEEK_DAYS } from '../logic/care';
import { findTime, hm, minutesOf, showTime } from '../logic/parser';
import { ApiError } from '../data/api';
import { useCircleData } from './ParentHome';

const RELATIONS = ['mother', 'father', 'sister', 'brother', 'grandparent', 'guardian'];

/** A parent changes a family member's name or number, or removes them. */
export function EditMember() {
  const { db, back, route } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const m = d.members.find((x) => x.id === route.params?.id);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [alerts, setAlerts] = useState(true);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [shift, setShiftF] = useState({ start: '', end: '', days: [] as string[] });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (m) {
      setName(m.display_name); setRelation(m.relation ?? ''); setPhone(m.phone ?? ''); setAlerts(m.alerts_on === 1);
      setShiftF({ start: m.shift_start ? showTime(minutesOf(m.shift_start)) : '', end: m.shift_end ? showTime(minutesOf(m.shift_end)) : '', days: (m.shift_days ?? 'mon,tue,wed,thu,fri').split(',').filter(Boolean) });
    }
  }, [m?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!m) return <Screen><Top title="Person" help="editMember" /><T mut>This person is no longer in the circle.</T></Screen>;
  const isSelf = m.person_id === c.actor?.personId;
  const digits = phone.replace(/\D/g, '');
  const phoneChanged = phone.trim() !== (m.phone ?? '');

  const save = async () => {
    if (!db) return;
    if (m.role === 'caregiver' && c.role === 'owner') {
      const st = findTime(shift.start); const en = findTime(shift.end);
      if (!st || !en) { setError('Please type the shift times like 9:00 am and 5:00 pm.'); return; }
      await setShift(db, m.id, { shift_start: hm(st.minutes), shift_end: hm(en.minutes), shift_days: shift.days.join(',') });
    }
    await updateMembership(db, m.id, { display_name: name.trim() || m.display_name, relation: relation || undefined, alerts_on: alerts ? 1 : 0, ...(phoneChanged ? { phone: phone.trim() } : {}) });
    setDone(phoneChanged && m.status === 'invited'
      ? `Saved. ${name} can now sign in with ${phone.trim()}. We text them when you're online.`
      : phoneChanged ? `Saved. Calls and SOS texts now go to ${phone.trim()}. (${name} still signs in with their own number. They can change that in More.)` : 'Saved.');
  };

  return (
    <Screen>
      <Top title={m.display_name ?? ''} help="editMember" />
      {done ? (
        <>
          <Card tint={colors.okTint}><T style={{ color: colors.ok }}>{done}</T></Card>
          <Button label="Done" onPress={back} />
        </>
      ) : (
        <>
          <Field testID="member-name" label={`What does ${c.ramName} call them?`} value={name} onChangeText={setName} />
          {m.role === 'family' ? (
            <>
              <Label>Who are they?</Label>
              <Chips>{RELATIONS.map((r) => <Chip key={r} label={r[0].toUpperCase() + r.slice(1)} on={relation === r} onPress={() => setRelation(r)} />)}</Chips>
            </>
          ) : null}
          {m.role === 'caregiver' && c.role === 'owner' ? (
            <>
              <Row>
                <View style={{ flex: 1 }}><Field testID="shift-start" label="Shift starts" value={shift.start} onChangeText={(v) => setShiftF({ ...shift, start: v })} /></View>
                <View style={{ flex: 1 }}><Field testID="shift-end" label="Shift ends" value={shift.end} onChangeText={(v) => setShiftF({ ...shift, end: v })} /></View>
              </Row>
              <Chips>{WEEK_DAYS.map(([k, l]) => <Chip key={k} label={l} on={shift.days.includes(k)} onPress={() => setShiftF({ ...shift, days: shift.days.includes(k) ? shift.days.filter((x) => x !== k) : [...shift.days, k] })} />)}</Chips>
              <T small mut>{m.display_name} sees {c.ramName}'s day from 2 hours before the shift until 1 hour after.</T>
            </>
          ) : null}
          <Field testID="member-phone" label="Mobile number for calls and SOS texts" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          {m.status === 'invited' ? <T small mut>They haven't signed in yet. The new number is the one they sign in with.</T> : null}
          <Row><T style={{ flex: 1 }}>Tell them straight away when SOS is used</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={alerts} onValueChange={setAlerts} /></Row>
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="member-save" label="Save" disabled={phoneChanged && digits.length < 10} onPress={save} />
          {!isSelf && m.role !== 'owner' && m.role !== 'ram' && c.role === 'owner' ? (
            sure ? (
              <Card tint={colors.warnBg}>
                <T>Remove {m.display_name} from {c.ramName}'s circle? They will stop seeing anything new.</T>
                <Button testID="member-remove-yes" variant="sos" label={`Yes, remove ${m.display_name}`} onPress={async () => { if (db) await removeMember(db, m.id); back(); }} />
                <Button variant="ghost" label="Cancel" onPress={() => setSure(false)} />
              </Card>
            ) : <Button testID="member-remove" variant="ghost" label={`Remove ${m.display_name} from the circle`} onPress={() => setSure(true)} />
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** Change the mobile number you sign in with. A code goes to the new number first. */
export function ChangeMobile() {
  const { api, back, session, updateSession, services } = useApp();
  const c = useCircle();
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'enter' | 'code' | 'done'>('enter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 'code' || !services.smsCode) return;
    return services.smsCode((c) => setCode(c));
  }, [step, services]);

  const send = async () => {
    setBusy(true); setError(null);
    try { const r = await api.startMobileChange(mobile.trim()); setDemo(r.demo_code ?? null); setStep('code'); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Please try again.'); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setError(null);
    try {
      const person = await api.verifyMobileChange(mobile.trim(), code);
      if (session) await updateSession({ person: { ...session.person, ...person } });
      setStep('done');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Please try again.'); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Top title="Change my mobile number" help="changeMobile" />
      {step === 'enter' ? (
        <>
          <T mut>Your Person ID and everything about {c.ramName} stay the same. Only the number you sign in with changes. This needs the internet.</T>
          <Field testID="new-mobile" label="New mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="98765 43210" />
          <Button testID="new-mobile-send" label="Send a code to this number" busy={busy} disabled={mobile.replace(/\D/g, '').length < 10} onPress={send} />
        </>
      ) : step === 'code' ? (
        <>
          <T mut>We sent a 6-digit code to {mobile}.</T>
          {demo ? <Notice tone="warn">{`Demo mode: the code is ${demo}.`}</Notice> : null}
          <Field testID="new-mobile-code" label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad"
            autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'} textContentType="oneTimeCode" maxLength={6} />
          <Button testID="new-mobile-verify" label="Change my number" busy={busy} disabled={code.length !== 6} onPress={verify} />
        </>
      ) : (
        <>
          <Card tint={colors.okTint}><T style={{ color: colors.ok }}>Done. From now on, log in with {mobile}. Calls and SOS texts go to this number too.</T></Card>
          <Button label="Done" onPress={back} />
        </>
      )}
      {error ? <Notice tone="warn">{error}</Notice> : null}
    </Screen>
  );
}
