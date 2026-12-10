import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { colors, size } from '../theme';
import { Chip, Chips, T } from './kit';
import { MicButton, useListen } from './parts';
import { Button } from './kit';

export type Bubble =
  | { from: 'app'; text: string }
  | { from: 'me'; text: string; spoken?: boolean }
  | { from: 'card'; title: string; chips?: string[]; list?: string[]; note?: string };

/** A conversation: the app asks, the person talks or types, and gets something back straight away. */
export function Chat({
  bubbles, replies, onAnswer, placeholder = 'Talk or type', inputEnabled = true, testID = 'chat',
}: {
  bubbles: Bubble[];
  replies?: string[];
  onAnswer: (text: string, spoken: boolean) => void;
  placeholder?: string;
  inputEnabled?: boolean;
  testID?: string;
}) {
  const [text, setText] = useState('');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scroll = useRef<any>(null);
  const listen = useListen();

  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); }, [bubbles.length, replies?.length]);

  const submit = (t: string, spoken: boolean) => {
    const v = t.trim();
    if (!v) return;
    setText('');
    onAnswer(v, spoken);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} testID={testID} style={{ flex: 1 }} contentContainerStyle={{ padding: size.pad, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        {bubbles.map((b, i) => <BubbleView key={i} b={b} />)}
        {replies?.length ? (
          <Chips>{replies.map((r) => <Chip key={r} label={r} testID={`reply-${r}`} onPress={() => submit(r, false)} />)}</Chips>
        ) : null}
        {listen.partial ? <T mut style={{ fontStyle: 'italic' }}>{listen.partial}…</T> : null}
        {listen.error ? <T small style={{ color: colors.sos }}>{listen.error}</T> : null}
      </ScrollView>
      {inputEnabled ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card }}>
          <TextInput
            testID={`${testID}-input`}
            value={text}
            onChangeText={setText}
            placeholder={listen.listening ? 'Listening… tap ■ when you finish' : placeholder}
            placeholderTextColor={colors.mut}
            onSubmitEditing={() => submit(text, false)}
            returnKeyType="send"
            multiline={false}
            style={{ flex: 1, minHeight: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 18, fontSize: 18, color: colors.ink, backgroundColor: colors.bg }}
          />
          {text.trim() ? (
            <Button testID={`${testID}-send`} label="Send" onPress={() => submit(text, false)} style={{ minHeight: 52 }} />
          ) : listen.available !== false ? (
            <MicButton testID={`${testID}-mic`} listening={listen.listening} onPress={() => (listen.listening ? listen.stop() : listen.start((t) => submit(t, true)))} />
          ) : null}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function BubbleView({ b }: { b: Bubble }) {
  if (b.from === 'app')
    return (
      <View style={{ alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 18, borderTopLeftRadius: 6, padding: 12 }}>
        <T>{b.text}</T>
      </View>
    );
  if (b.from === 'me')
    return (
      <View style={{ alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: colors.pri, borderRadius: 18, borderTopRightRadius: 6, padding: 12 }}>
        <T small style={{ color: '#D6E4EF' }}>{b.spoken ? '🎙️ Spoken' : '⌨️ Typed'}</T>
        <T style={{ color: '#fff' }}>{b.text}</T>
      </View>
    );
  return (
    <View style={{ alignSelf: 'stretch', backgroundColor: colors.tint, borderRadius: 16, padding: 12, gap: 8 }}>
      <T small bold mut style={{ letterSpacing: 0.8 }}>{b.title}</T>
      {b.chips?.length ? <Chips>{b.chips.map((c) => <View key={c} style={{ backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 }}><T small>{c}</T></View>)}</Chips> : null}
      {b.list?.map((l, i) => <T key={i}>{l}</T>)}
      {b.note ? <T small mut>{b.note}</T> : null}
    </View>
  );
}
