import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { colors, size } from '../theme';
import { useApp, usePending } from '../app/AppContext';
import { Button, T } from './kit';
import { HelpKey, helpFor } from '../logic/helpText';
import { ChildWords, childWords } from '../logic/child';

// The page frame: one solid top bar (back, title, ⓘ, SOS) that never scrolls,
// the offline strip under it, and the screen below. Screens say their title and help
// topic with <Top title=… help=… />, which fills this bar instead of drawing its own row.

interface Meta { title: string; sub?: string; help?: HelpKey; back: boolean }
/** The child's name and pronouns for help texts, given once near the top of the app. */
export const ChildCtx = createContext<ChildWords>(childWords(null));

const FrameCtx = createContext<{ set: (m: Meta | null) => void; backRef: React.MutableRefObject<(() => void) | null> } | null>(null);

/** The small ⓘ. Hover (web) shows one line; tap opens the full help for that feature. */
export function Info({ k, ram, light, testID, onHover }: { k: HelpKey; ram?: string; light?: boolean; testID?: string; onHover?: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const ctxChild = useContext(ChildCtx);
  const name = ram ? { ...ctxChild, name: ram } : ctxChild;
  const topic = helpFor(k, name);
  return (
    <View style={{ position: 'relative' }}>
      <Pressable
        testID={testID ?? `info-${k}`}
        accessibilityRole="button"
        accessibilityLabel={`What is ${topic.title}?`}
        onPress={() => { setHover(false); setOpen(true); }}
        onHoverIn={() => { setHover(true); onHover?.(true); }}
        onHoverOut={() => { setHover(false); onHover?.(false); }}
        hitSlop={10}
        style={({ pressed }) => ({
          width: 28, height: 28, borderRadius: 14, borderWidth: 2,
          borderColor: light ? '#FFFFFF' : colors.pri, alignItems: 'center', justifyContent: 'center',
          backgroundColor: pressed ? colors.tint : light ? 'transparent' : colors.card,
        })}
      >
        <Text maxFontSizeMultiplier={1} style={{ color: light ? '#FFFFFF' : colors.pri, fontSize: 15, fontWeight: '800', fontStyle: 'italic', fontFamily: 'serif' }}>i</Text>
      </Pressable>
      {hover && Platform.OS === 'web' ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 34, right: -8, width: 240, zIndex: 50, backgroundColor: colors.ink, borderRadius: 10, padding: 10 }}>
          <T small bold style={{ color: '#fff' }}>{topic.title}</T>
          <T small style={{ color: '#E6EEF8' }}>{topic.short}</T>
          <T small style={{ color: '#AFC4DE', marginTop: 4 }}>Click for the full guide</T>
        </View>
      ) : null}
      <HelpSheet open={open} onClose={() => setOpen(false)} k={k} ram={name} />
    </View>
  );
}

function HelpSheet({ open, onClose, k, ram }: { open: boolean; onClose: () => void; k: HelpKey; ram: ChildWords }) {
  const t = helpFor(k, ram);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(10,25,45,0.45)', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={() => undefined} style={{ width: '100%', maxWidth: 560, maxHeight: '85%', backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, ...(Platform.OS === 'web' ? { borderBottomLeftRadius: 24, borderBottomRightRadius: 24, marginBottom: 24 } : null) }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }} testID="help-sheet">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.pri, fontSize: 18, fontWeight: '800', fontStyle: 'italic', fontFamily: 'serif' }}>i</Text>
              </View>
              <T title style={{ flex: 1 }}>{t.title}</T>
            </View>
            <T>{t.about}</T>
            {t.steps?.length ? (
              <View style={{ gap: 6 }}>
                <T small bold mut style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>What to do</T>
                {t.steps.map((st, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.pri, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                      <Text maxFontSizeMultiplier={1} style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{i + 1}</Text>
                    </View>
                    <T style={{ flex: 1 }}>{st}</T>
                  </View>
                ))}
              </View>
            ) : null}
            {t.buttons?.length ? (
              <View style={{ gap: 6 }}>
                <T small bold mut style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Buttons on this screen</T>
                {t.buttons.map(([b, what], i) => (
                  <View key={i} style={{ backgroundColor: colors.bg, borderRadius: 12, padding: 10, gap: 2 }}>
                    <T bold style={{ color: colors.pri }}>{b}</T>
                    <T small>{what}</T>
                  </View>
                ))}
              </View>
            ) : null}
            {t.note ? <T small mut>{t.note}</T> : null}
            <Button label="Got it" onPress={onClose} testID="help-close" />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The solid top bar. */
export function TopBar({ title, sub, help, onBack, showSos = true }: { title: string; sub?: string; help?: HelpKey; onBack?: () => void; showSos?: boolean }) {
  const { go } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line, minHeight: 64, zIndex: 10 }}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} testID="back" hitSlop={6}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.tint : colors.bg })}>
          <Text maxFontSizeMultiplier={1} style={{ fontSize: 28, lineHeight: 30, color: colors.pri, marginTop: -3 }}>‹</Text>
        </Pressable>
      ) : <View style={{ width: 4 }} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ fontSize: 20, lineHeight: 25 }}>{title}</T>
        {sub ? <T small mut numberOfLines={1} maxFontSizeMultiplier={1.15}>{sub}</T> : null}
      </View>
      {help ? <Info k={help} testID="page-info" /> : null}
      {showSos ? (
        <Pressable
          testID="sos-button"
          accessibilityRole="button"
          accessibilityLabel="SOS. Open the calm plan"
          onPress={() => go('sos')}
          style={({ pressed }) => ({ backgroundColor: colors.sos, borderRadius: 14, height: 44, paddingHorizontal: 14, justifyContent: 'center', marginLeft: 4, opacity: pressed ? 0.85 : 1 })}
        >
          <Text maxFontSizeMultiplier={1} style={{ color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 0.5 }}>SOS</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A pushed screen: the frame draws the bar from what the screen's <Top> says. */
export function Frame({ children, strip, showSos = true }: { children: React.ReactNode; strip?: React.ReactNode; showSos?: boolean }) {
  const { back } = useApp();
  const [meta, setMeta] = useState<Meta | null>(null);
  const backRef = useRef<(() => void) | null>(null);
  const ctx = useRef({ set: setMeta, backRef }).current;
  const doBack = () => (backRef.current ? backRef.current() : back());
  return (
    <FrameCtx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title={meta?.title ?? ''} sub={meta?.sub} help={meta?.help} onBack={meta?.back === false ? undefined : doBack} showSos={showSos} />
        {strip}
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    </FrameCtx.Provider>
  );
}

/**
 * The screen's title and help topic. Inside a Frame it fills the top bar and draws nothing.
 * Outside one (for example the child's own phone) it draws a simple row.
 */
export function Top({ title, sub, help, onBack, noBack }: { title: string; sub?: string; help?: HelpKey; onBack?: () => void; noBack?: boolean }) {
  const f = useContext(FrameCtx);
  const { back } = useApp();
  if (f) f.backRef.current = onBack ?? null;
  useLayoutEffect(() => {
    if (!f) return;
    f.set({ title, sub, help, back: !noBack });
  }, [f, title, sub, help, noBack]);
  useLayoutEffect(() => () => { if (f) { f.set(null); f.backRef.current = null; } }, [f]);
  if (f) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {noBack ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack ?? back} testID="back" style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
          <Text style={{ fontSize: 28, color: colors.pri, marginTop: -3 }}>‹</Text>
        </Pressable>
      )}
      <T title style={{ flex: 1 }}>{title}</T>
      {help ? <Info k={help} /> : null}
    </View>
  );
}

/** A section label with its ⓘ on the right. */
export function HelpLabel({ children, help }: { children: React.ReactNode; help: HelpKey }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <T small bold mut style={{ letterSpacing: 0.8, textTransform: 'uppercase', flex: 1 }}>{children}</T>
      <Info k={help} />
    </View>
  );
}

export function usePendingCount() { return usePending().size; }
export const PAD = size.pad;
