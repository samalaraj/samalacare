// Location on Ram's phone: where it is (every few minutes while it moves) and when it leaves a
// safe place. Runs even when the app is closed (Android shows a small "sharing location" note).
// Points are sent straight to the server; with no data they wait on the phone and go later.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { LocationServices } from '@samalacare/core';

const LOCATION_TASK = 'samalacare-location';
const FENCE_TASK = 'samalacare-fences';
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
  let points: Point[] = [];
  try {
    const l = await Location.getLastKnownPositionAsync();
    if (l) points = [{ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? undefined, at: new Date(l.timestamp).toISOString() }];
  } catch { /* no fix yet */ }
  await send({ points, fence: { place_id: region.identifier ?? '', event, at: new Date().toISOString() } });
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
      const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
      if (!running)
        await Location.startLocationUpdatesAsync(LOCATION_TASK, {
          accuracy: Location.Accuracy.Balanced,
          distanceInterval: 75,
          timeInterval: 5 * 60_000,
          deferredUpdatesInterval: 5 * 60_000,
          pausesUpdatesAutomatically: true,
          foregroundService: {
            notificationTitle: 'SamalaCare',
            notificationBody: `Sharing where ${ramName}'s phone is with his family.`,
            notificationColor: '#3A6788',
          },
        });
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
  async stopSharing() {
    try { if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK); } catch { /* not running */ }
    try { if (await Location.hasStartedGeofencingAsync(FENCE_TASK)) await Location.stopGeofencingAsync(FENCE_TASK); } catch { /* not running */ }
    await AsyncStorage.removeItem(CONFIG_KEY).catch(() => undefined);
  },
  async sharing() {
    return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  },
};
