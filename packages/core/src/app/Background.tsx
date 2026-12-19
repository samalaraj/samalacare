import { useEffect, useRef } from 'react';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from './AppContext';
import { useCircleData } from '../screens/ParentHome';
import { lockText, useHelpCard } from '../screens/Help';
import { doneToday, todaysRoutine } from '../logic/day';
import { minutesOf } from '../logic/parser';
import { useMedia } from '../screens/Media';
import { usePlaces } from '../screens/Places';

/**
 * Keeps the phone's lock-screen card and gentle chimes in step with the family's data.
 * Renders nothing. Works offline: everything comes from the local database.
 */
export function Background() {
  const { services, session, settings } = useApp();
  const c = useCircle();
  const isRam = session?.mode === 'ram';
  const h = useHelpCard(c.circleId, c.ramName);
  const d = useCircleData(c.circleId);
  const prof = useQuery<{ chimes: number | null; location_on: number | null; location_ask_at: string | null }>('SELECT chimes, location_on, location_ask_at FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const places = usePlaces(c.circleId);
  const lock = services.lockScreen;

  // Ram's phone: his help card on the lock screen.
  const help = lockText(c.ramName, h);
  const helpKey = `${isRam}|${h.draft.on_lock}|${help.title}|${help.body}`;
  const lastHelp = useRef('');
  useEffect(() => {
    if (!lock || !c.circleId || !d.loaded || lastHelp.current === helpKey) return;
    lastHelp.current = helpKey;
    if (isRam && h.draft.on_lock === 1) lock.show('help', help.title, help.body);
    else lock.hide('help');
  }, [lock, c.circleId, d.loaded, helpKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A parent's phone: an SOS shortcut on the lock screen, if they turned it on.
  useEffect(() => {
    if (!lock || isRam || !c.circleId) return;
    if (settings.sosOnLock) lock.show('sos', 'SamalaCare SOS', `Tap to open ${c.ramName}'s calm plan, step by step.`);
    else lock.hide('sos');
  }, [lock, isRam, settings.sosOnLock, c.circleId, c.ramName]);

  // Ram's phone: a gentle chime at each routine time, today and tomorrow.
  const chime = services.chime;
  const chimesOn = (prof.data[0]?.chimes ?? 1) === 1;
  const done = doneToday(d.events);
  const now = new Date();
  const dayKey = now.toDateString();
  const isParent = !isRam && (c.role === 'owner' || c.role === 'family');
  const notedToday = d.events.some((e) => e.kind === 'said' && e.by_person_id === c.actor?.personId && e.at && new Date(e.at).toDateString() === dayKey);
  const plan = isRam && chimesOn ? buildChimes(d.routine, done, c.ramName, now)
    : isParent && settings.cues ? parentCues(d.routine, c.ramName, now, notedToday) : [];
  const planKey = `${dayKey}|${plan.map((p) => `${p.at.getTime()}:${p.title}`).join(',')}`;
  const lastPlan = useRef('');
  useEffect(() => {
    if (!chime || !d.loaded || lastPlan.current === planKey) return;
    lastPlan.current = planKey;
    if (plan.length) chime.schedule(plan);
    else chime.cancelAll();
  }, [chime, d.loaded, planKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ram's phone (and a caregiver's during the shift): keep a copy of every file in his space, for offline.
  const media = useMedia(c.circleId);
  const mediaKey = media.filter((m) => m.for_ram !== 0).map((m) => m.id).join(',');
  useEffect(() => {
    const m = services.media;
    if (!m || !session || !(isRam || c.role === 'caregiver') || !mediaKey) return;
    let stop = false;
    (async () => {
      for (const id of mediaKey.split(',')) {
        if (stop) return;
        try { await m.local(id, `${session.serverUrl}/api/media/${id}/file`, session.token); } catch { /* try again next time */ }
      }
    })();
    return () => { stop = true; };
  }, [mediaKey, services, session?.token, isRam, c.role]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ram's phone: share location and watch the safe places, only when the family turned it on.
  const loc = services.location;
  const locOn = isRam && (prof.data[0]?.location_on ?? 0) === 1;
  const placesKey = places.map((p) => `${p.id}:${p.lat}:${p.lng}:${p.radius_m}:${p.until ?? ""}`).join('|');
  const lastLoc = useRef('');
  useEffect(() => {
    if (!loc || !session || !isRam || prof.isLoading) return;
    const key = `${locOn}|${placesKey}|${session.token}`;
    if (lastLoc.current === key) return;
    lastLoc.current = key;
    if (locOn) loc.startSharing({ serverUrl: session.serverUrl, token: session.token, ramName: c.ramName, places: places.map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, radius_m: p.radius_m })) });
    else loc.stopSharing();
  }, [loc, session?.token, isRam, locOn, placesKey, prof.isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Find Ram's phone now": with the app open the question arrives through sync; answer straight away.
  const askAt = prof.data[0]?.location_ask_at ?? null;
  useEffect(() => {
    if (!loc?.sendNow || !isRam || !locOn || !askAt) return;
    loc.sendNow().catch(() => undefined);
  }, [askAt, locOn, isRam]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

/**
 * A parent's phone: one gentle chime when you're up (a little after Ram's wake-up time, never before
 * 7 AM) and one midday catch-up, today and tomorrow. Never at night, never more than two a day.
 */
export function parentCues(routine: Parameters<typeof todaysRoutine>[0], ramName: string, now: Date, notedToday: boolean) {
  const out: Array<{ at: Date; title: string; body: string }> = [];
  for (const offset of [0, 1]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const wake = todaysRoutine(routine, day).find((i) => /wake|up/i.test(i.label ?? ''));
    const morning = new Date(day);
    morning.setMinutes(Math.min(10 * 60, Math.max(7 * 60, (wake ? minutesOf(wake.time_hm) : 7 * 60) + 30)));
    const midday = new Date(day);
    midday.setMinutes(13 * 60 + 30);
    if (morning.getTime() > now.getTime() && !(offset === 0 && notedToday))
      out.push({ at: morning, title: 'Good morning ☀️', body: `How did ${ramName}'s morning start? Say one sentence.` });
    if (midday.getTime() > now.getTime())
      out.push({ at: midday, title: 'Midday catch-up', body: `Anything to note about ${ramName} so far? Ten seconds is enough.` });
  }
  return out;
}

function buildChimes(routine: Parameters<typeof todaysRoutine>[0], done: Set<string>, ramName: string, now: Date) {
  const out: Array<{ at: Date; title: string; body: string }> = [];
  for (const offset of [0, 1]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    for (const i of todaysRoutine(routine, day)) {
      if (offset === 0 && done.has(i.id)) continue;
      const at = new Date(day);
      at.setMinutes(minutesOf(i.time_hm));
      if (at.getTime() <= now.getTime()) continue;
      out.push({ at, title: `${i.label}`, body: `Time for ${i.label?.toLowerCase()}, ${ramName}.` });
    }
  }
  // Android allows a limited number of alarms per app; 40 is plenty for two days.
  return out.slice(0, 40);
}
