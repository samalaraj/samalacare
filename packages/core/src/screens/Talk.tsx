import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useStatus } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Field, Gap, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Header, MicButton, useListen } from '../ui/parts';
import { colors } from '../theme';
import { doneToday, Ev, localMinutes, RoutineItem, todayAt } from '../logic/day';
import { iconFor } from '../logic/icons';
import { ParsedEntry, showTime } from '../logic/parser';
import { interpretTalk } from '../logic/interpret';
import { addEvent, completeRoutine } from '../data/actions';
import { useCircleData } from './ParentHome';

/** Voice logging: say it, see what was heard, save. Works offline. */
export function Talk() {
  const { db, services, settings, back } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const status = useStatus();
  const listen = useListen();
  const [said, setSaid] = useState('');
  const [typing, setTyping] = useState(false);
  const [entries, setEntries] = useState<ParsedEntry[] | null>(null);
  const [by, setBy] = useState<'ai' | 'reader'>('reader');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routine, setRoutine] = useState<RoutineItem[]>([]);
  const ram = c.ramName;
  // Start loading the small AI as soon as Talk opens, so it is ready when you finish speaking.
  useEffect(() => { if (settings.aiEnabled) services.ai?.warmUp?.(); }, [services, settings.aiEnabled]);

  const understand = async (text: string) => {
    setSaid(text);
    setBusy(true);
    // Read the routine fresh from the phone's database, so it is never half-loaded.
    const routine = db && c.circleId
      ? await db.getAll<RoutineItem>('SELECT * FROM routine_item WHERE circle_id = ? AND active = 1', [c.circleId])
      : d.routine;
    setRoutine(routine);
    const r = await interpretTalk(text, routine, localMinutes(), settings.aiEnabled ? services.ai : null);
    setEntries(r.entries);
    setBy(r.by);
    setBusy(false);
  };

  const save = async () => {
    if (!db || !c.actor || !entries) return;
    setBusy(true);
    setError(null);
    try {
      await saveEntries();
    } catch (e) {
      setError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const saveEntries = async () => {
    if (!db || !c.actor || !entries) return;
    const done = doneToday(await db.getAll<Ev>('SELECT * FROM event WHERE circle_id = ? AND kind = ?', [c.circleId, 'routine_done']));
    const starsFor: string[] = [];
    let hard = false;
    for (const e of entries) {
      const at = todayAt(e.minutes);
      if (e.kind === 'routine_done' && e.routineItemId) {
        const item = routine.find((r) => r.id === e.routineItemId);
        if (item) {
          const gotStar = await completeRoutine(db, c.actor, item, at, done.has(item.id));
          done.add(item.id);
          if (gotStar) starsFor.push(item.label ?? '');
          continue;
        }
      }
      if (e.kind === 'hard_moment') hard = true;
      await addEvent(db, c.actor, {
        kind: e.kind === 'routine_done' ? 'log' : e.kind,
        at,
        text: e.kind === 'ram_says' ? e.text : e.label,
        data: { said, source: by },
        ramVisible: e.kind === 'ram_says',
      });
    }
    // Something useful or kind comes back straight away, even offline.
    const parts: string[] = [];
    if (starsFor.length) parts.push(`${ram} got ${starsFor.length === 1 ? 'a star' : `${starsFor.length} stars`} for ${starsFor.join(', ')}. ⭐`);
    else parts.push(`Saved to ${ram}'s day.`);
    if (hard) parts.push(`That sounds like a hard moment. Thank you for writing it down. It helps the family see what works.`);
    if (!status.connected) parts.push('No internet right now. It will send by itself when you are back online.');
    setResult(parts.join('\n\n'));
    setEntries(null);
  };

  const remove = (i: number) => setEntries((x) => (x ? x.filter((_, j) => j !== i) : x));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title={`${ram}'s day`} onBack={back} />
      <Screen>
        {result ? (
          <>
            <Card tint={colors.okTint} testID="talk-result">
              <T large style={{ color: colors.ok }}>{result}</T>
            </Card>
            <Button label="Tell me more" variant="secondary" onPress={() => { setResult(null); setSaid(''); }} />
            <Button testID="talk-done" label="Done" onPress={back} />
          </>
        ) : entries ? (
          <>
            <Card>
              <T small mut>{`You said: "${said}"`}</T>
            </Card>
            <Label>What I heard</Label>
            {entries.length === 0 ? <T mut>I couldn't find anything to add. Try saying what happened and when.</T> : null}
            {entries.map((e, i) => (
              <Card key={i} testID={`heard-${i}`}>
                <Row>
                  <T style={{ fontSize: 22 }}>{iconFor(e.icon)}</T>
                  <View style={{ flex: 1 }}>
                    <T bold>{e.label}</T>
                    <T small mut>{showTime(e.minutes)}{e.kind === 'routine_done' ? ' · routine · earns a star' : e.kind === 'hard_moment' ? ' · hard moment' : e.kind === 'ram_says' ? ` · ${ram} says` : ''}</T>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${e.label}`} onPress={() => remove(i)} style={{ padding: 10 }}>
                    <T mut style={{ fontSize: 18 }}>✕</T>
                  </Pressable>
                </Row>
              </Card>
            ))}
            <T small mut>{`${by === 'ai' ? 'Sorted by the small AI' : 'Sorted by the built-in reader'} on this ${services.platform === 'web' ? 'computer' : 'phone'}. Nothing left the ${services.platform === 'web' ? 'computer' : 'phone'}.`}</T>
            {error ? <Notice tone="warn">{error}</Notice> : null}
            <Button testID="talk-save" label="Save" busy={busy} disabled={!entries.length} onPress={save} />
            <Button variant="ghost" label="Change what I said" onPress={() => { setEntries(null); setTyping(true); }} />
          </>
        ) : (
          <>
            <Gap h={8} />
            <T title center>Tell me about {ram}'s day</T>
            <T mut center>For example: "He woke up at 6:30, brushed at 7, had breakfast and was calm in the car."</T>
            <Gap />
            {listen.available !== false ? (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <View style={{ transform: [{ scale: 1.5 }], margin: 20 }}>
                  <MicButton testID="talk-mic" listening={listen.listening} onPress={() => (listen.listening ? listen.stop() : listen.start(understand))} />
                </View>
                <T mut>{listen.listening ? 'Listening. Take your time, and tap ■ when you finish.' : 'Tap and talk'}</T>
                {listen.partial ? <T style={{ fontStyle: 'italic' }}>{listen.partial}…</T> : null}
              </View>
            ) : (
              <Notice>Voice isn't available here. You can type instead.</Notice>
            )}
            {listen.error ? <Notice tone="warn">{listen.error}</Notice> : null}
            {busy ? <T center mut>Understanding…</T> : null}
            <Gap />
            {typing || listen.available === false ? (
              <>
                <Field testID="talk-text" multiline value={said} onChangeText={setSaid} placeholder="Type what happened" />
                <Button testID="talk-understand" label="Continue" disabled={!said.trim()} onPress={() => understand(said)} />
              </>
            ) : (
              <Button testID="talk-type" variant="ghost" label="⌨️  Type instead" onPress={() => setTyping(true)} />
            )}
          </>
        )}
      </Screen>
    </View>
  );
}
