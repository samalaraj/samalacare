import React, { useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { colors, WEB_SWITCH } from '../theme';
import { ago, clock } from '../logic/day';
import { WEEK_DAYS } from '../logic/care';
import { findTime, hm, minutesOf, showTime } from '../logic/parser';
import { PlaceDraft, removePlace, savePlace, setLocationOn } from '../data/actions';

// Safe places and "where is Ram". Location is only shared from Ram's phone after a parent says yes,
// is seen only by the family, and is kept 30 days.

export interface PlaceRow { id: string; name: string; lat: number; lng: number; radius_m: number; hours_from: string | null; hours_to: string | null; days: string | null; active: number | null }

export function usePlaces(circleId: string | null) {
  return useQuery<PlaceRow>('SELECT * FROM place WHERE circle_id = ? AND active = 1 ORDER BY created_at', [circleId ?? '']).data;
}

export const mapLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

/** "12.9716, 77.5946" or a Google Maps link with @lat,lng or q=lat,lng. */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const m = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]); const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function hoursText(p: PlaceRow) {
  if (!p.hours_from || !p.hours_to) return 'Any time';
  const days = (p.days ?? '').split(',').filter(Boolean);
  const d = !days.length || days.length === 7 ? 'every day' : days.join(',') === 'mon,tue,wed,thu,fri' ? 'Mon to Fri' : WEEK_DAYS.filter(([k]) => days.includes(k)).map(([, l]) => l).join(', ');
  return `${showTime(minutesOf(p.hours_from))} to ${showTime(minutesOf(p.hours_to))}, ${d}`;
}

export function Places() {
  const { db, back, services } = useApp();
  const c = useCircle();
  const places = usePlaces(c.circleId);
  const prof = useQuery<{ location_on: number | null }>('SELECT location_on FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const last = useQuery<{ lat: number; lng: number; at: string; place_name: string | null; accuracy_m: number | null }>('SELECT * FROM last_location WHERE circle_id = ?', [c.circleId ?? '']);
  const on = (prof.data[0]?.location_on ?? 0) === 1;
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState<(PlaceDraft & { where: string; from: string; to: string; dayList: string[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const l = last.data[0];

  const startNew = () => { setError(null); setEditing({ name: '', lat: 0, lng: 0, radius_m: 200, hours_from: null, hours_to: null, days: null, where: '', from: '', to: '', dayList: ['mon', 'tue', 'wed', 'thu', 'fri'] }); };
  const useHere = async () => {
    if (!services.location || !editing) return;
    setBusy(true); setError(null);
    try { const h = await services.location.here(); setEditing({ ...editing, where: `${h.lat.toFixed(6)}, ${h.lng.toFixed(6)}` }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not find where you are. Please allow location, or paste a map link.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!db || !c.circleId || !editing) return;
    const pos = parseLatLng(editing.where);
    if (!editing.name.trim()) { setError('Please give the place a name, like Home or School.'); return; }
    if (!pos) { setError('Please tap "Use where I am now", or paste a Google Maps link or "12.97, 77.59".'); return; }
    let hours: { hours_from: string | null; hours_to: string | null; days: string | null } = { hours_from: null, hours_to: null, days: null };
    if (editing.from.trim() || editing.to.trim()) {
      const f = findTime(editing.from); const t = findTime(editing.to);
      if (!f || !t) { setError('Please type the hours like 9:00 am and 3:30 pm, or leave both empty for any time.'); return; }
      hours = { hours_from: hm(f.minutes), hours_to: hm(t.minutes), days: editing.dayList.join(',') };
    }
    await savePlace(db, c.circleId, { id: editing.id, name: editing.name.trim(), lat: pos.lat, lng: pos.lng, radius_m: editing.radius_m, ...hours });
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
        <Chips>{[100, 200, 500, 1000].map((r) => <Chip key={r} label={r < 1000 ? `${r} m` : '1 km'} on={editing.radius_m === r} onPress={() => setEditing({ ...editing, radius_m: r })} />)}</Chips>
        <HelpLabel help="placeHours">When should {c.ramName} be here? (optional)</HelpLabel>
        <Row>
          <View style={{ flex: 1 }}><Field testID="place-from" value={editing.from} onChangeText={(v) => setEditing({ ...editing, from: v })} placeholder="9:00 am" /></View>
          <View style={{ flex: 1 }}><Field testID="place-to" value={editing.to} onChangeText={(v) => setEditing({ ...editing, to: v })} placeholder="3:30 pm" /></View>
        </Row>
        <Chips>{WEEK_DAYS.map(([k, lab]) => <Chip key={k} label={lab} on={editing.dayList.includes(k)} onPress={() => setEditing({ ...editing, dayList: editing.dayList.includes(k) ? editing.dayList.filter((x) => x !== k) : [...editing.dayList, k] })} />)}</Chips>
        <T small mut>If {c.ramName}'s phone leaves this place in these hours, the family gets a text and the support desk is told. Leave the hours empty to be told at any time.</T>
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
          <T small>{c.ramName}'s phone tells the family where it is every few minutes while it moves, and if it leaves a safe place. Only the family sees it. It is kept for 30 days, then deleted. Please also tell {c.ramName}, in his own way.</T>
          <Button testID="location-yes" label="Yes, turn it on" onPress={async () => { if (db && c.circleId && c.actor) await setLocationOn(db, c.circleId, c.actor.personId, true); setAsking(false); }} />
          <Button variant="ghost" label="Not now" onPress={() => setAsking(false)} />
        </Card>
      ) : (
        <Row>
          <T style={{ flex: 1 }}>Location from {c.ramName}'s phone</T>
          <Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} testID="location-on" value={on} onValueChange={(v) => { if (v) setAsking(true); else if (db && c.circleId && c.actor) setLocationOn(db, c.circleId, c.actor.personId, false); }} />
        </Row>
      )}
      {on ? (
        l ? (
          <Card testID="last-location">
            <T bold large>{l.place_name ? `At ${l.place_name}` : 'Not at a safe place'}</T>
            <T small mut>Seen {clock(l.at)} · {ago(l.at)}{l.accuracy_m ? ` · within ${l.accuracy_m} m` : ''}</T>
            <Button variant="secondary" icon="🗺️" label="Open in Maps" onPress={() => Linking.openURL(mapLink(l.lat, l.lng))} />
          </Card>
        ) : <Notice>{`Waiting for ${c.ramName}'s phone. Open SamalaCare on it once, and allow location "all the time".`}</Notice>
      ) : null}
      <HelpLabel help="places">Safe places</HelpLabel>
      {places.length === 0 ? <T mut>No safe places yet. Add Home, School or the day centre.</T> : null}
      {places.map((p) => (
        <Card key={p.id} testID={`place-${p.name}`} onPress={() => setEditing({ ...p, where: `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`, from: p.hours_from ? showTime(minutesOf(p.hours_from)) : '', to: p.hours_to ? showTime(minutesOf(p.hours_to)) : '', dayList: (p.days ?? 'mon,tue,wed,thu,fri').split(',').filter(Boolean) })}>
          <T bold>📍 {p.name}</T>
          <T small mut>{p.radius_m} m · {hoursText(p)}</T>
        </Card>
      ))}
      <Button testID="place-add" variant="secondary" icon="➕" label="Add a safe place" onPress={startNew} />
      <T small mut>Works on Android. If the phone has no data, it tells the family as soon as it is back online; calls always work.</T>
    </Screen>
  );
}
