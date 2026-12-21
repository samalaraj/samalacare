import React from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle, usePending } from '../app/AppContext';
import { Button, Card, Gap, Label, Row, Screen, T } from '../ui/kit';
import { HelpLabel, Info } from '../ui/page';
import type { HelpKey } from '../logic/helpText';

const NEED_HELP: Record<string, HelpKey> = { backup: 'needBackup', family: 'needFamily', ram_phone: 'ramPhone', ram_consent: 'ramConsent', help_card: 'helpCard', fence: 'places', plan_conflict: 'calmPlan', sos: 'calmPlan' };
import { colors } from '../theme';
import { ago, clock, Ev, isToday, NoteBlock, todaysNotes, needsYou, nowAndNext, openSos, parseJson, RoutineItem, startOfToday, starsToday, todayAt } from '../logic/day';
import { iconFor } from '../logic/icons';
import { minutesOf, showTime } from '../logic/parser';
import { addEvent, completeRoutine } from '../data/actions';
import { rewardStatus, weekNews } from '../logic/care';
import { Replies } from './Session';
import { MonthCard } from './Progress';
import { LearnCard } from './Learning';
import { ChildWords, childWords } from '../logic/child';
import { OutButtons, OutCards, TripCard, usePlaces, useTrip } from './Places';

export function useCircleData(circleId: string | null) {
  const id = circleId ?? '';
  const routine = useQuery<RoutineItem>('SELECT * FROM routine_item WHERE circle_id = ? AND active = 1 ORDER BY time_hm', [id]);
  // Rounded to the day so the query (and the screen) doesn't restart on every render.
  const since = new Date(startOfToday().getTime() - 15 * 86400000).toISOString();
  const events = useQuery<Ev & { created_at: string }>('SELECT * FROM event WHERE circle_id = ? AND at >= ? ORDER BY at DESC', [id, since]);
  const rewards = useQuery<{ id: string; name: string; stars: number; daily: number | null; icon: string | null }>('SELECT id, name, stars, daily, icon FROM reward WHERE circle_id = ? AND active = 1 ORDER BY created_at', [id]);
  const members = useQuery<{ id: string; person_id: string | null; role: string; display_name: string; relation: string | null; phone: string | null; alerts_on: number; status: string; shift_start: string | null; shift_end: string | null; shift_days: string | null; on_shift: number | null }>(
    "SELECT * FROM membership WHERE circle_id = ? AND status <> 'removed' ORDER BY created_at", [id]);
  return { routine: routine.data, events: events.data, reward: rewards.data[0] ?? null, rewards: rewards.data, members: members.data, loaded: !events.isLoading && !members.isLoading };
}

const STATUS_KINDS = new Set(['ram_doing', 'routine_done', 'log', 'hard_moment', 'sos_open', 'sos_close', 'ram_help', 'calm_open', 'fence_exit', 'trip_late']);

export function describe(e: Ev, child: ChildWords = childWords(null)) {
  const { name, his } = child;
  switch (e.kind) {
    case 'routine_done': return `${e.text ?? 'Routine'} done`;
    case 'ram_doing': return `${e.by_name ?? name}: ${e.text ?? 'doing something'} (from ${his} phone)`;
    case 'hard_moment': return `A hard moment: ${e.text ?? ''}`.trim();
    case 'sos_open': return 'SOS opened';
    case 'sos_close': return 'Calm again after SOS';
    case 'ram_help': return `${name} asked for help`;
    case 'calm_open': return `${name} opened ${his} calm screen`;
    case 'star': return `Star for ${e.text ?? 'a routine'}`;
    case 'ram_says': return `${name} says "${e.text ?? ''}"`;
    case 'sos_step': return e.text ?? 'SOS step';
    case 'said': return `${e.by_name ?? 'Someone'} said: "${e.text ?? ''}"`;
    case 'shift_start': return `${e.by_name ?? 'Caregiver'} started the shift`;
    case 'shift_end': return `${e.by_name ?? 'Caregiver'} ended the shift`;
    case 'shift_summary': return `Shift summary from ${e.by_name ?? 'the caregiver'}: ${e.text ?? ''}`;
    case 'reply': return `${e.by_name ?? 'Family'} replied: "${e.text ?? ''}"`;
    case 'session': return `${e.text ?? 'Therapy session'}${e.by_name ? ` (${e.by_name})` : ''}`;
    case 'reward_given': return `${e.text ?? 'Reward'} given`;
    case 'reward_reached': return `Earned ${e.text ?? 'a reward'}`;
    case 'fence_exit': return e.text ?? 'Left a safe place';
    case 'trip_late': return e.text ?? 'Car trip is taking longer';
    case 'plan_conflict': return e.text ?? 'Calm plan changed on two phones';
    case 'plan_conflict_done': return `${e.by_name ?? 'Someone'} picked the calm plan to keep`;
    default: return e.text ?? 'Update';
  }
}

export function ParentHome() {
  const { session, go } = useApp();
  const c = useCircle();
  const places = usePlaces(c.circleId);
  const trip = useTrip(c.circleId);
  const { db } = useApp();
  const d = useCircleData(c.circleId);
  const pending = usePending();
  const helpCard = useQuery<{ id: string }>('SELECT id FROM help_card WHERE circle_id = ?', [c.circleId ?? '']);
  const consent = useQuery<{ answer: string }>("SELECT answer FROM consent WHERE circle_id = ? AND kind = 'ram_overall' ORDER BY created_at DESC LIMIT 1", [c.circleId ?? '']);

  const now = new Date();
  const ram = c.ramName;
  const { list, done, now: nowItem } = nowAndNext(d.routine, d.events, now);
  const latest = d.events.find((e) => STATUS_KINDS.has(e.kind ?? '') && isToday(e.at, now));
  const stars = starsToday(d.events, now);
  const sos = openSos(d.events, now);
  const ramSays = d.events.find((e) => e.kind === 'ram_says' && isToday(e.at, now));
  const ramMember = d.members.find((m) => m.role === 'ram');
  const needs = needsYou({
    events: d.events,
    hasBackupEmail: !!(c.me?.backup_email ?? session?.person.backup_email),
    backupSkippedAt: c.me?.backup_skipped_at ?? null,
    ramConsent: consent.data[0]?.answer ?? null,
    ramPhoneSetUp: !!ramMember && d.events.some((e) => e.by_role === 'ram'),
    familyCount: d.members.filter((m) => m.role === 'family').length,
    hasHelpCard: helpCard.isLoading ? undefined : helpCard.data.length > 0,
    child: c.child,
    now,
  });
  const notes = todaysNotes(d.events, now);
  const waiting = d.events.filter((e) => pending.has(e.id) && e.kind !== 'star').slice(0, 3);
  // Summaries and sessions from caregivers and therapists in the last two days.
  const fromCircle = d.events.filter((e) => (e.kind === 'shift_summary' || (e.kind === 'session' && e.by_role !== 'owner' && e.by_role !== 'family')) && e.at && now.getTime() - new Date(e.at).getTime() < 48 * 3600000).slice(0, 3);
  const earned = rewardStatus(d.rewards, d.events, now).filter((r) => r.earned && !r.given);
  const give = async (r: { id: string; name: string }) => { if (db && c.actor) await addEvent(db, c.actor, { kind: 'reward_given', text: r.name, refId: r.id, ramVisible: true }); };

  const openNeed = (key: string) => {
    if (key === 'sos') go('sos');
    else if (key === 'backup') go('backup');
    else if (key === 'family') go('addFamily');
    else if (key === 'ram_phone') go('ramPhone');
    else if (key === 'ram_consent') go('ramConsent');
    else if (key === 'help_card') go('helpCard');
    else if (key === 'fence') go('places');
    else if (key === 'plan_conflict') go('planConflict');
    else go('timeline');
  };

  const markDone = async (item: RoutineItem) => {
    if (!db || !c.actor || done.has(item.id)) return;
    await completeRoutine(db, c.actor, item, minutesOf(item.time_hm) <= now.getHours() * 60 + now.getMinutes() ? undefined : todayAt(minutesOf(item.time_hm)));
  };

  return (
    <Screen>
      {sos ? (
        <Card tint={colors.sosTint} onPress={() => go('sos')} testID="sos-open-card">
          <T bold style={{ color: colors.sos }}>SOS open since {clock(sos.at)}</T>
          <T small>Opened by {sos.by_name}. Tap to see the calm plan.</T>
        </Card>
      ) : null}

      {needs.filter((n) => n.key === 'help' || n.key === 'fence').map((n) => (
        <Card key={'top-' + n.key} tint={colors.sosTint} onPress={() => openNeed(n.key)} testID={`urgent-${n.key}`}>
          <T bold style={{ color: colors.sos }}>{n.title}</T>
          <T small>{n.detail}</T>
        </Card>
      ))}

      <Card testID="ram-now">
        <Row>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.pri, alignItems: 'center', justifyContent: 'center' }}>
            <T bold style={{ color: '#fff', fontSize: 22 }}>{ram[0]}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T bold large>{latest ? `${ram}: ${describe(latest, c.child)}` : nowItem ? `${ram}: ${nowItem.label} time` : `${ram}'s day`}</T>
            <T small mut>{latest ? `${clock(latest.at)} · ${ago(latest.at, now)}${latest.by_name ? ` · from ${latest.by_name}` : ''}` : 'Nothing logged yet today'}</T>
          </View>
          <View style={{ alignItems: 'center' }}>
            <T bold style={{ color: colors.star, fontSize: 20 }}>★ {stars}</T>
            <T small mut>today</T>
          </View>
          <Info k="ramDay" />
        </Row>
      </Card>

      {trip ? <TripCard trip={trip} /> : null}
      <LearnCard />
      <OutCards places={places} />

      <Button testID="talk" big icon="🎙️" label={`Tell me about ${ram}'s day`} onPress={() => go('talk')} />
      {places.length ? <OutButtons /> : null}

      <TodaysNotes blocks={notes} pending={pending} child={c.child} onAll={() => go('timeline')} />

      <WeekCard events={d.events} ram={c.child} always />
      <MonthCard />

      {ramSays ? (
        <Card>
          <HelpLabel help="ramSays">{parseJson<{ question?: string }>(ramSays.data, {}).question ? `${ram} answered: ${parseJson<{ question?: string }>(ramSays.data, {}).question}` : `${ram} says`}</HelpLabel>
          <T large>"{ramSays.text}"</T>
          <T small mut>{clock(ramSays.at)}</T>
        </Card>
      ) : null}

      {earned.map((r) => (
        <Card key={r.id} tint={colors.okTint} testID={`earned-${r.name}`}>
          <Row>
            <View style={{ flex: 1 }}><T bold>🎁 {ram} earned {r.name}</T><T small mut>{r.have} stars {r.period}</T></View>
            <Button label="Given ✓" variant="ok" onPress={() => give(r)} testID={`given-${r.name}`} />
            <Info k="earned" />
          </Row>
        </Card>
      ))}

      {fromCircle.map((e) => (
        <Card key={e.id} testID={`from-${e.kind}`}>
          <HelpLabel help="fromCircle">{e.kind === 'shift_summary' ? `Summary from ${e.by_name}` : `Session by ${e.by_name}`} · {e.at && !isToday(e.at) ? 'Yesterday ' : ''}{clock(e.at)}</HelpLabel>
          <T>{e.text}</T>
          <Replies e={e} canReply />
        </Card>
      ))}

      {needs.some((n) => n.key !== 'help' && n.key !== 'fence') ? (
        <View style={{ gap: 8 }}>
          <HelpLabel help="needsYou">Needs you · {needs.filter((n) => n.key !== 'help' && n.key !== 'fence').length}</HelpLabel>
          {needs.filter((n) => n.key !== 'help' && n.key !== 'fence').map((n) => (
            <Card key={n.key} onPress={() => openNeed(n.key)} style={{ borderLeftWidth: 4, borderLeftColor: n.key === "sos" || n.key === "help" ? colors.sos : colors.lavInk }} testID={`need-${n.key}`}>
              <Row>
                <View style={{ flex: 1 }}><T bold>{n.title}</T><T small mut>{n.detail}</T></View>
                <T bold style={{ color: colors.pri }}>{n.action}</T>
                <Info k={NEED_HELP[n.key] ?? 'needsYou'} />
              </Row>
            </Card>
          ))}
        </View>
      ) : needs.length ? null : (
        <Card tint={colors.okTint}><T style={{ color: colors.ok }}>All good. Nothing needs you right now.</T></Card>
      )}

      {waiting.length ? (
        <View style={{ gap: 6 }}>
          <HelpLabel help="waiting">Waiting to send</HelpLabel>
          {waiting.map((e) => (
            <Row key={e.id}><T style={{ flex: 1 }} numberOfLines={1}>{describe(e, c.child)}</T><T small bold style={{ color: colors.waiting }}>Waiting</T></Row>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <HelpLabel help="todayList">Today</HelpLabel>
        {list.length === 0 ? <T mut>No routine yet. Add one from the {ram} tab.</T> : null}
        {list.map((i) => {
          const isDone = done.has(i.id);
          return (
            <Pressable key={i.id} testID={`today-${i.label}`} accessibilityRole="button" accessibilityLabel={`${i.label}${isDone ? ', done' : ', tap to mark done'}`} onPress={() => markDone(i)}>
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

      <Gap />
      <T small mut center>SamalaCare holds your family's own know-how. It is not a medical service.</T>
    </Screen>
  );
}

/** Weekly good news, on Sunday and Monday: plain, kind counts. Always on the child tab too. */
export function WeekCard({ events, ram, always }: { events: Ev[]; ram: ChildWords | string; always?: boolean }) {
  const now = new Date();
  if (!always && now.getDay() !== 0 && now.getDay() !== 1) return null;
  const lines = weekNews(events, ram, now);
  if (!lines.length) return null;
  return (
    <Card tint={colors.okTint} testID="week-news">
      <HelpLabel help="weekNews">🌱 Good news this week</HelpLabel>
      {lines.map((l) => <T key={l}>{l}</T>)}
    </Card>
  );
}

/** Everything noted today, newest first, each with who wrote it and whether it has been sent yet. */
function TodaysNotes({ blocks, pending, child, onAll }: { blocks: NoteBlock[]; pending: Set<string>; child: ChildWords; onAll: () => void }) {
  const ram = child.name;
  const shown = blocks.slice(0, 6);
  return (
    <Card testID="todays-notes">
      <HelpLabel help="todaysNotes">Today's notes{blocks.length ? ` · ${blocks.length}` : ''}</HelpLabel>
      {shown.length === 0 ? <T mut>Nothing noted yet today. Tap "Tell me about {ram}'s day" to add a note.</T> : null}
      {shown.map((b) => {
        const waiting = pending.has(b.id) || b.items.some((e) => pending.has(e.id));
        return (
          <View key={b.id} testID={`note-${b.id}`} style={{ gap: 2, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.line }}>
            <T small mut>{clock(b.at)}{b.by ? ` · ${b.by}` : ''}{waiting ? ' · waiting to send' : ''}</T>
            {b.words ? <T>"{b.words}"</T> : null}
            {b.items.map((e) => (
              <T key={e.id} small={!!b.words} style={e.kind === 'hard_moment' || e.kind === 'sos_open' ? { color: colors.sos } : undefined}>
                {b.words ? `• ${clock(e.at)} ` : ''}{describe(e, child)}
              </T>
            ))}
          </View>
        );
      })}
      <Button testID="see-timeline" variant="ghost" label={blocks.length > shown.length ? `See all ${blocks.length}, and earlier days` : 'See earlier days'} onPress={onAll} />
    </Card>
  );
}
