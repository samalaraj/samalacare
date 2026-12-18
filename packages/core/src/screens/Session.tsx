import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { colors } from '../theme';
import { addEvent } from '../data/actions';
import { clock, Ev, parseJson } from '../logic/day';
import { SCORE_LABELS, SESSION_TYPES, SessionData, sessionText } from '../logic/care';

/** Therapy or class session: what was worked on, how it went (1 to 5), and what to try at home. */
export function SessionForm() {
  const { db, back } = useApp();
  const c = useCircle();
  const last = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND kind = 'session' AND by_person_id = ? ORDER BY at DESC LIMIT 1", [c.circleId ?? '', c.actor?.personId ?? '']);
  const prev = parseJson<SessionData | null>(last.data[0]?.data, null);
  const [type, setType] = useState(prev?.type ?? 'Speech');
  const [goals, setGoals] = useState<Array<{ goal: string; score: number }>>(prev?.goals?.length ? prev.goals.map((g) => ({ goal: g.goal, score: 0 })) : [{ goal: '', score: 0 }]);
  const [worked, setWorked] = useState('');
  const [home, setHome] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setGoal = (i: number, g: Partial<{ goal: string; score: number }>) => setGoals(goals.map((x, j) => (j === i ? { ...x, ...g } : x)));
  const save = async () => {
    const filled = goals.filter((g) => g.goal.trim());
    if (filled.some((g) => !g.score)) { setError('Please choose how each goal went.'); return; }
    if (!db || !c.actor) return;
    const data: SessionData = { type, goals: filled, worked: worked.trim(), home: home.trim() };
    await addEvent(db, c.actor, { kind: 'session', text: sessionText(data), data });
    setSaved(true);
  };

  if (saved)
    return (
      <Screen>
        <Card tint={colors.okTint} testID="session-saved"><T style={{ color: colors.ok }}>Saved. {c.ramName}'s family will see it, and can reply.</T></Card>
        <Button label="Done" onPress={back} />
      </Screen>
    );

  return (
    <Screen>
      <Top title={`Session with ${c.ramName}`} help="session" />
      <Label>Type</Label>
      <Chips>{SESSION_TYPES.map((t) => <Chip key={t} label={t} on={type === t} onPress={() => setType(t)} testID={`session-type-${t}`} />)}</Chips>
      <HelpLabel help="sessionGoals">Goals worked on</HelpLabel>
      {goals.map((g, i) => (
        <Card key={i}>
          <Field testID={`goal-${i}`} value={g.goal} onChangeText={(v) => setGoal(i, { goal: v })} placeholder="For example: asks for help with words" />
          <Chips>{SCORE_LABELS.map((l, s) => <Chip key={l} label={l} on={g.score === s + 1} onPress={() => setGoal(i, { score: s + 1 })} testID={`goal-${i}-score-${s + 1}`} />)}</Chips>
        </Card>
      ))}
      {goals.length < 5 ? <Button variant="ghost" label="Add another goal" onPress={() => setGoals([...goals, { goal: '', score: 0 }])} /> : null}
      <Field testID="session-worked" label="What worked well?" value={worked} onChangeText={setWorked} multiline />
      <Field testID="session-home" label="What to try at home?" value={home} onChangeText={setHome} multiline />
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <Button testID="session-save" label="Save session" onPress={save} />
      <T small mut>Works with no internet. It sends by itself later.</T>
    </Screen>
  );
}

/** One session, for reading. */
export function SessionCard({ e }: { e: Ev }) {
  const d = parseJson<SessionData | null>(e.data, null);
  return (
    <Card>
      <T bold>{d?.type ?? 'Session'} · {new Date(e.at ?? '').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} {clock(e.at)}</T>
      <T small mut>by {e.by_name}</T>
      {(d?.goals ?? []).map((g, i) => (
        <Row key={i}><T style={{ flex: 1 }}>{g.goal}</T><ScoreDots score={g.score} /></Row>
      ))}
      {d?.worked ? <T small>Worked well: {d.worked}</T> : null}
      {d?.home ? <T small>Try at home: {d.home}</T> : null}
    </Card>
  );
}

function ScoreDots({ score }: { score: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={SCORE_LABELS[score - 1] ?? ''}>
      {[1, 2, 3, 4, 5].map((n) => <View key={n} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: n <= score ? colors.ok : colors.line }} />)}
    </View>
  );
}

/** Replies under a summary or session, and a box for a parent to reply. */
export function Replies({ e, canReply }: { e: Ev; canReply: boolean }) {
  const { db } = useApp();
  const c = useCircle();
  const replies = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND kind = 'reply' AND ref_id = ? ORDER BY at", [c.circleId ?? '', e.id]);
  const [text, setText] = useState('');
  const send = async (t: string) => {
    if (!db || !c.actor || !t.trim()) return;
    await addEvent(db, c.actor, { kind: 'reply', text: t.trim(), refId: e.id, toPersonId: e.by_person_id });
    setText('');
  };
  return (
    <View style={{ gap: 6 }}>
      {replies.data.map((r) => <T key={r.id} small style={{ color: colors.body }}>↳ {r.by_name}: {r.text}</T>)}
      {canReply ? (
        <>
          <Chips>{['Thank you 🙏', 'Noted 👍', 'Please call me'].map((q) => <Chip key={q} label={q} onPress={() => send(q)} testID={`reply-${q.split(' ')[0]}`} />)}</Chips>
          <Row>
            <View style={{ flex: 1 }}><Field testID="reply-text" value={text} onChangeText={setText} placeholder="Write a reply" /></View>
            <Pressable accessibilityRole="button" onPress={() => send(text)} testID="reply-send" style={{ padding: 10 }}><T bold style={{ color: colors.pri }}>Send</T></Pressable>
          </Row>
        </>
      ) : null}
    </View>
  );
}
