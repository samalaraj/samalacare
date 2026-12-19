import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Card, Chip, Chips, Screen, T } from '../ui/kit';
import { HelpLabel, Info, Top } from '../ui/page';
import { colors } from '../theme';
import { Ev } from '../logic/day';
import { fairPrev, lastMonths, MonthStats, monthStory } from '../logic/month';

const KINDS = "('star','routine_done','hard_moment','sos_open','sos_close','ram_doing','session','ram_says')";

/** Six months of entries, counted on the device. */
export function useMonths(circleId: string | null, n = 6) {
  const [since] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - (n - 1), 1).toISOString(); });
  const q = useQuery<Ev>(`SELECT id, kind, at, text, data, by_role, ref_id FROM event WHERE circle_id = ? AND at >= ? AND kind IN ${KINDS}`, [circleId ?? '', since]);
  const months = useMemo(() => lastMonths(q.data, n), [q.data, n]);
  return { months, loading: q.isLoading };
}

/** Bars for one number across the months, oldest on the left. */
function Bars({ months, value, color, label, selected, unit }: { months: MonthStats[]; value: (m: MonthStats) => number; color: string; label: string; selected: string; unit?: string }) {
  const list = [...months].reverse();
  const max = Math.max(1, ...list.map(value));
  return (
    <View style={{ gap: 6 }}>
      <T small bold mut>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 90 }}>
        {list.map((m) => (
          <View key={m.key} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
            <T small bold style={{ fontSize: 12, color: m.key === selected ? colors.ink : colors.mut }}>{value(m)}{unit ?? ''}</T>
            <View style={{ width: '70%', height: Math.max(4, (value(m) / max) * 60), borderRadius: 6, backgroundColor: m.key === selected ? color : colors.line }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {list.map((m) => <T key={m.key} small mut center style={{ flex: 1, fontSize: 11 }}>{m.label.slice(0, 3)}</T>)}
      </View>
    </View>
  );
}

export function Progress() {
  const c = useCircle();
  const { months, loading } = useMonths(c.circleId);
  const [sel, setSel] = useState(0);
  const m = months[sel];
  const prevFull = months[sel + 1] ?? null;
  const prev = m ? fairPrev(m, prevFull) : null;
  const story = m ? monthStory(m, prevFull, c.ramName) : null;
  const vs = sel === 0 ? 'vs same days last month' : 'vs last month';
  return (
    <Screen>
      <Top title="Month by month" sub={`${c.ramName}'s last 6 months`} help="progress" />
      {loading ? <T mut>Counting…</T> : null}
      <Chips>
        {months.map((x, i) => <Chip key={x.key} label={x.label.split(' ')[0]} on={i === sel} onPress={() => setSel(i)} testID={`month-${x.key}`} />)}
      </Chips>
      {m && story ? (
        <>
          <Card tint={colors.lavender} testID="month-headline">
            <T small bold style={{ color: colors.lavInk, letterSpacing: 0.8 }}>{m.label.toUpperCase()}{sel === 0 ? ' · SO FAR' : ''}</T>
            <T bold large>{story.headline}</T>
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['🌤️', 'Calm days', `${m.calmDays}`, `of ${m.loggedDays} logged`],
              ['★', 'Stars', `${m.stars}`, prev ? `${m.stars >= prev.stars ? '+' : ''}${m.stars - prev.stars} ${vs}` : ''],
              ['🌧️', 'Hard moments', `${m.hard}`, prev ? (m.hard <= prev.hard ? `${prev.hard - m.hard} fewer ${vs.replace('vs ', 'than ')}` : `${m.hard - prev.hard} more ${vs.replace('vs ', 'than ')}`) : ''],
              ['⏱️', 'Calm after SOS', m.calmMinutes ? `${m.calmMinutes} min` : '–', `${m.sos} SOS`],
              ['🌙', 'Night wakings', `${m.nights}`, ''],
              ['🧩', 'Sessions', `${m.sessions}`, ''],
            ] as Array<[string, string, string, string]>).map(([icon, label, big, sub]) => (
              <View key={label} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 2 }}>
                <T small mut>{icon} {label}</T>
                <T bold style={{ fontSize: 24, lineHeight: 30 }}>{big}</T>
                {sub ? <T small mut style={{ fontSize: 12 }}>{sub}</T> : null}
              </View>
            ))}
          </View>
          <Card testID="month-working">
            <HelpLabel help="monthWorking">What's working</HelpLabel>
            {story.working.length ? story.working.map((l) => <T key={l}>✓ {l}</T>) : <T mut>Not enough entries yet to say.</T>}
          </Card>
          <Card testID="month-notyet">
            <HelpLabel help="monthNotYet">Still hard</HelpLabel>
            {story.notYet.length ? story.notYet.map((l) => <T key={l}>• {l}</T>) : <T mut>Nothing stands out. 🎉</T>}
          </Card>
          <Card>
            <HelpLabel help="progress">Six months at a glance</HelpLabel>
            <Bars months={months} value={(x) => x.calmDays} color={colors.ok} label="Calm days" selected={m.key} />
            <Bars months={months} value={(x) => x.hard} color={colors.sos} label="Hard moments" selected={m.key} />
            <Bars months={months} value={(x) => x.stars} color={colors.pri} label="Stars" selected={m.key} />
          </Card>
          {m.goals.length ? (
            <Card>
              <HelpLabel help="sessionGoals">Therapy goals this month</HelpLabel>
              {m.goals.map((g) => <T key={g.goal}>{g.goal}: {['Starting', 'With help', 'Sometimes', 'Often'][g.first - 1] ?? g.first} → {['Starting', 'With help', 'Sometimes', 'Often'][g.last - 1] ?? g.last}</T>)}
            </Card>
          ) : null}
          <T small mut center>Counted on this device from your own entries. It is not medical advice.</T>
        </>
      ) : null}
    </Screen>
  );
}

/** The monthly lift on Home: one line about this month so far, and a way into every month. */
export function MonthCard() {
  const { go } = useApp();
  const c = useCircle();
  const { months } = useMonths(c.circleId, 2);
  const m = months[0];
  if (!m || m.loggedDays < 3) return null;
  const story = monthStory(m, months[1] ?? null, c.ramName);
  return (
    <Card tint={colors.lavender} testID="month-card" onPress={() => go('progress')}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T small bold style={{ color: colors.lavInk, letterSpacing: 0.8, flex: 1 }}>✨ {m.label.split(' ')[0].toUpperCase()} SO FAR</T>
        <Info k="progress" />
      </View>
      <T bold>{story.headline}</T>
      {story.working[0] ? <T small>✓ {story.working[0]}</T> : null}
      <Pressable onPress={() => go('progress')}><T small bold style={{ color: colors.pri }}>See month by month ›</T></Pressable>
    </Card>
  );
}
