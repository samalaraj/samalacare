import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStatus } from '@powersync/react';
import { colors, size } from '../theme';
import { useApp } from '../app/AppContext';
import { T } from './kit';
import { ago } from '../logic/day';

/** Top bar: greeting or title on the left, SOS always in the same place on the right. */
export function Header({ title, sub, onBack, showSos = true }: { title: string; sub?: string; onBack?: () => void; showSos?: boolean }) {
  const { go } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: size.pad, paddingTop: 12, paddingBottom: 8, gap: 10, backgroundColor: colors.bg }}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }} testID="back">
          <Text style={{ fontSize: 26, color: colors.pri }}>‹</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <T title numberOfLines={1}>{title}</T>
        {sub ? <T small mut>{sub}</T> : null}
      </View>
      {showSos ? (
        <Pressable
          testID="sos-button"
          accessibilityRole="button"
          accessibilityLabel="SOS. Open the calm plan"
          onPress={() => go('sos')}
          style={({ pressed }) => ({ backgroundColor: colors.sos, borderRadius: 14, minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
        >
          <T bold style={{ color: '#fff', fontSize: 16 }}>SOS</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Offline · last synced 10:42 · notes will send when you're back online" */
export function OfflineStrip({ waiting }: { waiting: number }) {
  const status = useStatus();
  if (status.connected && waiting === 0) return null;
  const last = status.lastSyncedAt ? ago(status.lastSyncedAt.toISOString()) : 'not yet';
  const text = status.connected
    ? `Sending ${waiting} change${waiting === 1 ? '' : 's'}…`
    : `Offline · last synced ${last}${waiting ? ` · ${waiting} waiting, will send by itself` : ''}`;
  return (
    <View testID="offline-strip" style={{ backgroundColor: colors.warnBg, borderColor: colors.warnLine, borderWidth: 1, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, marginHorizontal: size.pad, marginBottom: 4 }}>
      <T small style={{ color: colors.warnInk }}>{text}</T>
    </View>
  );
}

export function TabBar({ tab, onTab }: { tab: string; onTab: (t: string) => void }) {
  const tabs: Array<[string, string, string]> = [['home', 'Home', '🏠'], ['ram', 'Ram', '🙂'], ['circle', 'Care circle', '👪'], ['more', 'More', '⋯']];
  return (
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card, paddingBottom: 6 }}>
      {tabs.map(([k, label, icon]) => (
        <Pressable key={k} testID={`tab-${k}`} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => onTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, minHeight: 56 }}>
          <Text style={{ fontSize: 20 }}>{icon}</Text>
          <T small bold={tab === k} style={{ color: tab === k ? colors.pri : colors.mut, fontSize: 13 }}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Listening with the phone's (or browser's) own speech recognition. */
export function useListen() {
  const { services } = useApp();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => { services.speech.available().then(setAvailable).catch(() => setAvailable(false)); }, [services]);
  useEffect(() => () => stopRef.current?.(), []);

  const start = useCallback(async (onFinal: (text: string) => void) => {
    setError(null);
    setPartial('');
    services.speech.stopSaying();
    try {
      setListening(true);
      stopRef.current = await services.speech.start({
        onPartial: setPartial,
        onFinal: (t) => { setPartial(''); onFinal(t); },
        onError: (m) => { setError(m); setListening(false); },
        onEnd: () => setListening(false),
      });
    } catch (e) {
      setListening(false);
      setError(e instanceof Error ? e.message : 'Voice is not available. You can type instead.');
    }
  }, [services]);

  const stop = useCallback(() => { stopRef.current?.(); setListening(false); }, []);
  return { available, listening, partial, error, start, stop };
}

/** The big round microphone button. */
export function MicButton({ listening, onPress, label = 'Talk', testID = 'mic' }: { listening: boolean; onPress: () => void; label?: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={listening ? 'Stop listening' : label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center',
        backgroundColor: listening ? colors.sos : colors.pri, opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ fontSize: 28, color: '#fff' }}>{listening ? '■' : '🎙️'}</Text>
    </Pressable>
  );
}
