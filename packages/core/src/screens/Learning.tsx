import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Buttons, Card, Row, Screen, T } from '../ui/kit';
import { HelpLabel, Info, Top } from '../ui/page';
import { colors } from '../theme';
import { Ev, parseJson, RoutineItem } from '../logic/day';
import { iconFor } from '../logic/icons';
import { CalmStep, showTime } from '../logic/parser';
import { daysWord, learn, LEARN_DAYS, Learning, Suggestion } from '../logic/learn';
import { addRoutineItem, saveCalmPlan, setRoutineTime } from '../data/actions';
import type { ChildWords } from '../logic/child';

const KINDS = "('routine_done','ram_doing','hard_moment','sos_open','sos_close')";

/** Four weeks of notes, worked out on this device. */
export function useLearning(circleId: string | null, ram: ChildWords): { data: Learning; plan: { steps: CalmStep[]; avoid: string | null; early_signs: string | null; call_after_min: number | null; version: number | null } | null } {
  const [since] = useState(() => new Date(Date.now() - (LEARN_DAYS + 1) * 86400000).toISOString());
  const ev = useQuery<Ev>(`SELECT id, kind, at, text, data, ref_id FROM event WHERE circle_id = ? AND at >= ? AND kind IN ${KINDS}`, [circleId ?? '', since]).data;
  const routine = useQuery<RoutineItem>('SELECT * FROM routine_item WHERE circle_id = ? AND active = 1', [circleId ?? '']).data;
  const planRow = useQuery<{ steps: string; avoid: string | null; early_signs: string | null; call_after_min: number | null; version: number | null }>('SELECT steps, avoid, early_signs, call_after_min, version FROM calm_plan WHERE circle_id = ?', [circleId ?? '']).data[0];
  const plan = planRow ? { ...planRow, steps: parseJson<CalmStep[]>(planRow.steps, []) } : null;
  const data = useMemo(() => learn({ events: ev, routine, calmSteps: plan?.steps ?? [], ram }), [ev, routine, planRow?.steps, ram.name, ram.pronoun]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, plan };
}

/** "Not now" hides a suggestion for a week; Home shows at most one card a day. Kept on this device. */
export function useLearnPrefs(circleId: string | null) {
  const { services } = useApp();
  const key = `samalacare.learn.${circleId ?? ''}`;
  const [prefs, setPrefs] = useState<{ snooze: Record<string, number>; day?: string }>({ snooze: {} });
  useEffect(() => { services.storage.get(key).then((v) => { try { if (v) setPrefs(JSON.parse(v)); } catch { /* ignore */ } }).catch(() => undefined); }, [key, services]);
  const save = useCallback((p: typeof prefs) => { setPrefs(p); services.storage.set(key, JSON.stringify(p)).catch(() => undefined); }, [key, services]);
  const today = new Date().toDateString();
  return {
    snoozed: (k: string) => (prefs.snooze[k] ?? 0) > Date.now(),
    doneToday: prefs.day === today,
    notNow: (k: string) => save({ snooze: { ...prefs.snooze, [k]: Date.now() + 7 * 86400000 }, day: today }),
    answered: () => save({ ...prefs, day: today }),
  };
}

export function useApply() {
  const { db } = useApp();
  const c = useCircle();
  return async (s: Suggestion, plan: ReturnType<typeof useLearning>['plan']) => {
    if (!db || !c.circleId) return;
    if (s.kind === 'time') await setRoutineTime(db, s.itemId, s.to);
    else if (s.kind === 'nap') await addRoutineItem(db, c.circleId, { time_hm: s.at, label: 'Nap', icon: 'rest', days: s.days });
    else if (s.kind === 'calm' && plan) {
      const steps = [...plan.steps];
      const i = steps.findIndex((x) => x.title === s.step);
      if (i > 0) { const [st] = steps.splice(i, 1); steps.unshift(st); }
      await saveCalmPlan(db, c.circleId, { steps, avoid: plan.avoid ?? '', early_signs: plan.early_signs ?? '', call_after_min: plan.call_after_min ?? 20, baseVersion: plan.version });
    }
  };
}

/** Home: one learned suggestion at a time. */
export function LearnCard() {
  const c = useCircle();
  const { data, plan } = useLearning(c.circleId, c.child);
  const prefs = useLearnPrefs(c.circleId);
  const apply = useApply();
  const [done, setDone] = useState<string | null>(null);
  if (done) return <Card tint={colors.okTint} testID="learn-done"><T bold>✓ {done}</T><T small mut>{c.ramName}'s phone follows the change from now on.</T></Card>;
  if (prefs.doneToday) return null;
  const s = data.suggestions.find((x) => !prefs.snoozed(x.key));
  if (!s) return null;
  return (
    <Card tint={colors.lavender} testID="learn-card">
      <Row>
        <T small bold style={{ flex: 1, color: colors.lavInk, letterSpacing: 1 }}>✨ LEARNED THIS WEEK</T>
        <Info k="learnCard" />
      </Row>
      <T bold large>{s.title}</T>
      <T small mut>{s.detail}</T>
      <Buttons>
        <Button testID="learn-yes" label={s.action} onPress={async () => { await apply(s, plan); prefs.answered(); setDone(s.kind === 'nap' ? `Nap added to ${c.child.his} day` : s.kind === 'calm' ? 'Calm plan reordered' : s.action.replace('Change to', 'Changed to')); }} />
        <Button testID="learn-not-now" variant="secondary" label="Not now" onPress={() => prefs.notNow(s.key)} />
      </Buttons>
    </Card>
  );
}

const clockOf = (m: number) => showTime(((m % 1440) + 1440) % 1440);

/** The child's tab: "What we're learning". */
export function LearningScreen() {
  const c = useCircle();
  const ram = c.ramName;
  const { his, he, s } = c.child;
  const { data, plan } = useLearning(c.circleId, c.child);
  const prefs = useLearnPrefs(c.circleId);
  const apply = useApply();
  const [applied, setApplied] = useState<Record<string, boolean>>({});
  const act = async (s: Suggestion) => { await apply(s, plan); setApplied({ ...applied, [s.key]: true }); };
  const sugFor = (pred: (s: Suggestion) => boolean) => data.suggestions.find(pred);
  const maxNight = Math.max(1, ...data.nights.perDay);

  return (
    <Screen>
      <Top title="What we're learning" help="learning" />
      <T mut>From the last 4 weeks of notes ({data.days} days with notes), worked out on this phone. Nothing leaves the phone, and nothing changes without your yes.</T>
      {data.days < 7 ? <Card><T>Keep noting {ram}'s day. After about a week of notes, this page starts to show {his} real times and what helps.</T></Card> : null}

      <Card testID="learn-real-day">
        <Row>
          <HelpLabel help="realDay">{c.child.His} real day</HelpLabel>
          {data.suggestions.length ? <View style={{ backgroundColor: colors.lavender, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><T small bold style={{ color: colors.lavInk }}>{data.suggestions.length} SUGGESTION{data.suggestions.length === 1 ? '' : 'S'}</T></View> : null}
        </Row>
        {data.realDay.length === 0 && !data.nap ? <T small mut>Not enough notes yet. Each "done" adds to this.</T> : null}
        {data.realDay.slice(0, 6).map((r) => {
          const s = sugFor((x) => x.kind === 'time' && x.itemId === r.item.id);
          const days = (r.item.days ?? '').split(',').filter(Boolean);
          return (
            <Row key={r.item.id}>
              <T style={{ fontSize: 26 }}>{iconFor(r.item.icon)}</T>
              <View style={{ flex: 1 }}>
                <T bold>{r.item.label}</T>
                <T small mut>Usual {clockOf(r.usual)} · really {r.from === r.to ? `~${clockOf(r.real)}` : Math.abs(r.real - r.usual) < 20 ? `${clockOf(r.from)} to ${clockOf(r.to)}` : `~${clockOf(r.real)}`}{r.steady / r.samples < 0.7 ? ', varies' : ''}{daysWord(days) === 'days' ? '' : ` on ${daysWord(days)}`} · {r.samples} days</T>
              </View>
              {s ? (applied[s.key] ? <T small bold style={{ color: colors.ok }}>Changed ✓</T> : <Button testID={`learn-change-${r.item.label}`} variant="ghost" label="Change" onPress={() => act(s)} />) : <T small mut>Leave</T>}
            </Row>
          );
        })}
        {data.nap ? (() => { const s = sugFor((x) => x.kind === 'nap'); return (
          <Row>
            <T style={{ fontSize: 26 }}>😴</T>
            <View style={{ flex: 1 }}>
              <T bold>Nap</T>
              <T small mut>Not in {his} day · happens {data.nap.seen} of {data.nap.of} {data.nap.days.length === 2 ? 'weekend days' : 'school days'}, ~{clockOf(data.nap.at)}</T>
            </View>
            {s ? (applied[s.key] ? <T small bold style={{ color: colors.ok }}>Added ✓</T> : <Button testID="learn-add-nap" variant="ghost" label="Add" onPress={() => act(s)} />) : null}
          </Row>
        ); })() : null}
      </Card>

      <Card testID="learn-nights">
        <HelpLabel help="nights">Nights</HelpLabel>
        <T large>{data.nights.week === 0 ? 'No night waking noted this week.' : `Woke at night ${data.nights.week} time${data.nights.week === 1 ? '' : 's'} this week${data.nights.around !== null ? `, mostly around ${clockOf(data.nights.around)}` : ''}.`}</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 60 }}>
          {data.nights.perDay.map((n, i) => <View key={i} style={{ flex: 1, height: n ? Math.max(14, (n / maxNight) * 56) : 5, borderRadius: 6, backgroundColor: n ? colors.lavInk : colors.line }} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>{data.nights.dayLabels.map((l, i) => <T key={i} small mut center style={{ flex: 1 }}>{l}</T>)}</View>
        <T small mut>{data.nights.month} night waking{data.nights.month === 1 ? '' : 's'} in 4 weeks, from "Woke up" taps between 10 PM and 5 AM.</T>
      </Card>

      <Card testID="learn-hard">
        <HelpLabel help="hardWhen">Hard moments</HelpLabel>
        {data.hard ? (
          <>
            <T large>{data.hard.inWindow} of the last {data.hard.total} were between {clockOf(data.hard.from)} and {clockOf(data.hard.to)}.</T>
            {data.hard.trigger ? <T>Most often started by: <T bold>{data.hard.trigger[0].toLowerCase()}</T> ({data.hard.trigger[1]} times).</T> : null}
          </>
        ) : <T small mut>Not enough hard moments noted to see a pattern. That may be good news.</T>}
      </Card>

      <Card testID="learn-helps">
        <HelpLabel help="helpsMost">What helps most</HelpLabel>
        {data.helps ? (() => { const s = sugFor((x) => x.kind === 'calm'); return (
          <>
            <T large>"{data.helps.step}" helped {data.helps.helped} of {data.helps.of} times, more than any other step.{s && !applied[s.key] ? ` Move it to step 1 of the calm plan?` : data.helps.position === 0 || applied[s?.key ?? ''] ? ' It is step 1 of the calm plan.' : ''}</T>
            {s && !applied[s.key] ? (
              <Buttons>
                <Button testID="learn-move-step" label="Move to step 1" onPress={() => act(s)} />
                {!prefs.snoozed(s.key) ? <Button variant="secondary" label="Not now" onPress={() => prefs.notNow(s.key)} /> : null}
              </Buttons>
            ) : null}
          </>
        ); })() : <T small mut>After a few calm-downs with SOS, this shows which step helps most.</T>}
      </Card>

      <T small mut>On {ram}'s phone, the free-time choices {he} pick{s} most come first. That is counted on {his} phone only.</T>
    </Screen>
  );
}
