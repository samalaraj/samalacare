import React, { useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Field, Label, Notice, Row, Screen, T, Buttons } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { colors } from '../theme';
import { Ev, parseJson } from '../logic/day';
import { passportSuggestions, passportText, sections } from '../logic/passport';
import { savePassportLine } from '../data/actions';
import { describe } from './ParentHome';

interface Line { id: string; section: string; text: string; sources: string | null; status: string; rule_key: string | null }

/** The Care Passport: lines the family keeps, each showing the entries it came from. */
export function Passport() {
  const { db, back } = useApp();
  const c = useCircle();
  const [since] = useState(() => new Date(Date.now() - 90 * 86400000).toISOString());
  const events = useQuery<Ev>("SELECT * FROM event WHERE circle_id = ? AND at >= ? AND kind IN ('sos_close','routine_done','ram_says','session','hard_moment') ORDER BY at DESC", [c.circleId ?? '', since]);
  const saved = useQuery<Line>('SELECT * FROM passport_line WHERE circle_id = ? ORDER BY updated_at', [c.circleId ?? '']);
  const profile = useQuery<{ loves: string | null; helps: string | null; hard: string | null }>('SELECT loves, helps, hard FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id?: string; rule_key: string | null; section: string; text: string; sources: string[] } | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  const byId = new Map(events.data.map((e) => [e.id, e]));
  const savedByRule = new Map(saved.data.filter((l) => l.rule_key).map((l) => [l.rule_key!, l]));
  const suggestions = passportSuggestions(events.data, profile.data[0] ?? null, c.child).filter((s) => !savedByRule.has(s.rule_key));
  const kept = saved.data.filter((l) => l.status === 'kept');
  const lineId = (rule: string | null) => (rule && c.circleId ? `${c.circleId}:${rule}`.slice(0, 120) : undefined);

  const keep = async (s: { id?: string; rule_key: string | null; section: string; text: string; sources: string[] }, status: 'kept' | 'removed' = 'kept') => {
    if (!db || !c.circleId) return;
    await savePassportLine(db, c.circleId, { id: s.id ?? lineId(s.rule_key), section: s.section, text: s.text.trim(), sources: s.sources, status, rule_key: s.rule_key });
  };
  const share = async () => {
    const text = passportText(c.child, kept);
    try {
      if (Platform.OS === 'web' && !(navigator as unknown as { share?: unknown }).share) {
        await (navigator as unknown as { clipboard: { writeText(t: string): Promise<void> } }).clipboard.writeText(text);
        setShared('Copied. Paste it into an email or WhatsApp message.');
      } else { await Share.share({ message: text }); setShared(null); }
    } catch { setShared(text); }
  };

  if (editing)
    return (
      <Screen>
        <Top title="Change this line" help="passport" onBack={() => setEditing(null)} />
        <Field testID="passport-edit" value={editing.text} onChangeText={(v) => setEditing({ ...editing, text: v })} multiline />
        <Button testID="passport-edit-save" label="Keep this" onPress={async () => { await keep(editing); setEditing(null); }} />
        <Button variant="ghost" label="Cancel" onPress={() => setEditing(null)} />
      </Screen>
    );

  const Sources = ({ ids, k }: { ids: string[]; k: string }) => ids.length ? (
    <>
      <Pressable onPress={() => setOpen(open === k ? null : k)} testID={`sources-${k}`}><T small bold style={{ color: colors.pri }}>From {ids.length} entr{ids.length === 1 ? 'y' : 'ies'} {open === k ? '▲' : '▼'}</T></Pressable>
      {open === k ? ids.slice(0, 10).map((id) => { const e = byId.get(id); return e ? <T key={id} small mut>• {new Date(e.at ?? '').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: {describe(e)}{e.by_name ? ` (${e.by_name})` : ''}</T> : null; }) : null}
    </>
  ) : <T small mut>From {c.ramName}'s profile</T>;

  return (
    <Screen>
      <Top title={`${c.ramName}'s Care Passport`} help="passport" />
      <T mut>Short lines for a doctor, school or new caregiver. Each one is made from your own entries, and you choose what stays.</T>
      {sections(c.child).map(([key, title]) => {
        const lines = kept.filter((l) => l.section === key);
        if (!lines.length) return null;
        return (
          <Card key={key}>
            <Label>{title}</Label>
            {lines.map((l) => (
              <View key={l.id} style={{ gap: 2, marginBottom: 6 }} testID={`kept-${l.rule_key}`}>
                <Row><T style={{ flex: 1 }}>{l.text}</T>
                  <Pressable onPress={() => setEditing({ id: l.id, rule_key: l.rule_key, section: l.section, text: l.text, sources: parseJson<string[]>(l.sources, []) })}><T small bold style={{ color: colors.pri }}>Change</T></Pressable></Row>
                <Sources ids={parseJson<string[]>(l.sources, [])} k={l.id} />
              </View>
            ))}
          </Card>
        );
      })}
      {kept.length ? <Button testID="passport-share" icon="📤" label="Share the passport" onPress={share} /> : null}
      {shared ? <Notice>{shared}</Notice> : null}

      {suggestions.length ? <HelpLabel help="passportNew">New lines from your entries · {suggestions.length}</HelpLabel> : <T small mut>No new lines right now. They come as you log more about {c.ramName}.</T>}
      {suggestions.map((s) => (
        <Card key={s.rule_key} testID={`suggest-${s.rule_key}`}>
          <T small bold mut>{sections(c.child).find(([k]) => k === s.section)?.[1]}</T>
          <T>{s.text}</T>
          <Sources ids={s.sources} k={s.rule_key} />
          <Buttons>
            <Button testID={`keep-${s.rule_key}`} label="Keep" onPress={() => keep(s)} />
            <Button variant="secondary" label="Change" onPress={() => setEditing({ rule_key: s.rule_key, section: s.section, text: s.text, sources: s.sources })} />
            <Button variant="ghost" label="Not right" onPress={() => keep(s, 'removed')} testID={`drop-${s.rule_key}`} />
          </Buttons>
        </Card>
      ))}
      <T small mut center>The family's own know-how. It is not medical advice.</T>
    </Screen>
  );
}
