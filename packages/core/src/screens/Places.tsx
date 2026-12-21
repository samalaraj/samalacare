import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Buttons, Card, Chip, Chips, Field, Notice, Row, Screen, T } from '../ui/kit';
import { Top, HelpLabel, Info } from '../ui/page';
import { colors, WEB_SWITCH } from '../theme';
import { ago, clock } from '../logic/day';
import { WEEK_DAYS } from '../logic/care';
import { findTime, hm, minutesOf, showTime } from '../logic/parser';
import { hoursText, isOut, outLive, overlaps, Slot, slotColumns, slotsOf, when, WEEKDAYS } from '../logic/places';
import { endOutPlace, endTrip, PlaceDraft, removePlace, savePlace, setLocationOn, startTrip } from '../data/actions';

// Safe places and "where is Ram". Location is only shared from Ram's phone after a parent says yes,
// is seen only by the family, and is kept 30 days. A place can have several time slots (overlaps
// are fine: the overlap counts as travel time). "We're out" adds a short place that ends by itself,
// and "In the car now" pauses leaving alerts until the phone arrives.

export interface PlaceRow {
  id: string; name: string; lat: number; lng: number; radius_m: number;
  hours_from: string | null; hours_to: string | null; days: string | null; active: number | null;
  slots: string | null; kind: string | null; until: string | null; drive_min: number | null;
}
export interface TripRow { id: string; to_place_id: string | null; to_name: string; started_at: string; due_at: string; status: string; by_name: string | null }

/** Active places. A "We're out" place drops out once its time is over. */
export function usePlaces(circleId: string | null) {
  const rows = useQuery<PlaceRow>('SELECT * FROM place WHERE circle_id = ? AND active = 1 ORDER BY created_at', [circleId ?? '']).data;
  const now = new Date();
  return rows.filter((p) => !isOut(p) || outLive(p, now));
}

export function useTrip(circleId: string | null): TripRow | null {
  const rows = useQuery<TripRow>("SELECT * FROM trip WHERE circle_id = ? AND status IN ('on', 'late') ORDER BY started_at DESC LIMIT 1", [circleId ?? '']).data;
  const t = rows[0];
  if (!t) return null;
  const due = when(t.due_at);
  return due && Date.now() - due.getTime() < 3 * 3600000 ? t : null;
}

export const mapLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

/** "12.9716, 77.5946" or a Google Maps link with @lat,lng or q=lat,lng. */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const m = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]); const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const timeOf = (d: Date | null) => (d ? showTime(d.getHours() * 60 + d.getMinutes()) : '');
const distText = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(m % 1000 ? 1 : 0)} km`);

/** A stepped slider that works the same with a finger, a mouse or a screen reader. */
export function StepSlider({ values, value, onChange, format, testID }: { values: number[]; value: number; onChange: (v: number) => void; format: (v: number) => string; testID?: string }) {
  const idx = Math.max(0, values.indexOf(value));
  return (
    <View testID={testID} accessibilityRole="adjustable" accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(values[Math.min(values.length - 1, Math.max(0, idx + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))])}>
      <T bold large style={{ color: colors.pri }}>{format(value)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 44 }}>
        <View style={{ position: 'absolute', left: 14, right: 14, height: 6, borderRadius: 3, backgroundColor: colors.line }} />
        <View style={{ position: 'absolute', left: 14, width: `${(idx / (values.length - 1)) * 100}%`, maxWidth: '96%', height: 6, borderRadius: 3, backgroundColor: colors.pri }} />
        {values.map((v, i) => (
          <Pressable key={v} testID={testID ? `${testID}-${v}` : undefined} accessibilityLabel={format(v)} onPress={() => onChange(v)}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 44 }}>
            <View style={{ width: i === idx ? 26 : 14, height: i === idx ? 26 : 14, borderRadius: 13, backgroundColor: i <= idx ? colors.pri : '#fff', borderWidth: 2, borderColor: i <= idx ? colors.pri : colors.line }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {values.map((v) => <T key={v} small mut style={{ flex: 1, textAlign: 'center' }}>{format(v)}</T>)}
      </View>
    </View>
  );
}

interface SlotDraft { from: string; to: string; days: string[] }
type Editing = PlaceDraft & { where: string; slotList: SlotDraft[] };

const toDraft = (s: Slot): SlotDraft => ({ from: showTime(minutesOf(s.from)), to: showTime(minutesOf(s.to)), days: (s.days || WEEKDAYS).split(',').filter(Boolean) });

/** The car trip card, shown on Home and on Safe places while a trip is on. */
export function TripCard({ trip }: { trip: TripRow }) {
  const { db } = useApp();
  const late = trip.status === 'late' || (when(trip.due_at)?.getTime() ?? 0) + 15 * 60000 < Date.now();
  return (
    <Card tint={late ? colors.sosTint : colors.tint} testID="trip-card">
      <Row>
        <T bold style={{ flex: 1, color: late ? colors.sos : colors.ink }}>🚗 In the car to {trip.to_name}</T>
        <Info k="trip" />
      </Row>
      <T small>{late ? `Should have arrived by ${timeOf(when(trip.due_at))}. The family has been told.` : `Due about ${timeOf(when(trip.due_at))}. Leaving alerts are paused until then.`}{trip.by_name ? ` Started by ${trip.by_name}.` : ''}</T>
      <Buttons>
        <Button testID="trip-arrived" variant="ok" label="We've arrived" onPress={() => db && endTrip(db, trip.id, true)} />
        <Button testID="trip-end" variant="ghost" label="End trip" onPress={() => db && endTrip(db, trip.id, false)} />
      </Buttons>
    </Card>
  );
}

/** "We're out" places that are on right now. */
export function OutCards({ places }: { places: PlaceRow[] }) {
  const { db } = useApp();
  const now = new Date();
  return (
    <>
      {places.filter((p) => outLive(p, now)).map((p) => (
        <Card key={p.id} tint={colors.lavender} testID={`out-${p.name}`}>
          <Row>
            <T bold style={{ flex: 1 }}>📍 Out at {p.name}</T>
            <Info k="outNow" />
          </Row>
          <T small>{hoursText(p)} · {distText(p.radius_m)} around. Leaving it before then tells the family.</T>
          <Button testID={`out-end-${p.name}`} variant="ghost" label="We're done, end it" onPress={() => db && endOutPlace(db, p.id)} />
        </Card>
      ))}
    </>
  );
}

/** Two quick buttons: "We're out" and "In the car now". */
export function OutButtons() {
  const { go, services } = useApp();
  return (
    <Buttons>
      {services.location ? <Button testID="quick-out" variant="secondary" icon="📍" label="We're out" onPress={() => go('outNow')} /> : null}
      <Button testID="quick-car" variant="secondary" icon="🚗" label="In the car now" onPress={() => go('carTrip')} />
    </Buttons>
  );
}

/** "Find Ram's phone now": asks his phone once. No moving trail is kept (0.8.3). */
function FindPhone({ ram, seenAt }: { ram: string; seenAt: string | null }) {
  const { api } = useApp();
  const [askedAt, setAskedAt] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const answered = askedAt !== null && seenAt !== null && new Date(seenAt).getTime() >= askedAt - 60_000;
  return (
    <View style={{ gap: 6 }}>
      <Button testID="find-ram-phone" icon="📍" label={`Find ${ram}'s phone now`} busy={busy} onPress={async () => {
        setBusy(true); setMsg(null);
        try { await api.askLocation(); setAskedAt(Date.now()); }
        catch (e) { setMsg(e instanceof Error ? e.message : 'Could not ask. Please try again.'); }
        finally { setBusy(false); }
      }} />
      {askedAt !== null && !answered ? <Notice testID="find-asked">{`Asked ${ram}'s phone. If SamalaCare is open on it, the answer comes in a few seconds. If not, it can take up to 15 minutes.`}</Notice> : null}
      {answered ? <T testID="find-answered" small bold style={{ color: colors.ok }}>{`${ram}'s phone answered.`}</T> : null}
      {msg ? <Notice tone="warn">{msg}</Notice> : null}
    </View>
  );
}

export function Places() {
  const { db, services } = useApp();
  const c = useCircle();
  const places = usePlaces(c.circleId);
  const trip = useTrip(c.circleId);
  const prof = useQuery<{ location_on: number | null }>('SELECT location_on FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const last = useQuery<{ lat: number; lng: number; at: string; place_name: string | null; accuracy_m: number | null }>('SELECT * FROM last_location WHERE circle_id = ?', [c.circleId ?? '']);
  const on = (prof.data[0]?.location_on ?? 0) === 1;
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const l = last.data[0];
  const usual = places.filter((p) => !isOut(p));
  const overlap = overlaps(usual);

  const startNew = () => { setError(null); setEditing({ name: '', lat: 0, lng: 0, radius_m: 200, hours_from: null, hours_to: null, days: null, drive_min: null, where: '', slotList: [] }); };
  const useHere = async () => {
    if (!services.location || !editing) return;
    setBusy(true); setError(null);
    try { const h = await services.location.here(); setEditing({ ...editing, where: `${h.lat.toFixed(6)}, ${h.lng.toFixed(6)}` }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not find where you are. Please allow location, or paste a map link.'); }
    finally { setBusy(false); }
  };
  const setSlot = (i: number, s: Partial<SlotDraft>) => editing && setEditing({ ...editing, slotList: editing.slotList.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  const save = async () => {
    if (!db || !c.circleId || !editing) return;
    const pos = parseLatLng(editing.where);
    if (!editing.name.trim()) { setError('Please give the place a name, like Home or School.'); return; }
    if (!pos) { setError('Please tap "Use where I am now", or paste a Google Maps link or "12.97, 77.59".'); return; }
    const slots: Slot[] = [];
    for (const s of editing.slotList) {
      if (!s.from.trim() && !s.to.trim()) continue;
      const f = findTime(s.from); const t = findTime(s.to);
      if (!f || !t) { setError('Please type each time like 9:00 am and 3:30 pm, or remove that time.'); return; }
      if (!s.days.length) { setError('Please pick at least one day for each time.'); return; }
      slots.push({ from: hm(f.minutes), to: hm(t.minutes), days: WEEK_DAYS.map(([k]) => k).filter((k) => s.days.includes(k)).join(',') });
    }
    await savePlace(db, c.circleId, { id: editing.id, name: editing.name.trim(), lat: pos.lat, lng: pos.lng, radius_m: editing.radius_m, kind: 'place', until: null, drive_min: editing.drive_min ?? null, ...slotColumns(slots) });
    setEditing(null);
  };

  if (editing)
    return (
      <Screen>
        <Top title={editing.id ? 'Change place' : 'New safe place'} help="places" onBack={() => setEditing(null)} />
        <Field testID="place-name" label="Name" value={editing.name} onChangeText={(v) => setEditing({ ...editing, name: v })} placeholder="School" />
        <HelpLabel help="placeWhere">Where is it?</HelpLabel>
        {services.location ? <Button testID="place-here" variant="secondary" icon="📍" label="Use where I am now" busy={busy} onPress={useHere} /> : null}
        <Field testID="place-where" value={editing.where} onChangeText={(v) => setEditing({ ...editing, where: v })} placeholder="Or paste a Google Maps link" />
        <HelpLabel help="placeSize">How big?</HelpLabel>
        <StepSlider testID="place-size" values={[100, 200, 300, 500, 750, 1000]} value={editing.radius_m} format={distText} onChange={(v) => setEditing({ ...editing, radius_m: v })} />
        <HelpLabel help="placeHours">When should {c.ramName} be here?</HelpLabel>
        {editing.slotList.length === 0 ? <T small mut>Any time. Add times if {c.ramName} is only here at some hours, such as 7 to 9 am and 4 pm to 7 am for Home.</T> : null}
        {editing.slotList.map((s, i) => (
          <Card key={i} testID={`slot-${i}`}>
            <Row>
              <View style={{ flex: 1 }}><Field testID={i === 0 ? 'place-from' : `place-from-${i}`} value={s.from} onChangeText={(v) => setSlot(i, { from: v })} placeholder="9:00 am" /></View>
              <T mut>to</T>
              <View style={{ flex: 1 }}><Field testID={i === 0 ? 'place-to' : `place-to-${i}`} value={s.to} onChangeText={(v) => setSlot(i, { to: v })} placeholder="3:30 pm" /></View>
            </Row>
            <Chips>{WEEK_DAYS.map(([k, lab]) => <Chip key={k} label={lab} on={s.days.includes(k)} onPress={() => setSlot(i, { days: s.days.includes(k) ? s.days.filter((x) => x !== k) : [...s.days, k] })} />)}</Chips>
            <Button variant="ghost" label="Remove this time" testID={`slot-remove-${i}`} onPress={() => setEditing({ ...editing, slotList: editing.slotList.filter((_, j) => j !== i) })} />
          </Card>
        ))}
        <Button testID="slot-add" variant="secondary" icon="➕" label={editing.slotList.length ? 'Add another time' : 'Add a time'} onPress={() => setEditing({ ...editing, slotList: [...editing.slotList, { from: '', to: '', days: WEEKDAYS.split(',') }] })} />
        <HelpLabel help="driveTime">Usual time by car from Home (optional)</HelpLabel>
        <Chips>{[0, 10, 15, 20, 30, 45, 60].map((m) => <Chip key={m} testID={`drive-${m}`} label={m ? `${m} min` : 'None'} on={(editing.drive_min ?? 0) === m} onPress={() => setEditing({ ...editing, drive_min: m || null })} />)}</Chips>
        <T small mut>If {c.ramName}'s phone leaves this place in these times, the family gets a text and the support desk is told. If two places' times overlap, that overlap counts as travel time between them.</T>
        {error ? <Notice tone="warn">{error}</Notice> : null}
        <Button testID="place-save" label="Save place" onPress={save} />
        {editing.id ? <Button variant="ghost" label="Remove this place" onPress={async () => { if (db && editing.id) await removePlace(db, editing.id); setEditing(null); }} /> : null}
      </Screen>
    );

  return (
    <Screen>
      <Top title="Safe places" sub={`Where is ${c.ramName}`} help="places" />
      {asking ? (
        <Card tint={colors.warnBg}>
          <T bold>Share location from {c.ramName}'s phone?</T>
          <T small>{c.ramName}'s phone tells the family where it is only when someone in the family taps "Find {c.ramName}'s phone now", and if it leaves a safe place. It does not keep a trail of where {c.child.he} go{c.child.s === 's' ? 'es' : ''}. Only the family sees it. It is kept for 30 days, then deleted. Please also tell {c.ramName}, in {c.child.his} own way.</T>
          <Button testID="location-yes" label="Yes, turn it on" onPress={async () => { if (db && c.circleId && c.actor) await setLocationOn(db, c.circleId, c.actor.personId, true); setAsking(false); }} />
          <Button variant="ghost" label="Not now" onPress={() => setAsking(false)} />
        </Card>
      ) : (
        <Row>
          <T style={{ flex: 1 }}>Location from {c.ramName}'s phone</T>
          <Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="location-on" value={on} onValueChange={(v) => { if (v) setAsking(true); else if (db && c.circleId && c.actor) setLocationOn(db, c.circleId, c.actor.personId, false); }} />
        </Row>
      )}
      {on ? <FindPhone ram={c.ramName} seenAt={l?.at ?? null} /> : null}
      {on ? (
        l ? (
          <Card testID="last-location">
            <T bold large>{l.place_name ? `At ${l.place_name}` : 'Not at a safe place'}</T>
            <T small mut>Seen {clock(l.at)} · {ago(l.at)}{l.accuracy_m ? ` · within ${l.accuracy_m} m` : ''}</T>
            <Button variant="secondary" icon="🗺️" label="Open in Maps" onPress={() => Linking.openURL(mapLink(l.lat, l.lng))} />
          </Card>
        ) : <Notice>{`No answer from ${c.ramName}'s phone yet. Open SamalaCare on it once, and allow location "all the time". Then tap "Find ${c.ramName}'s phone now".`}</Notice>
      ) : null}
      {trip ? <TripCard trip={trip} /> : null}
      <OutCards places={places} />
      <OutButtons />
      <HelpLabel help="places">Safe places</HelpLabel>
      {usual.length === 0 ? <T mut>No safe places yet. Add Home, School or the therapy centre.</T> : null}
      {usual.map((p) => (
        <Card key={p.id} testID={`place-${p.name}`} onPress={() => { setError(null); setEditing({ ...p, kind: 'place', where: `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`, slotList: slotsOf(p).map(toDraft) }); }}>
          <T bold>📍 {p.name}</T>
          <T small mut>{distText(p.radius_m)} · {hoursText(p)}{p.drive_min ? ` · ${p.drive_min} min by car` : ''}</T>
        </Card>
      ))}
      {overlap.length ? <T small mut testID="overlap-note">Times overlap for {overlap.map(([a, b]) => `${a} and ${b}`).join('; ')}. That overlap counts as travel time, so leaving one then is not an alert.</T> : null}
      <Button testID="place-add" variant="secondary" icon="➕" label="Add a safe place" onPress={startNew} />
      <T small mut>Works on Android. If the phone has no data, it tells the family as soon as it is back online; calls always work.</T>
    </Screen>
  );
}

/** "We're out": a short safe place around where you are now, that ends by itself. */
export function OutNow() {
  const { db, services, back } = useApp();
  const c = useCircle();
  const [name, setName] = useState('');
  const [where, setWhere] = useState('');
  const [radius, setRadius] = useState(300);
  const [hours, setHours] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const findMe = async () => {
    if (!services.location) return;
    setBusy(true); setError(null);
    try { const h = await services.location.here(); setWhere(`${h.lat.toFixed(6)}, ${h.lng.toFixed(6)}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not find where you are. Please allow location, or paste a map link.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { findMe(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const until = new Date(Date.now() + hours * 3600000);
  const save = async () => {
    if (!db || !c.circleId) return;
    const pos = parseLatLng(where);
    if (!name.trim()) { setError('Please say where you are, such as Movie or Park.'); return; }
    if (!pos) { setError('Please tap "Find where I am", or paste a Google Maps link.'); return; }
    await savePlace(db, c.circleId, { name: name.trim(), lat: pos.lat, lng: pos.lng, radius_m: radius, kind: 'out', until: until.toISOString(), ...slotColumns([]) });
    back();
  };
  return (
    <Screen>
      <Top title="We're out" sub={`A safe place for now`} help="outNow" />
      <T mut>Adds a short safe place around where you are now. If {c.ramName}'s phone leaves it before the end time, the family is told. It ends by itself.</T>
      <Field testID="out-name" label="Where are you?" value={name} onChangeText={setName} placeholder="Movie" />
      <Chips>{['Movie', 'Park', 'Restaurant', 'Shopping', 'Event', 'Family visit'].map((n) => <Chip key={n} label={n} on={name === n} onPress={() => setName(n)} />)}</Chips>
      <HelpLabel help="placeWhere">Where</HelpLabel>
      {services.location ? <Button testID="out-here" variant="secondary" icon="📍" label={where ? 'Found you. Tap to find again' : 'Find where I am'} busy={busy} onPress={findMe} /> : null}
      <Field testID="out-where" value={where} onChangeText={setWhere} placeholder="Or paste a Google Maps link" />
      <HelpLabel help="placeSize">How far may {c.ramName} go?</HelpLabel>
      <StepSlider testID="out-size" values={[100, 200, 300, 500, 750, 1000]} value={radius} format={distText} onChange={setRadius} />
      <HelpLabel help="outUntil">For how long?</HelpLabel>
      <Chips>{[1, 2, 3, 4, 6].map((h) => <Chip key={h} testID={`out-hours-${h}`} label={`${h} hr`} on={hours === h} onPress={() => setHours(h)} />)}</Chips>
      <T small mut>Ends at {timeOf(until)}.</T>
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <Button testID="out-save" label="Start" onPress={save} />
    </Screen>
  );
}

/** "In the car now": pick where you are going; leaving alerts pause until the phone arrives. */
export function CarTrip() {
  const { db, back } = useApp();
  const c = useCircle();
  const places = usePlaces(c.circleId).filter((p) => !isOut(p));
  const [to, setTo] = useState<PlaceRow | null>(null);
  const [other, setOther] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const pick = (p: PlaceRow) => { setTo(p); setOther(''); if (p.drive_min) setMinutes(p.drive_min); };
  const start = async () => {
    if (!db || !c.circleId) return;
    const name = to?.name ?? other.trim();
    if (!name) { setError('Please pick where you are going.'); return; }
    await startTrip(db, c.circleId, { toPlaceId: to?.id ?? null, toName: name, minutes: minutes + 10, byName: c.actor?.name ?? null });
    back();
  };
  return (
    <Screen>
      <Top title="In the car now" help="trip" />
      <T mut>While you drive, leaving a safe place is not an alert. When {c.ramName}'s phone reaches the place, the trip ends by itself. If it has not arrived 15 minutes after it was due, the family is told.</T>
      <HelpLabel help="trip">Going to</HelpLabel>
      <Chips>{places.map((p) => <Chip key={p.id} testID={`trip-to-${p.name}`} label={p.name} on={to?.id === p.id} onPress={() => pick(p)} />)}</Chips>
      <Field testID="trip-other" value={other} onChangeText={(v) => { setOther(v); setTo(null); }} placeholder="Somewhere else" />
      <HelpLabel help="driveTime">About how long?</HelpLabel>
      <Chips>{[10, 15, 20, 30, 45, 60, 90].map((m) => <Chip key={m} testID={`trip-min-${m}`} label={`${m} min`} on={minutes === m} onPress={() => setMinutes(m)} />)}</Chips>
      <T small mut>Due about {timeOf(new Date(Date.now() + (minutes + 10) * 60000))} (10 minutes spare added).</T>
      {error ? <Notice tone="warn">{error}</Notice> : null}
      <Button testID="trip-start" icon="🚗" label="Start trip" onPress={start} />
    </Screen>
  );
}
