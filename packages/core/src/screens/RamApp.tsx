import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View } from 'react-native';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Gap, Row, Screen, Stars, T } from '../ui/kit';
import { colors } from '../theme';
import { iconFor } from '../logic/icons';
import { minutesOf, showTime } from '../logic/parser';
import { isToday, nowAndNext, openSos, starsToday, starsTotal } from '../logic/day';
import { addEvent, completeRoutine } from '../data/actions';
import { useCircleData } from './ParentHome';
import { HelpCardView, useHelpCard } from './Help';
import { dayStory, rewardStatus, storyAnswers, storyQuestions } from '../logic/care';
import { MySpace } from './Media';

// Ram's own screen. Calm, predictable, the same layout every day. Only now and next,
// his stars and his calm corner. No logs, no reports, no adults' messages about him.

type View_ = 'home' | 'stars' | 'calm' | 'success' | 'help' | 'story' | 'space';

export function RamApp() {
  const { db, services } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const help = useHelpCard(c.circleId, c.ramName);
  const [view, setView] = useState<View_>('home');

  // Tapping the help card on the lock screen opens it big.
  useEffect(() => services.onAction?.((a) => { if (a === 'help') setView('help'); }), [services]);
  const [success, setSuccess] = useState<{ label: string; icon: string | null } | null>(null);
  const [clockTick, setTick] = useState(0);
  const sosShown = useRef<string | null>(null);

  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  void clockTick;

  // When someone opens SOS for him, his phone shows his calm screen (once per SOS).
  const sos = openSos(d.events);
  useEffect(() => {
    if (sos && sosShown.current !== sos.id) { sosShown.current = sos.id; setView('calm'); }
  }, [sos]);

  if (c.loading || !c.actor) return <Screen><Gap h={60} /><T center large>Getting your screen ready…</T></Screen>;

  const now = new Date();
  const { now: nowItem, next, list, done } = nowAndNext(d.routine, d.events, now);
  const stars = starsToday(d.events, now);
  const goal = d.reward?.stars ?? 10;
  const rewards = rewardStatus(d.rewards, d.events, now);

  const doneWith = async () => {
    if (!db || !c.actor || !nowItem) return;
    await completeRoutine(db, c.actor, nowItem, undefined, done.has(nowItem.id));
    services.chime?.play();
    setSuccess({ label: nowItem.label ?? 'Done', icon: nowItem.icon });
    setView('success');
  };

  const needHelp = async () => {
    if (db && c.actor) await addEvent(db, c.actor, { kind: 'ram_help', text: 'Ram pressed "I need help"', ramVisible: true });
    setView('calm');
  };

  if (view === 'calm') return <CalmScreen onBack={() => setView('home')} />;
  if (view === 'help')
    return (
      <Screen>
        <HelpCardView ramName={c.ramName} h={help} onCall={(p) => services.phone.call(p)} />
        <Button big label="Back" onPress={() => setView('home')} testID="help-back" />
      </Screen>
    );
  if (view === 'stars') return <MyStars onBack={() => setView('home')} list={list} done={done} stars={stars} goal={goal} reward={d.reward?.name ?? 'your treat'} total={starsTotal(d.events)} rewards={rewards} />;
  if (view === 'story') return <MyDayStory onBack={() => setView('home')} />;
  if (view === 'space') return <MySpace onBack={() => setView('home')} />;

  if (view === 'success' && success)
    return (
      <Screen>
        <Gap h={40} />
        <View style={{ alignItems: 'center', gap: 14 }} testID="ram-success">
          <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: colors.okTint, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 56, color: colors.ok }}>✓</Text>
          </View>
          <T title center>{success.label} done</T>
          <T large center>Nice one, {c.ramName}. You got a star.</T>
          <Stars count={Math.min(stars, goal)} of={goal} sizePx={30} />
          <T center mut>{stars} star{stars === 1 ? '' : 's'} today{stars < goal ? ` · ${goal - stars} more for ${d.reward?.name ?? 'your treat'}` : ''}</T>
          {rewards.filter((r) => r.earned).map((r) => (
            <Card key={r.id} tint={colors.okTint}><T large center>🎁 {r.stars} stars {r.period}! You earned {r.name}.</T></Card>
          ))}
        </View>
        <Gap h={20} />
        <Button big label="OK" onPress={() => setView('home')} testID="ram-ok" />
      </Screen>
    );

  const hour = now.getHours();
  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T mut large>{now.toLocaleDateString(undefined, { weekday: 'long' })} {showTime(hour * 60 + now.getMinutes())}</T>
        <Pressable accessibilityRole="button" accessibilityLabel="My stars" onPress={() => setView('stars')} testID="ram-stars">
          <T bold style={{ color: colors.star, fontSize: 22 }}>★ {stars}</T>
        </Pressable>
      </Row>
      <T title style={{ fontSize: 30, lineHeight: 38 }}>Hi {c.ramName}</T>

      <Card style={{ padding: 20, alignItems: 'center' }} testID="ram-now">
        <T small bold mut style={{ letterSpacing: 1 }}>NOW</T>
        <Text style={{ fontSize: 72 }}>{nowItem ? iconFor(nowItem.icon) : '😊'}</Text>
        <T title center>{nowItem ? nowItem.label : 'Free time'}</T>
      </Card>

      {next ? (
        <Card style={{ alignItems: 'center' }} testID="ram-next">
          <T small bold mut style={{ letterSpacing: 1 }}>NEXT</T>
          <Row><Text style={{ fontSize: 36 }}>{iconFor(next.icon)}</Text><T large>{next.label} · {showTime(minutesOf(next.time_hm))}</T></Row>
        </Card>
      ) : null}

      {nowItem ? <Button testID="ram-done" big variant="ok" icon="✓" label={`Done with ${nowItem.label}`} onPress={doneWith} /> : null}
      <Row>
        <Button testID="ram-calm" label="Calm" icon="🌿" variant="secondary" style={{ flex: 1 }} onPress={() => { if (db && c.actor) addEvent(db, c.actor, { kind: 'calm_open', ramVisible: true }); setView('calm'); }} />
        <Button testID="ram-help" label="I need help" icon="🙋" variant="secondary" style={{ flex: 1 }} onPress={needHelp} />
      </Row>
      <RamSays />
      <Row>
        <Button testID="ram-space" variant="secondary" icon="🖼️" label="My space" style={{ flex: 1 }} onPress={() => setView('space')} />
        {hour >= 15 ? <Button testID="ram-story" variant="secondary" icon="📖" label="My day" style={{ flex: 1 }} onPress={() => setView('story')} /> : null}
      </Row>
      <Button testID="ram-help-card" variant="ghost" icon="🪪" label="My help card" onPress={() => setView('help')} />
    </Screen>
  );
}

/** "Ram says": a few picture questions about his day. Never more than three a day, never after a hard moment. */
function RamSays() {
  const { db } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const [thanks, setThanks] = useState(false);
  const now = new Date();
  const answers = storyAnswers(d.events, now);
  const hardRecently = d.events.some((e) => (e.kind === 'sos_open' || e.kind === 'ram_help') && e.at && Date.now() - new Date(e.at).getTime() < 2 * 3600000);
  const { list, done } = nowAndNext(d.routine, d.events, now);
  const doneToday = list.filter((i) => done.has(i.id)).map((i) => ({ label: i.label ?? '', icon: iconFor(i.icon) }));
  const people = d.members.filter((m) => m.role !== 'ram' && m.status === 'active').map((m) => m.display_name);
  const q = storyQuestions({ now, doneToday, people }).find((x) => !answers.some((a) => a.key === x.key));
  if (thanks) return <Card tint={colors.okTint}><T center large>Thank you, {c.ramName}.</T></Card>;
  if (answers.length >= 3 || hardRecently || !q) return null;
  const answer = async (word: string) => {
    if (db && c.actor) await addEvent(db, c.actor, { kind: 'ram_says', text: word, ramVisible: true, data: { question: q.question, key: q.key } });
    setThanks(true);
    setTimeout(() => setThanks(false), 2500);
  };
  return (
    <Card testID={`ask-${q.key}`}>
      <T bold center large>{q.question}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
        {q.answers.map((a) => (
          <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} onPress={() => answer(a.label)} style={{ alignItems: 'center', padding: 8, minWidth: 88 }} testID={`feel-${a.label}`}>
            <Text style={{ fontSize: 40 }}>{a.icon ?? '🙂'}</Text>
            <T center>{a.label}</T>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

/** "My day": a short story of his day in his own voice, read aloud if he likes. */
function MyDayStory({ onBack }: { onBack: () => void }) {
  const { services } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const now = new Date();
  const doneEv = d.events.filter((e) => e.kind === 'routine_done' && e.at && new Date(e.at).toDateString() === now.toDateString());
  const lines = dayStory({ ramName: c.ramName, done: doneEv.map((e) => ({ label: e.text ?? 'something', at: e.at })), answers: storyAnswers(d.events, now), stars: starsToday(d.events, now) });
  useEffect(() => () => services.speech.stopSaying(), [services]);
  return (
    <Screen>
      <T title>My day</T>
      <Card testID="day-story" style={{ padding: 18 }}>
        {lines.map((l, i) => <T key={i} large>{l}</T>)}
      </Card>
      <Button big icon="🔊" label="Read it to me" onPress={() => services.speech.say(lines.join(' '))} testID="story-read" />
      <Button big variant="secondary" label="Back" onPress={onBack} />
    </Screen>
  );
}

function MyStars({ onBack, list, done, stars, goal, reward, total, rewards }: { onBack: () => void; list: Array<{ id: string; label: string | null; icon: string | null; time_hm: string | null }>; done: Set<string>; stars: number; goal: number; reward: string; total: number; rewards: ReturnType<typeof rewardStatus> }) {
  return (
    <Screen>
      <T title>My stars today</T>
      <Stars count={Math.min(stars, goal)} of={goal} sizePx={32} />
      <T large>{stars} star{stars === 1 ? '' : 's'}{stars < goal ? ` · ${goal - stars} more for ${reward}` : ` · you earned ${reward}!`}</T>
      {rewards.slice(1).map((r) => (
        <Card key={r.id}><T large>🎁 {r.name}</T><T>{r.earned ? `You earned it ${r.period}!` : `${r.have} of ${r.stars} stars ${r.period}`}</T></Card>
      ))}
      {list.map((i) => (
        <Row key={i.id} style={{ paddingVertical: 6 }}>
          <Text style={{ fontSize: 30 }}>{iconFor(i.icon)}</Text>
          <T large style={{ flex: 1 }}>{i.label}</T>
          <Text style={{ fontSize: 28, color: done.has(i.id) ? colors.star : colors.starOff }}>★</Text>
        </Row>
      ))}
      <T small mut>Grey star: not yet. Stars are never taken away. {total} stars so far.</T>
      <Button big label="Back" onPress={onBack} />
      <Gap h={40} />
      <LeaveDevice />
    </Screen>
  );
}

/** A quiet way for an adult to log this device out (two taps, so it isn't pressed by accident). */
function LeaveDevice() {
  const { signOut } = useApp();
  const c = useCircle();
  const [sure, setSure] = useState(false);
  return sure ? (
    <>
      <T small mut center>This removes {c.ramName}'s screen from this device. A new code is needed to link it again.</T>
      <Button testID="ram-sign-out" variant="secondary" label="Yes, log out this device" onPress={() => signOut()} />
      <Button variant="ghost" label="Cancel" onPress={() => setSure(false)} />
    </>
  ) : (
    <Button testID="ram-sign-out-ask" variant="ghost" label={`Not ${c.ramName}'s device? Log out`} onPress={() => setSure(true)} />
  );
}

/** Ram's calm screen: quiet, slow and his own. No questions and no stars here. */
export function CalmScreen({ onBack }: { onBack: () => void }) {
  const [card, setCard] = useState(false);
  const scale = useRef(new Animated.Value(0.8)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(scale, { toValue: 1, duration: 4000, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
        Animated.timing(scale, { toValue: 0.8, duration: 4000, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
      ]));
      loop.start();
    }).catch(() => undefined);
    return () => loop?.stop();
  }, [scale]);

  if (card)
    return (
      <Pressable style={{ flex: 1, backgroundColor: colors.calm, alignItems: 'center', justifyContent: 'center', padding: 24 }} onPress={() => setCard(false)} accessibilityRole="button" testID="break-card">
        <T style={{ fontSize: 44, lineHeight: 56, color: colors.calmInk }} bold center>I need a break.</T>
        <T center mut style={{ marginTop: 20 }}>Show this. Tap to go back.</T>
      </Pressable>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.calm }} testID="calm-screen">
      <Screen bg={colors.calm}>
        <Gap h={20} />
        <View style={{ alignItems: 'center' }}>
          <Animated.View style={{ width: 200, height: 200, borderRadius: 100, backgroundColor: colors.calmCircle, alignItems: 'center', justifyContent: 'center', transform: [{ scale }] }}>
            <T large style={{ color: colors.calmInk }}>Breathe</T>
          </Animated.View>
          <Gap h={20} />
          <T title center style={{ color: colors.calmInk }}>It's okay.</T>
        </View>
        <Gap h={20} />
        <Button big variant="secondary" label="I need a break" onPress={() => setCard(true)} testID="calm-break" />
        <Button variant="ghost" label="Back" onPress={onBack} testID="calm-back" />
      </Screen>
    </View>
  );
}
