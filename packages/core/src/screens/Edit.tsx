import React, { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Top as PageTop, HelpLabel } from '../ui/page';
import type { HelpKey } from '../logic/helpText';
import { colors, WEB_SWITCH } from '../theme';
import { parseJson } from '../logic/day';
import { ACTIVITY_WORDS, iconFor, IconKey, ICONS } from '../logic/icons';
import { CalmStep, findTime, hm, parseRoutine } from '../logic/parser';
import { addEvent, removeReward, removeRoutineItem, replaceRoutine, saveCalmPlan, saveRamProfile, saveReward, saveRoutineItem, setChimes } from '../data/actions';
import { useCircleData } from './ParentHome';
import { asPronoun } from '../logic/child';

function Top({ title, help, onBack }: { title: string; help?: HelpKey; onBack?: () => void }) {
  return <PageTop title={title} help={help} onBack={onBack} />;
}

export function EditProfile() {
  const { db, back } = useApp();
  const c = useCircle();
  const q = useQuery<{ name: string; pronoun: string | null; age: number | null; loves: string | null; about: string | null; hard: string | null; helps: string | null; chimes: number | null }>('SELECT * FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const p = q.data[0];
  const [f, setF] = useState({ name: '', pronoun: '', age: '', loves: '', about: '', hard: '', helps: '' });
  const [loaded, setLoaded] = useState(false);
  // Fill the form once. Later changes from other phones don't replace what is being typed.
  useEffect(() => {
    if (loaded || q.isLoading) return;
    if (p) setF({ name: p.name ?? '', pronoun: asPronoun(p.pronoun) ?? c.child.pronoun, age: p.age ? String(p.age) : '', loves: p.loves ?? '', about: p.about ?? '', hard: p.hard ?? '', helps: p.helps ?? '' });
    setLoaded(true);
  }, [q.isLoading, p, loaded]);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  if (!loaded) return <Screen><Top title={`About ${c.ramName}`} help="profile" /><T mut>Loading…</T></Screen>;
  return (
    <Screen>
      <Top title={`About ${c.ramName}`} help="profile" />
      <Field label="Name" value={f.name} onChangeText={set('name')} />
      <Label>Pronouns</Label>
      <Chips>
        {([['he', 'He / his'], ['she', 'She / her'], ['they', 'They / their']] as const).map(([k, l]) => (
          <Chip key={k} label={l} on={f.pronoun === k} onPress={() => setF({ ...f, pronoun: k })} testID={`pronoun-${k}`} />
        ))}
      </Chips>
      <Field label="Age" value={f.age} onChangeText={set('age')} keyboardType="number-pad" />
      <Field label="Loves" value={f.loves} onChangeText={set('loves')} />
      <Field label="About" value={f.about} onChangeText={set('about')} multiline />
      <Field label="What's hard" value={f.hard} onChangeText={set('hard')} multiline />
      <Field label="What helps" value={f.helps} onChangeText={set('helps')} multiline />
      <Row><View style={{ flex: 1 }}><T>Gentle chimes on {f.name || c.ramName}'s phone</T><T small mut>A soft sound at each time in {c.child.his} usual day.</T></View>
        <Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="chimes" value={(p?.chimes ?? 1) === 1} onValueChange={(v) => { if (db && c.circleId) setChimes(db, c.circleId, v); }} /></Row>
      <Button label="Save" onPress={async () => {
        if (!db || !c.circleId) return;
        await saveRamProfile(db, c.circleId, { name: f.name.trim() || p?.name || c.ramName, pronoun: asPronoun(f.pronoun), age: f.age ? Number(f.age) : null, loves: f.loves, about: f.about, hard: f.hard, helps: f.helps });
        back();
      }} />
    </Screen>
  );
}

const ICON_CHOICES = Array.from(new Set(ACTIVITY_WORDS.map((a) => a.icon).concat(['star', 'train', 'draw'] as IconKey[])));

export function EditRoutine() {
  const { db } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const [editing, setEditing] = useState<{ id?: string; time: string; label: string; icon: string; star: boolean } | null>(null);
  const [said, setSaid] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (editing)
    return (
      <Screen>
        <Top title={editing.id ? 'Change activity' : 'Add activity'} help="routine" onBack={() => setEditing(null)} />
        <Field label="Time (like 7:30 or 6 pm)" value={editing.time} onChangeText={(t) => setEditing({ ...editing, time: t })} />
        <Field label="Activity" value={editing.label} onChangeText={(t) => setEditing({ ...editing, label: t })} />
        <Label>Picture</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ICON_CHOICES.map((k) => (
            <Pressable key={k} onPress={() => setEditing({ ...editing, icon: k })} accessibilityLabel={k}
              style={{ width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: editing.icon === k ? colors.pri : colors.line, backgroundColor: colors.card }}>
              <T style={{ fontSize: 26 }}>{ICONS[k]}</T>
            </Pressable>
          ))}
        </View>
        <Row><T style={{ flex: 1 }}>Earns a star</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={editing.star} onValueChange={(v) => setEditing({ ...editing, star: v })} /></Row>
        {error ? <Notice tone="warn">{error}</Notice> : null}
        <Button label="Save" onPress={async () => {
          const t = findTime(editing.time, true);
          if (!t || !editing.label.trim()) { setError('Please give a time like 7:30 and a name.'); return; }
          if (!db || !c.circleId) return;
          await saveRoutineItem(db, c.circleId, { id: editing.id, time_hm: hm(t.minutes), label: editing.label.trim(), icon: editing.icon, earns_star: editing.star ? 1 : 0 });
          setEditing(null); setError(null);
        }} />
        {editing.id ? <Button variant="ghost" label="Remove this activity" onPress={async () => { if (db) await removeRoutineItem(db, editing.id!); setEditing(null); }} /> : null}
        <Button variant="ghost" label="Cancel" onPress={() => setEditing(null)} />
      </Screen>
    );

  return (
    <Screen>
      <Top title={`${c.ramName}'s usual day`} help="routine" />
      {d.routine.map((i) => (
        <Card key={i.id} onPress={() => setEditing({ id: i.id, time: i.time_hm ?? '', label: i.label ?? '', icon: i.icon ?? 'star', star: (i.earns_star ?? 1) === 1 })}>
          <Row><T mut style={{ width: 60 }}>{i.time_hm}</T><T>{iconFor(i.icon)}</T><T style={{ flex: 1 }}>{i.label}</T>{i.earns_star ? <T style={{ color: colors.star }}>★</T> : null}</Row>
        </Card>
      ))}
      <Button label="Add activity" variant="secondary" onPress={() => setEditing({ time: '', label: '', icon: 'star', star: true })} />
      <Card>
        <HelpLabel help="routine">Or say the whole day again</HelpLabel>
        <Field value={said} onChangeText={setSaid} multiline placeholder="Up 6:30, brush 7, breakfast 8, car to centre 9, bed 10" />
        <Button label="Replace the day" variant="secondary" disabled={!said.trim()} onPress={async () => {
          const items = parseRoutine(said);
          if (!items.length) { setError("I didn't catch any times."); return; }
          if (db && c.circleId) await replaceRoutine(db, c.circleId, items);
          setSaid(''); setError(null);
        }} />
        {error ? <Notice tone="warn">{error}</Notice> : null}
      </Card>
    </Screen>
  );
}

export function EditCalmPlan() {
  const { db, back } = useApp();
  const c = useCircle();
  const q = useQuery<{ steps: string; avoid: string | null; early_signs: string | null; call_after_min: number | null; version: number | null }>('SELECT * FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [steps, setSteps] = useState<CalmStep[]>([]);
  const [avoid, setAvoid] = useState('');
  const [early, setEarly] = useState('');
  const [callAfter, setCallAfter] = useState('20');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (loaded || q.isLoading) return;
    const p = q.data[0];
    setSteps(parseJson<CalmStep[]>(p?.steps, []));
    setAvoid(p?.avoid ?? ''); setEarly(p?.early_signs ?? ''); setCallAfter(String(p?.call_after_min ?? 20));
    setBaseVersion(p?.version ?? null);
    setLoaded(true);
  }, [q.isLoading, q.data, loaded]);

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    const n = [...steps];
    [n[i], n[j]] = [n[j], n[i]];
    setSteps(n);
  };
  const setStep = (i: number, k: keyof CalmStep, v: string) => setSteps(steps.map((s, j) => (j === i ? { ...s, [k]: v } : s)));

  // Show the form only once the saved plan is in it, so nothing typed is replaced by the load.
  if (!loaded) return <Screen><Top title={`${c.ramName}'s calm plan`} help="calmPlan" /><T mut>Loading…</T></Screen>;
  return (
    <Screen>
      <Top title={`${c.ramName}'s calm plan`} help="calmPlan" />
      <T mut>Your family's own know-how, in your words. It opens exactly as you write it, on every phone, with no internet. It is not medical advice.</T>
      <Field testID="plan-early" label="Early signs" value={early} onChangeText={setEarly} placeholder="Covers ears, paces, repeats words" />
      <HelpLabel help="calmSteps">What helps, in order</HelpLabel>
      {steps.map((s, i) => (
        <Card key={i}>
          <Row><T bold style={{ flex: 1 }}>Step {i + 1}</T>
            <Button variant="ghost" label="↑" onPress={() => move(i, -1)} accessibilityLabel="Move up" />
            <Button variant="ghost" label="↓" onPress={() => move(i, 1)} accessibilityLabel="Move down" />
            <Button variant="ghost" label="✕" onPress={() => setSteps(steps.filter((_, j) => j !== i))} accessibilityLabel="Remove step" />
          </Row>
          <Field value={s.title} onChangeText={(v) => setStep(i, 'title', v)} placeholder="Make it quiet" />
          <Field value={s.detail} onChangeText={(v) => setStep(i, 'detail', v)} placeholder="TV off, lights low" />
        </Card>
      ))}
      <Button variant="secondary" label="Add a step" onPress={() => setSteps([...steps, { title: '', detail: '' }])} />
      <Field testID="plan-avoid" label="Please avoid" value={avoid} onChangeText={setAvoid} placeholder="Touching or holding, many people around" />
      <Field label="Suggest calling for help after (minutes)" value={callAfter} onChangeText={setCallAfter} keyboardType="number-pad" />
      <Button testID="plan-save" label="Save for every phone" onPress={async () => {
        if (!db || !c.circleId) return;
        await saveCalmPlan(db, c.circleId, { steps: steps.filter((s) => s.title.trim()), avoid, early_signs: early, call_after_min: Number(callAfter) || 20, baseVersion });
        back();
      }} />
    </Screen>
  );
}

export function EditReward() {
  const { db, back } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const [editing, setEditing] = useState<{ id?: string; name: string; stars: string; daily: number } | null>(null);
  if (editing)
    return (
      <Screen>
        <Top title={editing.id ? 'Change reward' : 'New reward'} help="rewards" onBack={() => setEditing(null)} />
        <T mut>Pick it together with {c.ramName}, from things {c.child.he} truly love{c.child.s}.</T>
        <Field testID="reward-name" label="Reward" value={editing.name} onChangeText={(v) => setEditing({ ...editing, name: v })} placeholder="A bag of chips" />
        <Field testID="reward-stars" label="Stars needed" value={editing.stars} onChangeText={(v) => setEditing({ ...editing, stars: v })} keyboardType="number-pad" />
        <Chips>
          <Chip label="In one day" on={editing.daily === 1} onPress={() => setEditing({ ...editing, daily: 1 })} testID="reward-daily" />
          <Chip label="In one week" on={editing.daily === 0} onPress={() => setEditing({ ...editing, daily: 0 })} testID="reward-weekly" />
        </Chips>
        <Button testID="reward-save" label="Save" disabled={!editing.name.trim()} onPress={async () => {
          if (!db || !c.circleId) return;
          await saveReward(db, c.circleId, { id: editing.id, name: editing.name.trim(), stars: Math.max(1, Number(editing.stars) || 10), daily: editing.daily });
          setEditing(null);
        }} />
        {editing.id ? <Button variant="ghost" label="Remove this reward" onPress={async () => { if (db && editing.id) await removeReward(db, editing.id); setEditing(null); }} /> : null}
        <Button variant="ghost" label="Cancel" onPress={() => setEditing(null)} />
      </Screen>
    );
  return (
    <Screen>
      <Top title="Rewards" help="rewards" />
      <T mut>{c.ramName} sees how many stars {c.child.he} {c.child.has} for each reward. Stars are never taken away.</T>
      {d.rewards.map((r) => (
        <Card key={r.id} onPress={() => setEditing({ id: r.id, name: r.name, stars: String(r.stars), daily: r.daily ?? 1 })} testID={`reward-${r.name}`}>
          <Row><T style={{ flex: 1 }}>🎁 {r.name}</T><T mut>{r.stars} stars {(r.daily ?? 1) === 1 ? 'in a day' : 'in a week'}</T></Row>
        </Card>
      ))}
      <Button testID="reward-add" variant="secondary" label="Add a reward" icon="➕" onPress={() => setEditing({ name: '', stars: d.rewards.length ? '30' : '10', daily: d.rewards.length ? 0 : 1 })} />
      <Button label="Done" onPress={back} />
    </Screen>
  );
}

interface PlanVersion { early_signs: string | null; steps: string | null; avoid: string | null; call_after_min: number | null }

function PlanSummary({ p }: { p: PlanVersion }) {
  const steps = parseJson<CalmStep[]>(p.steps, []).filter((s) => s.title);
  return (
    <View style={{ gap: 4 }}>
      {p.early_signs ? <T small><T small bold>Early signs: </T>{p.early_signs}</T> : null}
      {steps.map((s, i) => <T key={i} small>{i + 1}. <T small bold>{s.title}</T>{s.detail ? ` (${s.detail})` : ''}</T>)}
      {p.avoid ? <T small><T small bold>Avoid: </T>{p.avoid}</T> : null}
      <T small mut>Suggest calling for help after {p.call_after_min ?? 20} minutes</T>
    </View>
  );
}

/** The calm plan was changed on two phones with no internet. Show both; a parent keeps one. */
export function PlanConflict() {
  const { db, back } = useApp();
  const c = useCircle();
  const plan = useQuery<PlanVersion & { updated_by: string | null; updated_at: string | null }>('SELECT * FROM calm_plan WHERE circle_id = ?', [c.circleId ?? '']);
  const conflicts = useQuery<{ id: string; by_name: string | null; at: string; data: string }>(
    "SELECT id, by_name, at, data FROM event WHERE circle_id = ? AND kind = 'plan_conflict' AND id NOT IN (SELECT ref_id FROM event WHERE kind = 'plan_conflict_done' AND ref_id IS NOT NULL) ORDER BY at DESC LIMIT 1",
    [c.circleId ?? '']);
  const members = useQuery<{ person_id: string; display_name: string | null }>('SELECT person_id, display_name FROM membership WHERE circle_id = ?', [c.circleId ?? '']);
  const conflict = conflicts.data[0];
  const current = plan.data[0];
  if (!conflict || !current)
    return (
      <Screen>
        <Top title="Calm plan" help="calmPlan" />
        <Notice>{conflicts.isLoading ? 'Loading…' : 'Nothing to pick. The calm plan is the same on every phone.'}</Notice>
        <Button variant="secondary" label="Back" onPress={back} />
      </Screen>
    );
  const other = parseJson<PlanVersion>(conflict.data, { early_signs: null, steps: null, avoid: null, call_after_min: null });
  const savedBy = members.data.find((m) => m.person_id === current.updated_by)?.display_name ?? 'Another phone';
  const done = async (keepOther: boolean) => {
    if (!db || !c.circleId || !c.actor) return;
    if (keepOther) await saveCalmPlan(db, c.circleId, { steps: parseJson<CalmStep[]>(other.steps, []), avoid: other.avoid ?? '', early_signs: other.early_signs ?? '', call_after_min: other.call_after_min ?? 20 });
    await addEvent(db, c.actor, { kind: 'plan_conflict_done', refId: conflict.id, text: keepOther ? `Kept ${conflict.by_name ?? 'the other'}'s calm plan` : `Kept ${savedBy}'s calm plan`, ramVisible: false });
    back();
  };
  return (
    <Screen>
      <Top title="Two versions of the calm plan" help="calmPlan" />
      <T mut>The calm plan was changed on two phones while one had no internet. Every phone is using the first one below. Pick the one to keep. You can change it again after.</T>
      <Card testID="plan-current">
        <Label>In use now · saved by {savedBy}</Label>
        <PlanSummary p={current} />
        <Button testID="keep-current" label="Keep this one" onPress={() => done(false)} />
      </Card>
      <Card testID="plan-other">
        <Label>Changed offline by {conflict.by_name ?? 'someone'}</Label>
        <PlanSummary p={other} />
        <Button testID="keep-other" variant="secondary" label="Keep this one instead" onPress={() => done(true)} />
      </Card>
    </Screen>
  );
}
