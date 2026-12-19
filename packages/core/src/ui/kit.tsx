import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, TextProps, View, ViewStyle, StyleProp } from 'react-native';
import { colors, font, size } from '../theme';

export function T({ style, bold, mut, small, large, title, center, ...p }: TextProps & { bold?: boolean; mut?: boolean; small?: boolean; large?: boolean; title?: boolean; center?: boolean }) {
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      {...p}
      style={[
        s.text,
        bold && s.bold,
        mut && { color: colors.mut },
        small && { fontSize: size.small, lineHeight: 20 },
        large && { fontSize: size.large, lineHeight: 28 },
        title && { fontSize: size.title, lineHeight: 32, fontFamily: font.bold, fontWeight: '700' },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <T small bold mut style={{ letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>{children}</T>;
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'sos' | 'ok';

export function Button({
  label, onPress, variant = 'primary', big, icon, disabled, busy, style, testID, accessibilityLabel,
}: { label: string; onPress?: () => void; variant?: Variant; big?: boolean; icon?: string; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>; testID?: string; accessibilityLabel?: string }) {
  const bg = { primary: colors.pri, secondary: colors.card, ghost: 'transparent', sos: colors.sos, ok: colors.ok }[variant];
  const fg = variant === 'secondary' || variant === 'ghost' ? colors.pri : colors.onPri;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, minHeight: big ? 68 : size.touch, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.line },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, maxWidth: '100%' }}>
          {icon ? <Text maxFontSizeMultiplier={1.2} style={{ fontSize: big ? 26 : 20 }}>{icon}</Text> : null}
          <T bold maxFontSizeMultiplier={1.2} style={{ color: fg, fontSize: big ? size.large : size.body, flexShrink: 1, textAlign: 'center' }}>{label}</T>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style, onPress, tint, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; tint?: string; testID?: string }) {
  const inner = <View testID={onPress ? undefined : testID} style={[s.card, tint ? { backgroundColor: tint, borderColor: tint } : null, style]}>{children}</View>;
  return onPress ? <Pressable testID={testID} accessibilityRole="button" onPress={onPress}>{inner}</Pressable> : inner;
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, style]}>{children}</View>;
}

/** A row of buttons that wraps onto a new line instead of squashing the words. */
export function Buttons({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, style]}>
      {React.Children.map(children, (ch) => (ch ? <View style={{ flexGrow: 1, flexBasis: 110 }}>{ch}</View> : null))}
    </View>
  );
}

export function Gap({ h = 12 }: { h?: number }) {
  return <View style={{ height: h }} />;
}

export function Chip({ label, on, onPress, testID }: { label: string; on?: boolean; onPress?: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={[s.chip, on && { backgroundColor: colors.pri, borderColor: colors.pri }]}
    >
      <T style={{ color: on ? colors.onPri : colors.ink, fontSize: 16 }}>{label}</T>
    </Pressable>
  );
}

export function Chips({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

export function Field({ label, style, ...p }: TextInputProps & { label?: string }) {
  return (
    <View>
      {label ? <T small bold mut style={{ marginBottom: 6 }}>{label}</T> : null}
      <TextInput maxFontSizeMultiplier={1.3} placeholderTextColor={colors.mut} {...p} style={[s.field, p.multiline && { minHeight: 96, textAlignVertical: 'top' }, style]} />
    </View>
  );
}

export function Screen({ children, scroll = true, pad = true, footer, bg }: { children: React.ReactNode; scroll?: boolean; pad?: boolean; footer?: React.ReactNode; bg?: string }) {
  const content = <View style={[{ maxWidth: 640, width: '100%', alignSelf: 'center' }, pad && { padding: size.pad, gap: 12 }]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: bg ?? colors.bg }}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>{content}</ScrollView> : <View style={{ flex: 1 }}>{content}</View>}
      {footer}
    </View>
  );
}

export function Stars({ count, of, sizePx = 26 }: { count: number; of: number; sizePx?: number }) {
  const n = Math.max(of, count);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }} accessibilityLabel={`${count} of ${of} stars`}>
      {Array.from({ length: n }, (_, i) => (
        <Text key={i} style={{ fontSize: sizePx, color: i < count ? colors.star : colors.starOff }}>★</Text>
      ))}
    </View>
  );
}

export function Notice({ children, tone = 'info', testID }: { children: React.ReactNode; tone?: 'info' | 'warn' | 'ok'; testID?: string }) {
  const t = { info: [colors.tint, colors.tint, colors.ink], warn: [colors.warnBg, colors.warnLine, colors.warnInk], ok: [colors.okTint, colors.okTint, colors.ok] }[tone];
  return (
    <View testID={testID} style={{ backgroundColor: t[0], borderColor: t[1], borderWidth: 1, borderRadius: 12, padding: 12 }}>
      {React.Children.toArray(children).every((ch) => typeof ch === 'string' || typeof ch === 'number') ? <T small style={{ color: t[2] }}>{children}</T> : children}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 4 }} />;
}

export const s = StyleSheet.create({
  text: { color: colors.ink, fontSize: size.body, lineHeight: 24, fontFamily: font.regular },
  bold: { fontFamily: font.bold, fontWeight: '700' },
  btn: { borderRadius: size.radius, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 18, padding: 16, gap: 8, shadowColor: '#0B2A55', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, justifyContent: 'center' },
  field: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 14, minHeight: 52, paddingHorizontal: 14, fontSize: 18, color: colors.ink, fontFamily: font.regular },
});
