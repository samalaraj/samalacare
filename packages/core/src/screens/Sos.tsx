import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useStatus } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Gap, Label, Notice, Row, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { openSos, parseJson } from '../logic/day';
import { addEvent } from '../data/actions';
import type { CalmStep } from '../logic/parser';
import { useCircleData } from './ParentHome';

// Meltdown SOS. Deterministic on purpose: no AI, no network calls needed, the family's own plan,
// one step at a time. Opens from every screen.

export const FALLBACK_PLAN: CalmStep[] = [
  { title: 'Stay calm yourself', detail: 'Slow breath. Speak little, in a soft, low voice.' },
  { title: 'Make it quiet', detail: 'TV off, lights low. Move other people out of the room if you can.' },
  { title: 'Give space', detail: 'About 2 metres. Stay nearby. No touching unless he leans in.' },
];

export function Sos() {
  const { db, services, back, go, home } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const status = useStatus();
  const plan = useQuery<{ steps: string; avoid: string | null; call_after_min: number | null }>('SELECT steps, avoid, call_after_min FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const steps = parseJson<CalmStep[]>(plan.data[0]?.steps, []).filter((s) => s.title);
  const planSteps = steps.length ? steps : FALLBACK_PLAN;
  const callAfter = plan.data[0]?.call_after_min ?? 20;

  const [sosId, setSosId] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState<number>(Date.now());
  const [i, setI] = useState(0);
  const [tick, setTick] = useState(0);
  const [phase, setPhase] = useState<'steps' | 'after' | 'saved'>('steps');
  const [smsOpened, setSmsOpened] = useState(false);
  const started = useRef(false);

  // Open (or join) the SOS straight away: saved on this phone first.
  useEffect(() => {
    if (started.current || !db || !c.actor || !d.loaded) return;
    started.current = true;
    const existing = openSos(d.events);
    if (existing) {
      setSosId(existing.id);
      setOpenedAt(new Date(existing.at!).getTime());
      return;
    }
    addEvent(db, c.actor, { kind: 'sos_open', text: `SOS opened by ${c.actor.name}`, ramVisible: true }).then((id) => {
      setSosId(id);
      setOpenedAt(Date.now());
    });
  }, [db, c.actor, d.loaded, d.events]);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, []);

  const minutes = Math.floor((Date.now() - openedAt) / 60000);
  void tick;
  const toTell = d.members.filter((m) => m.alerts_on === 1 && m.phone && m.person_id !== c.actor?.personId && m.role !== 'ram');
  const callable = d.members.filter((m) => m.phone && m.person_id !== c.actor?.personId && m.role !== 'ram');
  const ram = c.ramName;

  const stepDone = async (result: 'done' | 'didnt_help') => {
    if (db && c.actor && sosId) {
      await addEvent(db, c.actor, { kind: 'sos_step', text: `${planSteps[i].title}: ${result === 'done' ? 'done' : "didn't help"}`, refId: sosId, data: { step: i + 1, result } });
    }
    if (i < planSteps.length - 1) setI(i + 1);
  };

  const sendSms = async () => {
    await services.phone.sms(toTell.map((m) => m.phone!), `SamalaCare: ${c.actor?.name ?? 'Someone'} opened SOS for ${ram}. ${ram} is upset. Please call if you can.`);
    setSmsOpened(true);
  };

  if (phase === 'after') return <SosAfter sosId={sosId} openedAt={openedAt} steps={planSteps} onSaved={() => setPhase('saved')} />;
  if (phase === 'saved')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Screen>
          <Gap h={24} />
          <Card tint={colors.okTint} testID="sos-saved">
            <T large style={{ color: colors.ok }}>Saved. You handled it, {c.myName}.</T>
            <T>Take a slow breath for yourself too. The family will see what helped.</T>
          </Card>
          <Button label="Back to home" onPress={home} testID="sos-home" />
        </Screen>
      </View>
    );

  const step = planSteps[i];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ backgroundColor: colors.sos, paddingHorizontal: 16, paddingVertical: 14 }}>
        <Row>
          <T bold style={{ color: '#fff', flex: 1, fontSize: 18 }} testID="sos-title">{ram} is upset · {minutes} min</T>
          <T small style={{ color: '#fff' }}>{status.connected ? 'Online' : 'Offline OK'} · no AI</T>
        </Row>
      </View>
      <Screen>
        {status.connected ? (
          toTell.length ? <Notice tone="ok">{`${toTell.map((m) => m.display_name).join(' and ')} ${toTell.length === 1 ? 'is' : 'are'} being told by SMS.`}</Notice> : null
        ) : toTell.length && services.phone.canSms ? (
          <Card tint={colors.warnBg}>
            <T small>No internet. Tap to send a ready-made SMS to {toTell.map((m) => m.display_name).join(' and ')}.</T>
            <Button testID="sos-sms" label={smsOpened ? 'SMS opened ✓' : `Tell ${toTell.map((m) => m.display_name).join(' and ')} by SMS`} variant="secondary" onPress={sendSms} />
          </Card>
        ) : null}

        {minutes >= callAfter ? (
          <Notice tone="warn">{`It has been ${minutes} minutes. Think about calling for help, or 112 if anyone is unsafe.`}</Notice>
        ) : null}

        <Card style={{ padding: 20 }} testID="sos-step">
          <T small bold mut style={{ letterSpacing: 0.8 }}>STEP {i + 1} OF {planSteps.length}</T>
          <T style={{ fontSize: 26, lineHeight: 34 }} bold>{step.title}</T>
          {step.detail ? <T large style={{ color: colors.body }}>{step.detail}</T> : null}
          <Row style={{ justifyContent: 'center', gap: 6, marginTop: 8 }}>
            {planSteps.map((_, j) => <View key={j} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: j === i ? colors.pri : colors.line }} />)}
          </Row>
        </Card>
        <Row>
          <Button testID="sos-done" label="Done" style={{ flex: 1 }} onPress={() => stepDone('done')} />
          <Button testID="sos-didnt" label="Didn't help" variant="secondary" style={{ flex: 1 }} onPress={() => stepDone('didnt_help')} />
        </Row>
        {i > 0 ? <Button variant="ghost" label="Previous step" onPress={() => setI(i - 1)} /> : null}

        {plan.data[0]?.avoid ? (
          <Card><Label>Please avoid</Label><T>{plan.data[0].avoid}</T></Card>
        ) : null}

        <Label>Need help?</Label>
        <View style={{ gap: 8 }}>
          {callable.map((m) => (
            <Button key={m.id} variant="secondary" icon="📞" label={`Call ${m.display_name}`} onPress={() => services.phone.call(m.phone!)} />
          ))}
          <Button testID="sos-112" variant="sos" icon="🚨" label="Someone is unsafe: call 112" onPress={() => services.phone.call('112')} />
          <Button testID="sos-help-card" variant="secondary" icon="🪪" label={`Show ${ram}'s help card to someone`} onPress={() => go('showHelp')} />
        </View>
        <Gap />
        <Button testID="sos-calmer" big variant="ok" label={`${ram} is calmer now`} onPress={() => setPhase('after')} />
        <Button variant="ghost" label="Close this screen (SOS stays open)" onPress={back} />
        <T small mut center>This is your family's own plan. It is not medical advice.</T>
      </Screen>
    </View>
  );
}

const STARTERS = ['Noise', 'Change of plan', 'Hungry', 'Tired', 'Too many people', 'Not sure'];

/** Three quick taps, only once things are calm. All optional. */
function SosAfter({ sosId, openedAt, steps, onSaved }: { sosId: string | null; openedAt: number; steps: CalmStep[]; onSaved: () => void }) {
  const { db } = useApp();
  const c = useCircle();
  const [started, setStarted] = useState<string[]>([]);
  const [helped, setHelped] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = (list: string[], set: (x: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    if (!db || !c.actor || !sosId) return onSaved();
    setBusy(true);
    const mins = Math.max(1, Math.round((Date.now() - openedAt) / 60000));
    const text = [`Calm again after ${mins} min`, started.length ? `Started: ${started.join(', ').toLowerCase()}` : '', helped.length ? `Helped: ${helped.join(', ').toLowerCase()}` : ''].filter(Boolean).join(' · ');
    await addEvent(db, c.actor, { kind: 'sos_close', text, refId: sosId, ramVisible: true, data: { minutes: mins, started, helped, note } });
    setBusy(false);
    onSaved();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Screen>
        <Gap h={12} />
        <T title>Glad things are calmer.</T>
        <T mut>Three quick things, if you can. All optional.</T>
        <Label>What started it?</Label>
        <Chips>{STARTERS.map((x) => <Chip key={x} label={x} on={started.includes(x)} onPress={() => toggle(started, setStarted, x)} testID={`start-${x}`} />)}</Chips>
        <Label>What helped?</Label>
        <Chips>{steps.map((s) => <Chip key={s.title} label={s.title} on={helped.includes(s.title)} onPress={() => toggle(helped, setHelped, s.title)} testID={`helped-${s.title}`} />)}</Chips>
        <Field label="Anything else?" value={note} onChangeText={setNote} multiline placeholder="For example: the pressure cooker went off next door." />
        <Button testID="sos-save" label="Save" busy={busy} onPress={save} />
      </Screen>
    </View>
  );
}
