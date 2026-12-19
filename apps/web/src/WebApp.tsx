'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema, LocationServices, PermissionKey, PermissionServices, PermissionState, MediaServices, PickedFile, PlatformServices, SamalaApp, SpeechHandlers } from '@samalacare/core';
import { makeWebAi } from './webAi';

// Browser versions of the few platform pieces. Everything else is shared with the phone app.

type SR = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

function speechRecognition(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const isMobile = () => /Android|iPhone|iPad/i.test(navigator.userAgent);

// Gentle chimes in the browser: a soft sound, and reminders while the page is open.
const timers: number[] = [];
const webChime = {
  play() { try { const a = new Audio('/chime.wav'); a.volume = 0.6; a.play().catch(() => undefined); } catch { /* ignore */ } },
  async schedule(items: Array<{ at: Date; title: string; body: string }>) {
    webChime.cancelAll();
    for (const it of items) {
      const ms = it.at.getTime() - Date.now();
      if (ms > 0 && ms < 2 ** 31 - 1) timers.push(window.setTimeout(() => webChime.play(), ms));
    }
  },
  async cancelAll() { while (timers.length) window.clearTimeout(timers.pop()); },
};

// "My space" in the browser: files are kept in the browser's Cache Storage so they open offline.
const MEDIA_CACHE = 'samalacare-media-v1';
const picked = new Map<string, File>();
const objectUrls = new Map<string, string>();
let audioEl: HTMLAudioElement | null = null;

/** Makes a photo small (about 150 KB) in the browser: longest side 1280 px, JPEG. */
async function shrinkFile(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.type === 'image/gif' || f.size <= 200 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    let out: Blob | null = null;
    for (const [edge, q] of [[1280, 0.72], [1024, 0.6], [800, 0.55]] as const) {
      const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
      if (out && out.size <= 220 * 1024) break;
    }
    bmp.close();
    if (!out || out.size >= f.size) return f;
    return new File([out], f.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return f; }
}

function chooseFiles(kind: 'photo' | 'video' | 'audio' | 'file', many: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = many;
    if (kind !== 'file') input.accept = kind === 'photo' ? 'image/*' : kind === 'video' ? 'video/*' : 'audio/*';
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}

function keep(f: File): PickedFile {
  const uri = URL.createObjectURL(f);
  picked.set(uri, f);
  return { uri, name: f.name, type: f.type || 'application/octet-stream', size: f.size };
}

const webMedia: MediaServices = {
  async pickMany(kind) {
    const files = await chooseFiles(kind, true);
    const out: PickedFile[] = [];
    for (const f of files) out.push(keep(kind === 'photo' ? await shrinkFile(f) : f));
    return out;
  },
  async pick(kind) {
    const [f] = await chooseFiles(kind, false);
    if (!f) return null;
    return keep(kind === 'photo' ? await shrinkFile(f) : f);
  },
  takePhoto() {
    // On a phone browser this opens the camera; on a computer it falls back to choosing a file.
    return new Promise<PickedFile | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'environment');
      input.onchange = async () => { const f = input.files?.[0]; resolve(f ? keep(await shrinkFile(f)) : null); };
      input.click();
    });
  },
  async openFile(uri, name) {
    const a = document.createElement('a');
    a.href = uri; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  },
  async upload(url, token, file, fields) {
    const f = picked.get(file.uri);
    if (!f) throw new Error('Please choose the file again.');
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append('file', f, file.name);
    let res: Response;
    try { res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }); }
    catch { throw new Error("Can't reach SamalaCare right now. Please try again when online."); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? (res.status === 413 ? 'That file is too big for the server.' : 'Could not add it. Please try again.'));
    return { id: body.id ?? fields.id };
  },
  async local(id, url, token) {
    const known = objectUrls.get(id);
    if (known) return known;
    const key = `/media-cache/${id}`;
    const cache = await caches.open(MEDIA_CACHE);
    let hit = await cache.match(key);
    if (!hit) {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Not available');
      await cache.put(key, res.clone());
      hit = res;
    }
    const u = URL.createObjectURL(await hit.blob());
    objectUrls.set(id, u);
    return u;
  },
  async has(id) { return !!(await (await caches.open(MEDIA_CACHE)).match(`/media-cache/${id}`)); },
  async forget(id) { await (await caches.open(MEDIA_CACHE)).delete(`/media-cache/${id}`); objectUrls.delete(id); },
  playAudio(uri) { audioEl?.pause(); audioEl = new Audio(uri); audioEl.play().catch(() => undefined); },
  stopAudio() { audioEl?.pause(); audioEl = null; },
  Video: ({ uri }: { uri: string }) => React.createElement('video', { src: uri, controls: true, style: { width: '100%', borderRadius: 16, background: '#000' } }),
};

// Location in the browser: only while the page is open (phones use the app for background sharing).
let watchId: number | null = null;
let shareCfg: { serverUrl: string; token: string } | null = null;
const webLocation: LocationServices = {
  here() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('This browser cannot tell where you are. Please paste a map link instead.'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        () => reject(new Error('Please allow location for this site (the icon in the address bar), or paste a map link.')),
        { enableHighAccuracy: true, timeout: 15000 },
      );
    });
  },
  // On demand (0.8.3): no trail. While the page is open, answer "Where is the phone?" when the family asks.
  async startSharing({ serverUrl, token }) {
    if (!navigator.geolocation) return { ok: false, reason: 'No location in this browser.' };
    shareCfg = { serverUrl, token };
    watchId = 1;
    return { ok: true };
  },
  async sendNow() {
    const c = shareCfg;
    if (!c || !navigator.geolocation) return;
    const r = await fetch(`${c.serverUrl}/api/location/ask`, { headers: { Authorization: `Bearer ${c.token}` } }).then((x) => x.json()).catch(() => ({}));
    if (!r.ask) return;
    navigator.geolocation.getCurrentPosition((p) => {
      fetch(`${c.serverUrl}/api/location`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.token}` },
        body: JSON.stringify({ points: [{ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() }] }),
      }).catch(() => undefined);
    }, () => undefined, { enableHighAccuracy: true, timeout: 15000 });
  },
  async stopSharing() { shareCfg = null; watchId = null; },
  async sharing() { return watchId !== null; },
};

/**
 * The parents' intro video (served with the browser app). Browsers only let a page play sound by itself
 * after the person has used the site, so it tries with sound and otherwise plays silently with a
 * "Turn sound on" button. The words are on the video, so it works with the sound off.
 */
function WebIntro({ onEnd }: { onEnd: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => undefined); });
  }, []);
  const soundOn = () => { const v = ref.current; if (!v) return; v.muted = false; setMuted(false); v.play().catch(() => undefined); };
  return React.createElement('div', { style: { position: 'relative', width: '100%', height: '100%' } },
    React.createElement('video', {
      ref, src: '/intro.mp4', 'data-testid': 'intro-player', controls: true, playsInline: true, preload: 'auto',
      onEnded: onEnd, onError: () => setFailed(true),
      style: { width: '100%', height: '100%', objectFit: 'contain', background: '#22263A', display: 'block' },
    }),
    muted ? React.createElement('button', {
      type: 'button', onClick: soundOn, 'data-testid': 'intro-sound',
      style: { position: 'absolute', left: 12, top: 12, padding: '10px 16px', borderRadius: 14, border: 'none', background: '#FFFFFF', color: '#3A4C94', fontSize: 17, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' },
    }, '🔊 Turn sound on') : null,
    failed ? React.createElement('p', {
      'data-testid': 'intro-failed',
      style: { position: 'absolute', inset: 0, margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, color: '#FFFFFF', fontSize: 17 },
    }, 'The video could not play in this browser. Tap Skip to start.') : null,
  );
}

// What this browser lets SamalaCare use (the address-bar icon changes it).
const WEB_PERMS: Array<[PermissionKey, string]> = [['notifications', 'notifications'], ['microphone', 'microphone'], ['camera', 'camera'], ['location', 'geolocation']];
const webPermissions: PermissionServices = {
  async check() {
    const out: Array<{ key: PermissionKey; state: PermissionState }> = [];
    for (const [key, name] of WEB_PERMS) {
      let st: PermissionState = 'unknown';
      try {
        const r = await navigator.permissions.query({ name: name as PermissionName });
        st = r.state === 'granted' ? 'allowed' : r.state === 'denied' ? 'denied' : 'ask';
      } catch {
        if (key === 'notifications' && 'Notification' in window) st = Notification.permission === 'granted' ? 'allowed' : Notification.permission === 'denied' ? 'denied' : 'ask';
      }
      out.push({ key, state: st });
    }
    return out;
  },
  async ask(key) {
    if (key === 'notifications' && 'Notification' in window) { await Notification.requestPermission(); return; }
    if (key === 'location' || key === 'locationAlways') {
      await new Promise<void>((res) => navigator.geolocation.getCurrentPosition(() => res(), () => res(), { timeout: 15000 }));
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia(key === 'camera' ? { video: true } : { audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch { /* refused */ }
  },
};

function makeServices(): PlatformServices {
  const dbs = new Map<string, PowerSyncDatabase>();
  const serverUrl = process.env.NEXT_PUBLIC_SERVER_URL || window.location.origin;
  return {
    ai: makeWebAi(() => serverUrl),
    chime: webChime,
    media: webMedia,
    location: webLocation,
    async deviceFacts() {
      let id = window.localStorage.getItem('samalacare.deviceId');
      if (!id) { id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; window.localStorage.setItem('samalacare.deviceId', id); }
      let free: number | null = null;
      try { const e = await navigator.storage.estimate(); free = e.quota && e.usage !== undefined ? (e.quota - e.usage) / 1073741824 : null; } catch { /* unknown */ }
      const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
      return { id, platform: 'web', model: isMobile() ? 'Phone browser' : 'Computer browser', osVersion: navigator.userAgent.slice(0, 120), ramGb: mem ?? null, freeGb: free, abi64: null };
    },
    platform: 'web',
    IntroVideo: WebIntro,
    permissions: webPermissions,
    // The browser app is served by the same server as the API.
    defaultServerUrl: process.env.NEXT_PUBLIC_SERVER_URL || window.location.origin,
    canChangeServer: false,
    deviceLabel: `Browser (${isMobile() ? 'phone' : 'computer'})`,
    appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev',
    storage: {
      async get(k) { return window.localStorage.getItem(k); },
      async set(k, v) { window.localStorage.setItem(k, v); },
      async remove(k) { window.localStorage.removeItem(k); },
    },
    async openDatabase(personId) {
      const existing = dbs.get(personId);
      if (existing) return existing;
      const db = new PowerSyncDatabase({
        schema: AppSchema,
        database: { dbFilename: `samalacare-${personId}.db`, worker: '/@powersync/worker.js' },
        sync: { worker: '/@powersync/worker.js' },
      });
      await db.init();
      dbs.set(personId, db);
      return db;
    },
    speech: {
      async available() { return speechRecognition() !== null; },
      async start(h: SpeechHandlers) {
        const Rec = speechRecognition();
        if (!Rec) throw new Error('Voice is not available in this browser. Please type instead, or use Chrome or Edge.');
        // Keeps listening until the person taps stop. Browsers end a session after a pause,
        // so we quietly start a new one and keep everything heard so far.
        let committed = '';
        let sessionFinal = '';
        let interim = '';
        let stopped = false;
        let finished = false;
        let fatal: string | null = null;
        let current: SR | null = null;
        const startedAt = Date.now();
        const join = (...parts: string[]) => parts.map((x) => x.trim()).filter(Boolean).join(' ');
        const finish = () => {
          if (finished) return;
          finished = true;
          const text = join(committed, sessionFinal, interim);
          if (text) h.onFinal(text);
          else if (fatal) h.onError?.(fatal);
          h.onEnd?.();
        };
        const begin = () => {
          sessionFinal = ''; interim = '';
          const r = new Rec();
          r.lang = 'en-IN';
          r.interimResults = true;
          // Phone browsers repeat words in continuous mode, so there we restart after each phrase instead.
          r.continuous = !isMobile();
          r.maxAlternatives = 1;
          r.onresult = (e) => {
            let fin = '';
            let mid = '';
            for (let i = 0; i < e.results.length; i++) {
              const res = e.results[i];
              if (res.isFinal) fin += ' ' + res[0].transcript; else mid += ' ' + res[0].transcript;
            }
            sessionFinal = fin; interim = mid;
            h.onPartial?.(join(committed, sessionFinal, interim));
          };
          r.onerror = (e) => {
            if (e.error === 'no-speech' || e.error === 'aborted') return; // just a pause
            fatal = e.error === 'not-allowed' || e.error === 'service-not-allowed'
              ? 'Please allow the microphone for this site (the icon in the address bar), or type instead.'
              : e.error === 'network' ? 'Voice needs the internet in this browser. You can type instead.'
              : `Voice stopped (${e.error}). You can type instead.`;
          };
          r.onend = () => {
            committed = join(committed, sessionFinal, interim);
            sessionFinal = ''; interim = '';
            if (!stopped && !fatal && Date.now() - startedAt < 10 * 60_000) {
              try { begin(); } catch { finish(); }
            } else finish();
          };
          current = r;
          r.start();
        };
        begin();
        return () => {
          stopped = true;
          try { current?.stop(); } catch { finish(); }
          setTimeout(finish, 1500);
        };
      },
      say(text) {
        if (!('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-IN';
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      },
      stopSaying() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); },
    },
    phone: {
      canSms: isMobile(),
      call(number) { window.location.href = `tel:${number}`; },
      async sms(numbers, body) {
        const sep = /iPhone|iPad/i.test(navigator.userAgent) ? '&' : '?';
        window.location.href = `sms:${numbers.join(',')}${sep}body=${encodeURIComponent(body)}`;
      },
    },
  };
}

export default function WebApp() {
  const services = useMemo(makeServices, []);
  return (
    <View style={{ flex: 1, minHeight: '100%' as unknown as number }}>
      <SamalaApp services={services} />
    </View>
  );
}
