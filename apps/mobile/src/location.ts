// Location on Ram's phone, on demand (0.8.3): the phone sends where it is only when someone in the
// family taps "Find Ram's phone now", and when it leaves or reaches a safe place (Android watches
// the safe places itself, so there is no moving trail). With the app open the answer is straight
// away; when it is closed the phone checks for a question about every 15 minutes.
// Points are sent straight to the server; with no data they wait on the phone and go later.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import type { LocationServices } from '@samalacare/core';

const LOCATION_TASK = 'samalacare-location';
const FENCE_TASK = 'samalacare-fences';
/** Checks about every 15 minutes, even with the app closed, whether the family asked where the phone is. */
const ASK_TASK = 'samalacare-location-ask';
const CONFIG_KEY = 'samalacare.location.config';
const QUEUE_KEY = 'samalacare.location.queue';

interface Cfg { serverUrl: string; token: string; ramName: string }
interface Point { lat: number; lng: number; accuracy?: number; at: string }
interface Pending { points: Point[]; fence?: { place_id: string; event: 'exit' | 'enter'; at: string } }

async function cfg(): Promise<Cfg | null> {
  try { const raw = await AsyncStorage.getItem(CONFIG_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/** Sends what is waiting, oldest first. Keeps it for later if there is no internet. */
async function send(next: Pending | null) {
  const c = await cfg();
  if (!c) return;
  let queue: Pending[] = [];
  try { queue = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? '[]'); } catch { queue = []; }
  if (next) queue.push(next);
  queue = queue.slice(-300);
  const left: Pending[] = [];
  for (const [i, item] of queue.entries()) {
    try {
      const res = await fetch(`${c.serverUrl}/api/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.token}` },
        body: JSON.stringify(item),
      });
      if (res.status >= 500) throw new Error('server');
    } catch {
      left.push(...queue.slice(i));
      break;
    }
  }
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(left));
}

TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const locs = (data as { locations?: Location.LocationObject[] }).locations ?? [];
  const points = locs.map((l) => ({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? undefined, at: new Date(l.timestamp).toISOString() }));
  if (points.length) await send({ points });
});

TaskManager.defineTask(FENCE_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { eventType, region } = data as { eventType: Location.GeofencingEventType; region: Location.LocationRegion };
  const event = eventType === Location.GeofencingEventType.Exit ? 'exit' : 'enter';
  // A fresh position, so the family sees where the phone is now (and a car trip ends on arrival).
  const p = await fix();
  await send({ points: p ? [p] : [], fence: { place_id: region.identifier ?? '', event, at: new Date().toISOString() } });
});

/** One position now (falls back to the last known one). */
async function fix(): Promise<Point | null> {
  const point = (l: Location.LocationObject) => ({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? undefined, at: new Date(l.timestamp).toISOString() });
  try { return point(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })); } catch { /* no fix now */ }
  try { const l = await Location.getLastKnownPositionAsync(); return l ? point(l) : null; } catch { return null; }
}

/** Answers "Where is Ram's phone?" if the family asked and it has not been answered yet. */
async function answerIfAsked() {
  const c = await cfg();
  if (!c) return false;
  try {
    const res = await fetch(`${c.serverUrl}/api/location/ask`, { headers: { Authorization: `Bearer ${c.token}` } });
    const body = (await res.json().catch(() => ({}))) as { ask?: boolean };
    if (!res.ok || !body.ask) return false;
  } catch { return false; }
  const p = await fix();
  if (p) await send({ points: [p] });
  return !!p;
}

TaskManager.defineTask(ASK_TASK, async () => {
  try { await answerIfAsked(); return BackgroundTask.BackgroundTaskResult.Success; } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
});

export const phoneLocation: LocationServices = {
  async here() {
    const p = await Location.requestForegroundPermissionsAsync();
    if (!p.granted) throw new Error('Please allow location for SamalaCare in your phone Settings.');
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? 0 };
  },
  async startSharing({ serverUrl, token, places, ramName }) {
    try {
      await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify({ serverUrl, token, ramName }));
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) return { ok: false, reason: 'Location was not allowed.' };
      // Android asks for "Allow all the time" on a second screen.
      const bg = await Location.requestBackgroundPermissionsAsync();
      if (!bg.granted) return { ok: false, reason: 'Please choose "Allow all the time" for location.' };
      // No moving trail any more: stop the every-few-minutes updates an older version started.
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => undefined);
      await BackgroundTask.registerTaskAsync(ASK_TASK, { minimumInterval: 15 }).catch(() => undefined);
      const hasFences = await Location.hasStartedGeofencingAsync(FENCE_TASK).catch(() => false);
      if (hasFences) await Location.stopGeofencingAsync(FENCE_TASK);
      if (places.length)
        await Location.startGeofencingAsync(FENCE_TASK, places.slice(0, 90).map((p) => ({
          identifier: p.id, latitude: p.lat, longitude: p.lng, radius: Math.max(100, p.radius_m), notifyOnEnter: true, notifyOnExit: true,
        })));
      send(null).catch(() => undefined); // anything waiting from before
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : 'Could not start location.' };
    }
  },
  async sendNow() { await answerIfAsked(); },
  async stopSharing() {
    try { if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK); } catch { /* not running */ }
    try { await BackgroundTask.unregisterTaskAsync(ASK_TASK); } catch { /* not registered */ }
    try { if (await Location.hasStartedGeofencingAsync(FENCE_TASK)) await Location.stopGeofencingAsync(FENCE_TASK); } catch { /* not running */ }
    await AsyncStorage.removeItem(CONFIG_KEY).catch(() => undefined);
  },
  async sharing() {
    return !!(await cfg()) && (await TaskManager.isTaskRegisteredAsync(ASK_TASK).catch(() => false));
  },
};
