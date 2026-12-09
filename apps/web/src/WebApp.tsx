'use client';

import React, { useMemo } from 'react';
import { View } from 'react-native';
import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema, PlatformServices, SamalaApp, SpeechHandlers } from '@samalacare/core';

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

function makeServices(): PlatformServices {
  const dbs = new Map<string, PowerSyncDatabase>();
  return {
    platform: 'web',
    // The browser app is served by the same server as the API.
    defaultServerUrl: process.env.NEXT_PUBLIC_SERVER_URL || window.location.origin,
    canChangeServer: false,
    deviceLabel: `Browser (${isMobile() ? 'phone' : 'computer'})`,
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
        if (!Rec) throw new Error('Voice is not available in this browser. Please type instead, or use Chrome.');
        const r = new Rec();
        r.lang = 'en-IN';
        r.interimResults = true;
        r.continuous = false;
        r.maxAlternatives = 1;
        let finalText = '';
        r.onresult = (e) => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) finalText += res[0].transcript; else interim += res[0].transcript;
          }
          if (interim) h.onPartial?.(finalText + interim);
        };
        r.onerror = (e) => h.onError?.(e.error === 'not-allowed' ? 'Please allow the microphone, or type instead.' : e.error === 'no-speech' ? "I didn't hear anything. Try again, or type." : 'Voice stopped. You can type instead.');
        r.onend = () => { if (finalText.trim()) h.onFinal(finalText.trim()); h.onEnd?.(); };
        r.start();
        return () => r.stop();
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
