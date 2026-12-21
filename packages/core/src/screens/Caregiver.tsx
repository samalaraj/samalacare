import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { PermissionsButton } from './Permissions';
import { useApp, useCircle, usePending } from '../app/AppContext';
import { Button, Card, Field, Gap, Label, Notice, Row, Screen, T, Buttons } from '../ui/kit';
import { Header, OfflineStrip } from '../ui/parts';
import { Frame, Top, HelpLabel } from '../ui/page';
import { colors } from '../theme';
import { addEvent, completeRoutine } from '../data/actions';
import { clock, Ev, nowAndNext, parseJson, starsToday } from '../logic/day';
import { draftSummary, inShiftWindow, myShift, shiftText } from '../logic/care';
import { iconFor } from '../logic/icons';
import { CalmStep, minutesOf, showTime } from '../logic/parser';
import { useCircleData } from './ParentHome';
import { Talk } from './Talk';
import { Sos, FALLBACK_PLAN } from './Sos';
import { ShowHelpCard } from './Help';
import { Replies, SessionCard, SessionForm } from './Session';
import { MySpace } from './Media';

// The caregiver's phone: Ram's day during the shift, Talk, SOS with the calm plan,
// and a summary for the family at the end. Ram's information is here only around the shift.

function Shell({ children, title }: { children: React.ReactNode; title: string }) {
  const pending = usePending();
  if (title)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Header title={title} help="caregiver" />
        <OfflineStrip waiting={pending.size} />
        {children}
      </View>
    );
  return <Frame strip={<OfflineStrip waiting={pending.size} />}>{children}</Frame>;
}

export function CaregiverApp() {
  const { route, services, go, back } = useApp();
  const c = useCircle();
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => services.onAction?.((a) => { if (a === 'sos') go('sos'); }), [services]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!inShiftWindow(c.member)) return <OffShift />;
  switch (route.name) {
    case 'talk': return <Talk />;
    case 'sos': return <Sos />;
    case 'showHelp': return <Shell title=""><ShowHelpCard /></Shell>;
    case 'summary': return <Shell title=""><ShiftSummary /></Shell>;
    case 'plan': return <Shell title=""><ReadCalmPlan /></Shell>;
    case 'about': return <Shell title=""><AboutRam /></Shell>;
    case 'session': return <Shell title=""><SessionForm /></Shell>;
    case 'space': return <MySpace onBack={back} />;
  }
  return <Shell title={`Hi ${c.myName}`}><CaregiverHome /></Shell>;
}

function OffShift() {
  const { signOut, services } = useApp();
  const c = useCircle();
  return (
    <Screen>
      <Gap h={30} />
      <T title>Hi {c.myName}</T>
      <Card testID="off-shift">
        <T large>Your shift: {shiftText(c.member)}</T>
        <T>The family's information comes to this phone 2 hours before your shift, and leaves 1 hour after it ends.</T>
        <T small mut>Open SamalaCare once with the internet before your shift. Then it works all day with no internet.</T>
      </Card>
      <PermissionsButton />
      <Button variant="secondary" label="Log out of this device" onPress={() => signOut()} />
      <T small mut center>SamalaCare · version {services.appVersion}</T>
    </Screen>
  );
}

function CaregiverHome() {
  const { db, go, signOut, services } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const now = new Date();
  const ram = c.ramName;
  const { list, done, now: nowItem, next } = nowAndNext(d.routine, d.events, now);
  const shift = myShift(d.events, c.actor?.personId ?? '', now);
  const replies = d.events.filter((e) => e.kind === 'reply' && e.to_person_id === c.actor?.personId).slice(0, 5);
  const stars = starsToday(d.events, now);

  if (!d.loaded) return <Screen><T mut>Getting {ram}'s day ready…</T></Screen>;
  if (!c.circleId || !d.members.length) return <Screen><Card><T>{ram}'s information is on its way to this phone. Please connect to the internet for a minute.</T></Card></Screen>;

  return (
    <Screen>
      <Card testID="shift-card">
        <T bold large>Your shift with {ram}</T>
        <T small mut>{shiftText(c.member)}</T>
        {!shift.start ? (
          <Button testID="shift-start" label="Start my shift" onPress={() => { if (db && c.actor) addEvent(db, c.actor, { kind: 'shift_start', text: `${c.myName} started the shift` }); }} />
        ) : shift.ended ? (
          <Notice tone="ok">{`Summary sent. Thank you, ${c.myName}.`}</Notice>
        ) : (
          <>
            <T>On shift since {clock(shift.start.at)}</T>
            <Button testID="shift-end" variant="secondary" label="End shift and send summary" onPress={() => go('summary')} />
          </>
        )}
      </Card>

      <Card testID="cg-now">
        <Row>
          <View style={{ flex: 1 }}>
            <T small bold mut>NOW</T>
            <T large bold>{nowItem ? `${iconFor(nowItem.icon)} ${nowItem.label}` : 'Free time'}</T>
            {next ? <T small mut>Next: {next.label} at {showTime(minutesOf(next.time_hm))}</T> : null}
          </View>
          <T bold style={{ color: colors.star, fontSize: 20 }}>★ {stars}</T>
        </Row>
      </Card>

      <Button testID="talk" big icon="🎙️" label={`Tell me about ${ram}'s day`} onPress={() => go('talk')} />

      {replies.length ? (
        <Card>
          <HelpLabel help="fromFamily">From the family</HelpLabel>
          {replies.map((r) => <T key={r.id}>{r.by_name}: {r.text} <T small mut>{clock(r.at)}</T></T>)}
        </Card>
      ) : null}

      <View style={{ gap: 6 }}>
        <HelpLabel help="cgToday">Today · tap when done</HelpLabel>
        {list.map((i) => {
          const isDone = done.has(i.id);
          return (
            <Pressable key={i.id} testID={`today-${i.label}`} accessibilityRole="button" onPress={() => { if (db && c.actor && !isDone) completeRoutine(db, c.actor, i); }}>
              <Row style={{ paddingVertical: 6 }}>
                <T mut style={{ width: 78 }}>{showTime(minutesOf(i.time_hm))}</T>
                <T style={{ fontSize: 20 }}>{iconFor(i.icon)}</T>
                <T style={{ flex: 1, color: isDone ? colors.mut : colors.ink }}>{i.label}</T>
                <T bold style={{ color: isDone ? colors.ok : colors.line, fontSize: 20 }}>{isDone ? '✓' : '○'}</T>
              </Row>
            </Pressable>
          );
        })}
      </View>

      <Buttons>
        <Button testID="cg-plan" variant="secondary" label="Calm plan" icon="🌿" onPress={() => go('plan')} />
        <Button testID="cg-about" variant="secondary" label={`About ${ram}`} icon="🙂" onPress={() => go('about')} />
      </Buttons>
      <Buttons>
        <Button variant="secondary" label="Help card" icon="🪪" onPress={() => go('showHelp')} />
        <Button testID="cg-space" variant="secondary" label={`${ram}'s space`} icon="🖼️" onPress={() => go('space')} />
      </Buttons>
      <Gap h={20} />
      <PermissionsButton />
      <Button variant="ghost" label="Log out of this device" onPress={() => signOut()} />
      <T small mut center>SamalaCare · version {services.appVersion}</T>
    </Screen>
  );
}

function ShiftSummary() {
  const { db, back, services, settings } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const shift = myShift(d.events, c.actor?.personId ?? '');
  // The draft follows what is logged until the caregiver changes it.
  const [edited, setText] = useState<string | null>(null);
  const text = edited ?? draftSummary(shift.mine, c.ramName, shift.start?.at ?? null);
  const [tomorrow, setTomorrow] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!db || !c.actor) return;
    const full = text.trim() + (tomorrow.trim() ? `\nFor tomorrow: ${tomorrow.trim()}` : '');
    await addEvent(db, c.actor, { kind: 'shift_summary', text: full, data: { tomorrow: tomorrow.trim() }, refId: shift.start?.id ?? null });
    await addEvent(db, c.actor, { kind: 'shift_end', text: `${c.myName} ended the shift` });
    setSent(true);
  };
  void services; void settings;

  if (sent)
    return (
      <Screen>
        <Card tint={colors.okTint} testID="summary-sent"><T large style={{ color: colors.ok }}>Sent to {c.ramName}'s family. Thank you, {c.myName}.</T></Card>
        <Button label="Done" onPress={back} />
      </Screen>
    );
  return (
    <Screen>
      <Top title="Summary for the family" help="summary" />
      <T mut>Made from what you logged today. Change anything, then send.</T>
      <Field testID="summary-text" value={text} onChangeText={setText} multiline style={{ minHeight: 180 }} />
      <Field testID="summary-tomorrow" label="Anything for tomorrow?" value={tomorrow} onChangeText={setTomorrow} placeholder={`For example: we are out of ${c.child.his} favourite biscuits`} />
      <Button testID="summary-send" label="Send summary" onPress={send} />
      <T small mut>Works with no internet. It sends by itself later.</T>
    </Screen>
  );
}

function ReadCalmPlan() {
  const { back, go } = useApp();
  const c = useCircle();
  const plan = useQuery<{ steps: string; avoid: string | null; early_signs: string | null }>('SELECT steps, avoid, early_signs FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const steps = parseJson<CalmStep[]>(plan.data[0]?.steps, []).filter((s) => s.title);
  const shown = steps.length ? steps : FALLBACK_PLAN;
  return (
    <Screen>
      <Top title={`${c.ramName}'s calm plan`} help="readPlan" />
      {plan.data[0]?.early_signs ? <Card><Label>Early signs</Label><T>{plan.data[0].early_signs}</T></Card> : null}
      {shown.map((s, i) => <Card key={i}><T bold>{i + 1}. {s.title}</T>{s.detail ? <T>{s.detail}</T> : null}</Card>)}
      {plan.data[0]?.avoid ? <Card><Label>Please avoid</Label><T>{plan.data[0].avoid}</T></Card> : null}
      <Button variant="sos" label="Open SOS, step by step" onPress={() => go('sos')} />
    </Screen>
  );
}

function AboutRam() {
  const { back } = useApp();
  const c = useCircle();
  const q = useQuery<{ name: string; age: number | null; about: string | null; loves: string | null; hard: string | null; helps: string | null }>('SELECT * FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const p = q.data[0];
  return (
    <Screen>
      <Top title={`${p?.name ?? c.ramName}${p?.age ? `, ${p.age}` : ''}`} help="aboutRam" />
      {p?.about ? <Card><Label>About</Label><T>{p.about}</T></Card> : null}
      {p?.loves ? <Card><Label>Loves</Label><T>{p.loves}</T></Card> : null}
      {p?.hard ? <Card><Label>What's hard</Label><T>{p.hard}</T></Card> : null}
      {p?.helps ? <Card><Label>What helps</Label><T>{p.helps}</T></Card> : null}
    </Screen>
  );
}

// ---------- Therapist or centre ----------

export function CentreApp() {
  const { route } = useApp();
  const c = useCircle();
  switch (route.name) {
    case 'sos': return <Sos />;
    case 'session': return <Shell title=""><SessionForm /></Shell>;
    case 'showHelp': return <Shell title=""><ShowHelpCard /></Shell>;
    case 'plan': return <Shell title=""><ReadCalmPlan /></Shell>;
  }
  return <Shell title={`Hi ${c.myName}`}><CentreHome /></Shell>;
}

function CentreHome() {
  const { go, signOut, services } = useApp();
  const c = useCircle();
  const sessions = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND kind = 'session' AND by_person_id = ? ORDER BY at DESC LIMIT 20", [c.circleId ?? '', c.actor?.personId ?? '']);
  if (!c.circleId) return <Screen><Card><T>Please connect to the internet for a minute so {c.ramName}'s information can arrive.</T></Card></Screen>;
  return (
    <Screen>
      <T title>{c.ramName}</T>
      <Button testID="add-session" big icon="📝" label="Add a session" onPress={() => go('session')} />
      <Buttons>
        <Button variant="secondary" label="Help card" icon="🪪" onPress={() => go('showHelp')} />
        <Button variant="secondary" label="Calm plan" icon="🌿" onPress={() => go('plan')} />
      </Buttons>
      <HelpLabel help="sessions">Your sessions</HelpLabel>
      {sessions.data.length === 0 ? <T mut>No sessions yet.</T> : null}
      {sessions.data.map((e) => (
        <View key={e.id} style={{ gap: 4 }}>
          <SessionCard e={e} />
          <Replies e={e} canReply={false} />
        </View>
      ))}
      <Gap h={20} />
      <PermissionsButton />
      <Button variant="ghost" label="Log out of this device" onPress={() => signOut()} />
      <T small mut center>SamalaCare · version {services.appVersion}</T>
    </Screen>
  );
}
