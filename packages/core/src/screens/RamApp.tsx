import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View } from 'react-native';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Gap, Row, Screen, Stars, T, Buttons } from '../ui/kit';
import { colors } from '../theme';
import { iconFor } from '../logic/icons';
import { minutesOf, showTime } from '../logic/parser';
import { isToday, nowAndNext, openSos, starsToday, starsTotal, todaysRoutine } from '../logic/day';
import { addEvent, completeRoutine } from '../data/actions';
import { useCircleData } from './ParentHome';
import { HelpCardView, useHelpCard } from './Help';
import { dayStory, rewardStatus, storyAnswers, storyQuestions } from '../logic/care';
import { MySpace, MediaTab } from './Media';
import { orderChoices } from '../logic/learn';
import { PermissionsPage } from './Permissions';

// Ram's own screen. Calm, predictable, the same layout every day. Only now and next,
// his stars and his calm corner. No logs, no reports, no adults' messages about him.

type View_ = 'home' | 'stars' | 'calm' | 'success' | 'help' | 'story' | 'space' | 'doing' | 'settings';

// Things Ram can say he is doing at any time, day or night, whatever the usual day says.
const DOING: Array<[string, string]> = [['🌅', 'Woke up'], ['🍽️', 'Eating'], ['🥤', 'Drinking'], ['🚽', 'Toilet'], ['😴', 'Going to sleep'], ['🧸', 'Playing'], ['📺', 'Watching TV'], ['🌳', 'Outside'], ['🚗', 'In the car'], ['🛁', 'Bath']];
// Some ask one more question: which meal, what game. He can also say it with the Mic.
const MORE: Record<string, { question: string; options: Array<[string, string]> }> = {
  Eating: { question: 'What are you eating?', options: [['🍳', 'Breakfast'], ['🍛', 'Lunch'], ['🍪', 'Snack time'], ['🍽️', 'Dinner']] },
  Playing: { question: 'What are you playing?', options: [['🖼️', 'Pictures'], ['💻', 'Laptop'], ['🧩', 'Puzzle']] },
};

export function RamApp() {
  const { db, services } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const help = useHelpCard(c.circleId, c.ramName);
  const [view, setView] = useState<View_>('home');
  const [more, setMore] = useState<string | null>(null);
  const [spaceTab, setSpaceTab] = useState<MediaTab>('photo');
  // Free-time choices he picks most come first. Counted on this phone only.
  const [picks, setPicks] = useState<Record<string, number>>({});
  useEffect(() => { services.storage.get('samalacare.free.picks').then((v) => { try { setPicks(v ? JSON.parse(v) : {}); } catch { /* ignore */ } }).catch(() => undefined); }, [services]);
  const choose = (k: MediaTab) => {
    const next = { ...picks, [k]: (picks[k] ?? 0) + 1 };
    setPicks(next);
    services.storage.set('samalacare.free.picks', JSON.stringify(next)).catch(() => undefined);
    setSpaceTab(k); setView('space');
  };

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

  const finish = async (item: typeof nowItem) => {
    if (!db || !c.actor || !item) return;
    await completeRoutine(db, c.actor, item, undefined, done.has(item.id));
    services.chime?.play();
    setSuccess({ label: item.label ?? 'Done', icon: item.icon });
    setView('success');
  };
  const doneWith = () => finish(nowItem);
  const sayDoing = async (label: string) => {
    if (MORE[label] && !more) { setMore(label); return; }
    if (db && c.actor) await addEvent(db, c.actor, { kind: 'ram_doing', text: more ? `${more}: ${label}` : label, ramVisible: true });
    setMore(null);
    setView('home');
  };
  /** What he said with the Mic goes to his family as his own words. */
  const saySpoken = async (text: string) => {
    if (db && c.actor) await addEvent(db, c.actor, { kind: 'ram_says', text: more ? `${more}: ${text}` : text, ramVisible: true, data: { from: 'mic' } });
    setMore(null);
    setView('home');
  };

  const needHelp = async () => {
    if (db && c.actor) await addEvent(db, c.actor, { kind: 'ram_help', text: `${c.ramName} pressed "I need help"`, ramVisible: true });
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
  if (view === 'space') return <MySpace onBack={() => setView('home')} startTab={spaceTab} />;
  if (view === 'settings') return <PermissionsPage onBack={() => setView('home')} />;

  if (view === 'doing' && more) {
    const m = MORE[more];
    return (
      <Screen>
        <T title>{m.question}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {m.options.map(([icon, label]) => (
            <Pressable key={label} testID={`doing-more-${label}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => sayDoing(label)}
              style={({ pressed }) => ({ flexBasis: '45%', flexGrow: 1, alignItems: 'center', gap: 4, paddingVertical: 16, borderRadius: 18, backgroundColor: colors.lavender, borderWidth: 1, borderColor: pressed ? colors.pri : colors.lavender })}>
              <Text maxFontSizeMultiplier={1} style={{ fontSize: 40 }}>{icon}</Text>
              <T center bold large>{label}</T>
            </Pressable>
          ))}
        </View>
        <T small bold mut style={{ letterSpacing: 1 }}>SOMETHING ELSE? TELL ME</T>
        <RamMic onSaid={saySpoken} />
        <Button big variant="secondary" label="Back" onPress={() => setMore(null)} testID="doing-more-back" />
      </Screen>
    );
  }

  if (view === 'doing') {
    const open = list.filter((i) => !done.has(i.id));
    return (
      <Screen>
        <T title>What are you doing?</T>
        <RamMic onSaid={saySpoken} />
        {open.length ? <T small bold mut style={{ letterSpacing: 1 }}>FROM MY DAY</T> : null}
        {open.map((i) => (
          <Pressable key={i.id} testID={`doing-item-${i.label}`} accessibilityRole="button" accessibilityLabel={`I did ${i.label}`} onPress={() => finish(i)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: pressed ? colors.pri : colors.line })}>
            <Text maxFontSizeMultiplier={1} style={{ fontSize: 32 }}>{iconFor(i.icon)}</Text>
            <T bold large style={{ flex: 1 }}>{i.label}</T>
            {(i.earns_star ?? 1) === 1 ? <T style={{ color: colors.star, fontSize: 20 }}>★</T> : null}
          </Pressable>
        ))}
        <T small bold mut style={{ letterSpacing: 1 }}>SOMETHING ELSE</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {DOING.map(([icon, label]) => (
            <Pressable key={label} testID={`doing-${label}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => sayDoing(label)}
              style={({ pressed }) => ({ flexBasis: '30%', flexGrow: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 18, backgroundColor: colors.lavender, borderWidth: 1, borderColor: pressed ? colors.pri : colors.lavender })}>
              <Text maxFontSizeMultiplier={1} style={{ fontSize: 32 }}>{icon}</Text>
              <T center small bold>{label}</T>
            </Pressable>
          ))}
        </View>
        <Button big variant="secondary" label="Back" onPress={() => { setMore(null); setView('home'); }} testID="doing-back" />
      </Screen>
    );
  }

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
  const resting = hour < 6 || hour >= 21;
  // Next: the rest of today, or tomorrow's first activity once today is over.
  const tomorrow = new Date(now.getTime() + 86400000);
  const tomorrowFirst = next ? null : todaysRoutine(d.routine, tomorrow)[0] ?? null;
  const nextItem = next ?? tomorrowFirst;
  const firstReward = rewards[0];
  const goalFor = firstReward ? firstReward.stars : goal;
  const haveFor = firstReward ? firstReward.have : stars;
  const rewardName = firstReward?.name ?? d.reward?.name ?? 'your treat';
  return (
    <Screen bg={colors.bg}>
      <T mut large>{now.toLocaleDateString(undefined, { weekday: 'long' })} {showTime(hour * 60 + now.getMinutes())}</T>
      <T title style={{ fontSize: 30, lineHeight: 38 }}>Hi {c.ramName}</T>

      <Card tint={nowItem ? colors.lavender : colors.mint} style={{ padding: 20, alignItems: 'center' }} testID="ram-now">
        <T small bold mut style={{ letterSpacing: 1 }}>NOW</T>
        <Text maxFontSizeMultiplier={1} style={{ fontSize: 72 }}>{nowItem ? iconFor(nowItem.icon) : resting ? '🌙' : '😊'}</Text>
        <T title center>{nowItem ? nowItem.label : resting ? 'Rest time' : 'Free time'}</T>
        {!nowItem ? <T center mut>Nothing to do right now.</T> : null}
      </Card>

      {nowItem ? <Button testID="ram-done" big variant="ok" icon="✓" label="I did it" accessibilityLabel={`Done with ${nowItem.label}`} onPress={doneWith} /> : (
        <View style={{ gap: 8 }}>
          <T small bold mut center style={{ letterSpacing: 1 }}>WHAT WOULD YOU LIKE?</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {orderChoices(['audio', 'photo'] as MediaTab[], picks).map((k) => [k, k === 'audio' ? '🎵' : '🖼️', k === 'audio' ? 'Music' : 'Photos'] as const).map(([k, icon, label]) => (
              <Pressable key={k} testID={`ram-free-${k}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => choose(k)}
                style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: pressed ? colors.pri : colors.line })}>
                <Text maxFontSizeMultiplier={1} style={{ fontSize: 36 }}>{icon}</Text>
                <T bold large>{label}</T>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Button testID="ram-doing" variant="secondary" icon="✋" label={nowItem ? 'Doing something else?' : 'I am doing something'} onPress={() => setView('doing')} />

      {nextItem ? (
        <Card testID="ram-next">
          <Row>
            <T small bold mut style={{ letterSpacing: 1, width: 50 }}>NEXT</T>
            <Text maxFontSizeMultiplier={1} style={{ fontSize: 34 }}>{iconFor(nextItem.icon)}</Text>
            <View style={{ flex: 1 }}>
              <T bold large>{nextItem.label}</T>
              <T mut>{next ? 'at' : 'tomorrow at'} {showTime(minutesOf(nextItem.time_hm))}</T>
            </View>
          </Row>
        </Card>
      ) : null}

      <Card onPress={() => setView('stars')} testID="ram-stars">
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold large><T bold large style={{ color: colors.star }}>★</T> My stars: {stars}</T>
          <T bold style={{ color: colors.pri }}>See all ›</T>
        </Row>
        <View style={{ height: 12, borderRadius: 6, backgroundColor: colors.line, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, Math.round((haveFor / Math.max(1, goalFor)) * 100))}%`, height: '100%', backgroundColor: colors.ok }} />
        </View>
        <T mut>{haveFor >= goalFor ? `You earned 🎁 ${rewardName}!` : `${goalFor - haveFor} more for 🎁 ${rewardName}`}</T>
      </Card>

      <RamSays />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {([
          ['ram-calm', '🌿', 'Calm', () => { if (db && c.actor) addEvent(db, c.actor, { kind: 'calm_open', ramVisible: true }); setView('calm'); }],
          ['ram-help', '🙋', 'I need help', needHelp],
          ['ram-space', '🖼️', 'My space', () => { setSpaceTab('photo'); setView('space'); }],
          ['ram-story', '📖', 'My day', () => setView('story')],
        ] as Array<[string, string, string, () => void]>).map(([id, icon, label, fn]) => (
          <View key={id} style={{ flexBasis: '47%', flexGrow: 1 }}>
            <Button testID={id} variant="secondary" icon={icon} label={label} onPress={fn} style={{ minHeight: 60 }} />
          </View>
        ))}
      </View>
      <Button testID="ram-help-card" variant="ghost" icon="🪪" label="My help card" onPress={() => setView('help')} />
      <Button testID="ram-settings" variant="ghost" icon="⚙️" label="This phone's permissions" onPress={() => setView('settings')} />
    </Screen>
  );
}

/** A big Mic button: Ram says something in his own words, sees what was heard, and sends it to his family. */
function RamMic({ onSaid }: { onSaid: (text: string) => void }) {
  const { services } = useApp();
  const [stage, setStage] = useState<'idle' | 'listening' | 'heard'>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const stop = useRef<null | (() => void)>(null);
  useEffect(() => () => { stop.current?.(); }, []);
  const start = async () => {
    setError(''); setText('');
    try {
      stop.current = await services.speech.start({
        onPartial: setText,
        onFinal: (t) => { setText(t); setStage('heard'); },
        onError: (m) => setError(m),
        onEnd: () => setStage((s) => (s === 'listening' ? 'idle' : s)),
      });
      setStage('listening');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The microphone did not start.');
      setStage('idle');
    }
  };
  if (stage === 'listening')
    return (
      <Card tint={colors.mint} testID="ram-mic-listening" style={{ alignItems: 'center' }}>
        <Text maxFontSizeMultiplier={1} style={{ fontSize: 48 }}>🎤</Text>
        <T large bold center>I'm listening…</T>
        {text ? <T center large>{text}</T> : <T center mut>Say it now.</T>}
        <Button testID="ram-mic-stop" big variant="ok" label="I'm done" onPress={() => stop.current?.()} />
      </Card>
    );
  if (stage === 'heard')
    return (
      <Card tint={colors.mint} testID="ram-mic-heard">
        <T small bold mut style={{ letterSpacing: 1 }}>YOU SAID</T>
        <T testID="ram-mic-text" large bold>{text}</T>
        <Button testID="ram-mic-send" big variant="ok" icon="✓" label="Send to my family" onPress={() => { const t = text.trim(); setStage('idle'); setText(''); if (t) onSaid(t); }} />
        <Button testID="ram-mic-again" variant="ghost" label="Say it again" onPress={start} />
      </Card>
    );
  return (
    <>
      <Button testID="ram-mic" big icon="🎤" label="Tell with my voice" onPress={start} />
      {error ? <T small mut center>{error}</T> : null}
    </>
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
