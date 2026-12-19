import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp } from './AppContext';
import { colors } from '../theme';
import { Button, T } from '../ui/kit';

/**
 * The 90-second intro video for parents. It plays the first time SamalaCare is opened on a device
 * (browser, Android or iPhone), with a Skip button, and can be watched again from the log-in screen
 * and from More. It is marked as seen as soon as it starts, so closing the app part-way does not
 * bring it back on every open. Ram's own phone never plays it by itself: his screen stays calm.
 */
export const INTRO_SEEN_KEY = 'samalacare.intro.seen.v1';

const IntroCtx = createContext<{ available: boolean; show(): void }>({ available: false, show() { /* none */ } });
export const useIntro = () => useContext(IntroCtx);

export function IntroGate({ children }: { children: React.ReactNode }) {
  const { services, session } = useApp();
  const Player = services.IntroVideo;
  const [state, setState] = useState<'checking' | 'show' | 'hidden'>(Player ? 'checking' : 'hidden');

  useEffect(() => {
    if (!Player) return;
    let live = true;
    services.storage.get(INTRO_SEEN_KEY).then((seen) => {
      if (!live) return;
      if (seen || session?.mode === 'ram') { setState('hidden'); return; }
      setState('show');
      services.storage.set(INTRO_SEEN_KEY, new Date().toISOString()).catch(() => undefined);
    }, () => { if (live) setState('hidden'); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const show = useCallback(() => setState('show'), []);
  const done = useCallback(() => setState('hidden'), []);
  const showing = state !== 'hidden';

  return (
    <IntroCtx.Provider value={{ available: !!Player, show }}>
      {/* The app stays underneath (so nothing is lost), hidden from screen readers while the video shows. */}
      <View
        style={{ flex: 1 }}
        importantForAccessibility={showing ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={showing}
        aria-hidden={showing}
      >
        {children}
      </View>
      {state === 'checking' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} /> : null}
      {state === 'show' && Player ? <IntroScreen Player={Player} onDone={done} /> : null}
    </IntroCtx.Provider>
  );
}

function IntroScreen({ Player, onDone }: { Player: NonNullable<ReturnType<typeof useApp>['services']['IntroVideo']>; onDone: () => void }) {
  return (
    <View testID="intro" style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink, zIndex: 50 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
        <T testID="intro-title" bold large style={{ color: colors.onPri, flex: 1 }}>Welcome to SamalaCare</T>
        <Button testID="intro-skip" variant="secondary" label="Skip ›" accessibilityLabel="Skip the intro video" onPress={onDone} style={{ minWidth: 110 }} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 8 }}>
        <View testID="intro-video" collapsable={false} style={{ width: '100%', maxWidth: 1100, aspectRatio: 16 / 9, alignSelf: 'center', backgroundColor: colors.ink }}>
          <Player onEnd={onDone} />
        </View>
      </View>
      <View style={{ padding: 16 }}>
        <T small center style={{ color: colors.line }}>A 90-second welcome for parents. The words are on the video, so it works with the sound off.</T>
      </View>
    </View>
  );
}
