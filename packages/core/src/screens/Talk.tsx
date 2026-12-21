import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useStatus } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Gap, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Header, MicButton, useListen } from '../ui/parts';
import { colors } from '../theme';
import { doneToday, Ev, localMinutes, RoutineItem, todayAt } from '../logic/day';
import { iconFor } from '../logic/icons';
import { EntryKind, ParsedEntry, showTime } from '../logic/parser';
import { interpretTalk } from '../logic/interpret';
import { addEvent, completeRoutine, uuid } from '../data/actions';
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
  const [editing, setEditing] = useState<number | null>(null);
  const [saved, setSaved] = useState<{ said: string; items: ParsedEntry[] } | null>(null);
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
    const r = await interpretTalk(text, routine, localMinutes(), settings.aiEnabled ? services.ai : null, c.ramName);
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
    // Entries point to the person's own words by id. The words themselves are never copied into
    // entries that Ram's phone or a caregiver can receive.
    const talkId = uuid();
    const link = { talk: talkId, source: by };
    for (const e of entries) {
      const at = todayAt(e.minutes);
      if (e.kind === 'routine_done' && e.routineItemId) {
        const item = routine.find((r) => r.id === e.routineItemId);
        // Already done today (earlier, or said twice): fall through and keep it as a note, so nothing is lost.
        if (item && !done.has(item.id)) {
          const gotStar = await completeRoutine(db, c.actor, item, at, false, link);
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
        data: link,
        ramVisible: e.kind === 'ram_says',
      });
    }
    // Keep the person's own words too, for the family's timeline (never shown on Ram's screen).
    if (said.trim()) await addEvent(db, c.actor, { id: talkId, kind: 'said', at: new Date().toISOString(), text: said.trim(), data: { source: by }, ramVisible: false });
    setSaved({ said: said.trim(), items: entries });
    // Something useful or kind comes back straight away, even offline.
    const parts: string[] = [];
    if (starsFor.length) parts.push(`${ram} got ${starsFor.length === 1 ? 'a star' : `${starsFor.length} stars`} for ${starsFor.join(', ')}. ⭐`);
    else parts.push(`Saved to ${ram}'s day.`);
    parts.push(`You'll see it under "Today's notes" on the home screen.`);
    if (hard) parts.push(`That sounds like a hard moment. Thank you for writing it down. It helps the family see what works.`);
    if (!status.connected) parts.push('No internet right now. It will send by itself when you are back online.');
    setResult(parts.join('\n\n'));
    setEntries(null);
  };

  const remove = (i: number) => { setEditing(null); setEntries((x) => (x ? x.filter((_, j) => j !== i) : x)); };
  const update = (i: number, e: ParsedEntry) => { setEntries((x) => (x ? x.map((y, j) => (j === i ? e : y)) : x)); setEditing(null); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title={`${ram}'s day`} onBack={back} />
      <Screen>
        {result ? (
          <>
            <Card tint={colors.okTint} testID="talk-result">
              <T large style={{ color: colors.ok }}>{result}</T>
            </Card>
            {saved ? (
              <Card>
                {saved.said ? <T small mut>{`You said: "${saved.said}"`}</T> : null}
                <Label>Saved</Label>
                {saved.items.map((e, i) => <T key={i}>{`${iconFor(e.icon)}  ${showTime(e.minutes)}  ${e.label}`}</T>)}
              </Card>
            ) : null}
            <Button label="Tell me more" variant="secondary" onPress={() => { setResult(null); setSaved(null); setSaid(''); }} />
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
              editing === i ? (
                <EditEntry key={i} entry={e} ram={ram} onSave={(x) => update(i, x)} onCancel={() => setEditing(null)} />
              ) : (
                <Card key={i} testID={`heard-${i}`}>
                  <Row>
                    <T style={{ fontSize: 22 }}>{iconFor(e.icon)}</T>
                    <View style={{ flex: 1 }}>
                      <T bold>{e.label}</T>
                      <T small mut>{showTime(e.minutes)}{e.kind === 'routine_done' ? ' · routine · earns a star' : e.kind === 'hard_moment' ? ' · hard moment' : e.kind === 'ram_says' ? ` · ${ram} says` : ''}</T>
                    </View>
                    <Pressable testID={`edit-${i}`} accessibilityRole="button" accessibilityLabel={`Edit ${e.label}`} onPress={() => setEditing(i)} style={{ padding: 10 }}>
                      <T style={{ fontSize: 16, color: colors.pri }} bold>Edit</T>
                    </Pressable>
                    <Pressable testID={`remove-${i}`} accessibilityRole="button" accessibilityLabel={`Remove ${e.label}`} onPress={() => remove(i)} style={{ padding: 10 }}>
                      <T mut style={{ fontSize: 18 }}>✕</T>
                    </Pressable>
                  </Row>
                </Card>
              )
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
            <T mut center>For example: "{c.child.He} woke up at 6:30, brushed at 7, had breakfast and was calm in the car."</T>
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

/** Change one thing the app understood: the words, the time, or what kind of entry it is. */
function EditEntry({ entry, ram, onSave, onCancel }: { entry: ParsedEntry; ram: string; onSave: (e: ParsedEntry) => void; onCancel: () => void }) {
  const [label, setLabel] = useState(entry.kind === 'ram_says' ? entry.text : entry.label);
  const [time, setTime] = useState(showTime(entry.minutes));
  const [kind, setKind] = useState<EntryKind>(entry.kind);
  const [error, setError] = useState<string | null>(null);
  const kinds: Array<[EntryKind, string]> = [
    ...(entry.routineItemId ? [['routine_done', 'Routine (star)'] as [EntryKind, string]] : []),
    ['log', 'Note'], ['hard_moment', 'Hard moment'], ['ram_says', `${ram} says`],
  ];
  const save = () => {
    const minutes = parseClock(time, entry.minutes);
    if (minutes === null) { setError('Please write the time like 7:30 am or 19:30.'); return; }
    if (!label.trim()) { setError('Please write what happened.'); return; }
    onSave({
      ...entry,
      kind,
      minutes,
      timeGiven: true,
      label: kind === 'ram_says' ? `${ram} said "${label.trim()}"` : label.trim(),
      text: label.trim(),
      icon: kind === 'hard_moment' ? 'hard' : kind === 'ram_says' ? 'talk' : entry.icon,
    });
  };
  return (
    <Card testID="edit-entry">
      <Field testID="edit-label" label="What happened" value={label} onChangeText={setLabel} multiline />
      <Field testID="edit-time" label="Time" value={time} onChangeText={setTime} placeholder="7:30 am" />
      <Chips>{kinds.map(([k, l]) => <Chip key={k} label={l} on={kind === k} onPress={() => setKind(k)} />)}</Chips>
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <Row style={{ gap: 8 }}>
        <View style={{ flex: 1 }}><Button testID="edit-save" label="Done" onPress={save} /></View>
        <View style={{ flex: 1 }}><Button variant="ghost" label="Cancel" onPress={onCancel} /></View>
      </Row>
    </Card>
  );
}

/** "7:30 am", "19:30", "7.30", "7" -> minutes after midnight. Without am/pm, picks the reading closest to the old time. */
function parseClock(text: string, near: number): number | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*$/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const ap = m[3]?.toLowerCase().replace(/\./g, '');
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (!ap && h <= 12) {
    const a = (h % 12) * 60 + min;
    const b = a + 12 * 60;
    return Math.abs(a - near) <= Math.abs(b - near) ? a : b;
  }
  return h * 60 + min;
}
