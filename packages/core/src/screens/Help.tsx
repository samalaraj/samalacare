import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Chip, Chips, Field, Label, Notice, Row, Screen, T } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { Qr } from '../ui/Qr';
import { colors, WEB_SWITCH } from '../theme';
import { parseJson } from '../logic/day';
import { DEFAULT_HELP, HelpCardDraft, saveHelpCard } from '../data/actions';
import { ApiError } from '../data/api';
import { useCircleData } from './ParentHome';

// Ram's help card: a few lines a stranger needs to help him, and who to call.
// Shown on his lock screen, on his phone, and on a QR page. Never shows anything else about him.

export interface HelpCardInfo {
  draft: HelpCardDraft;
  token: string | null;
  exists: boolean;
  people: Array<{ id: string; name: string; relation: string | null; phone: string }>;
}

export function useHelpCard(circleId: string | null, ramName: string): HelpCardInfo {
  const q = useQuery<{ know: string | null; helps: string | null; avoid: string | null; contacts: string | null; on_lock: number | null; link_token: string | null }>(
    'SELECT know, helps, avoid, contacts, on_lock, link_token FROM help_card WHERE circle_id = ?', [circleId ?? '']);
  const d = useCircleData(circleId);
  const row = q.data[0];
  const base = DEFAULT_HELP(ramName);
  const draft: HelpCardDraft = row
    ? { know: row.know ?? '', helps: row.helps ?? '', avoid: row.avoid ?? '', contacts: parseJson<string[]>(row.contacts, []), on_lock: row.on_lock ?? 1 }
    : base;
  const withPhone = d.members.filter((m) => m.role !== 'ram' && m.phone);
  const chosen = draft.contacts.length
    ? draft.contacts.map((id) => withPhone.find((m) => m.id === id)).filter((m): m is (typeof withPhone)[number] => !!m)
    : withPhone.slice(0, 2);
  return {
    draft,
    token: row?.link_token ?? null,
    exists: !!row,
    people: chosen.map((m) => ({ id: m.id, name: m.display_name, relation: m.relation, phone: m.phone! })),
  };
}

export const helpUrl = (serverUrl: string, token: string) => `${serverUrl.replace(/\/+$/, '')}/help?t=${token}`;

/** One line for the lock screen: short enough to read at a glance. */
export function lockText(ramName: string, h: HelpCardInfo) {
  const first = h.people[0];
  const call = first ? `Please call ${first.name}: ${first.phone}` : '';
  return { title: `${ramName}'s help card`, body: [h.draft.know, call].filter(Boolean).join(' ') };
}

/** The card itself, big and plain, for showing to someone. */
export function HelpCardView({ ramName, h, onCall }: { ramName: string; h: HelpCardInfo; onCall?: (phone: string) => void }) {
  const { serverUrl } = useApp();
  return (
    <View style={{ gap: 12 }} testID="help-card">
      <Card style={{ padding: 18, borderColor: colors.pri, borderWidth: 2 }}>
        <T small bold mut style={{ letterSpacing: 1 }}>HELP CARD</T>
        <T title>{ramName}</T>
        {h.draft.know ? <T large>{h.draft.know}</T> : null}
        {h.draft.helps ? <><Label>What helps</Label><T large>{h.draft.helps}</T></> : null}
        {h.draft.avoid ? <><Label>Please avoid</Label><T large>{h.draft.avoid}</T></> : null}
      </Card>
      {h.people.length ? (
        <Card>
          <Label>Please call</Label>
          {h.people.map((p) => (
            <Row key={p.id}>
              <View style={{ flex: 1 }}><T bold large>{p.name}{p.relation ? ` (${p.relation})` : ''}</T><T large>{p.phone}</T></View>
              {onCall ? <Button label="Call" icon="📞" onPress={() => onCall(p.phone)} /> : null}
            </Row>
          ))}
        </Card>
      ) : null}
      {h.token ? (
        <Card style={{ alignItems: 'center' }}>
          <Qr value={helpUrl(serverUrl, h.token)} size={200} testID="help-qr" />
          <T small mut center>Scan with any phone camera to see this card and call the family.</T>
        </Card>
      ) : null}
    </View>
  );
}

/** For a parent: show the card full screen (for example to a shopkeeper during SOS). */
export function ShowHelpCard() {
  const { back, services } = useApp();
  const c = useCircle();
  const h = useHelpCard(c.circleId, c.ramName);
  return (
    <Screen>
      <Top title="Help card" help="showHelp" />
      <HelpCardView ramName={c.ramName} h={h} onCall={(p) => services.phone.call(p)} />
    </Screen>
  );
}

/** For a parent: write the card, choose who to call, make or stop the QR link. */
export function EditHelpCard() {
  const { db, api, back, go, services } = useApp();
  const c = useCircle();
  const d = useCircleData(c.circleId);
  const h = useHelpCard(c.circleId, c.ramName);
  const [f, setF] = useState<HelpCardDraft>(h.draft);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  useEffect(() => { if (!loaded && d.loaded) { setF(h.draft); setLoaded(true); } }, [d.loaded, loaded, h.draft]);
  const people = d.members.filter((m) => m.role !== 'ram' && m.phone);
  const toggle = (id: string) => setF({ ...f, contacts: f.contacts.includes(id) ? f.contacts.filter((x) => x !== id) : [...f.contacts, id] });

  const save = async () => {
    if (!db || !c.circleId) return;
    await saveHelpCard(db, c.circleId, f);
    setMsg({ tone: 'ok', text: 'Saved. It reaches every phone in the circle, and the lock screen of ' + c.ramName + "'s phone." });
  };
  const link = async (action: 'make' | 'stop') => {
    if (!c.circleId || !db) return;
    setBusy(true); setMsg(null);
    try {
      await saveHelpCard(db, c.circleId, f);
      await api.helpLink(c.circleId, action);
      setMsg({ tone: 'ok', text: action === 'make' ? 'QR link made. It shows on the card in a moment. Any old QR code stops working.' : 'QR link stopped. Old QR codes no longer work.' });
    } catch (e) {
      setMsg({ tone: 'warn', text: e instanceof ApiError ? e.message : 'Please try again when online.' });
    } finally { setBusy(false); }
  };

  if (!loaded) return <Screen><Top title="Help card" help="helpCard" /><T mut>Loading…</T></Screen>;
  return (
    <Screen>
      <Top title={`${c.ramName}'s help card`} help="helpCard" />
      <T mut>For strangers who find {c.ramName} upset or alone: a shopkeeper, a bus conductor, the police. Keep it short. Only this card is ever shown to them.</T>
      <Field testID="help-know" label="What should they know?" value={f.know} onChangeText={(v) => setF({ ...f, know: v })} multiline />
      <Field testID="help-helps" label="What helps?" value={f.helps} onChangeText={(v) => setF({ ...f, helps: v })} multiline />
      <Field testID="help-avoid" label="What to avoid?" value={f.avoid} onChangeText={(v) => setF({ ...f, avoid: v })} multiline />
      <HelpLabel help="callOrder">Who should they call? (in this order)</HelpLabel>
      {people.length ? (
        <Chips>{people.map((m) => <Chip key={m.id} label={`${f.contacts.includes(m.id) ? `${f.contacts.indexOf(m.id) + 1}. ` : ''}${m.display_name}`} on={f.contacts.includes(m.id)} onPress={() => toggle(m.id)} testID={`help-contact-${m.display_name}`} />)}</Chips>
      ) : <T small mut>Add a mobile number for yourself or family in Care circle first.</T>}
      <T small mut>If you choose no one, the first two people with a number are shown.</T>
      <Row><T style={{ flex: 1 }}>Show on the lock screen of {c.ramName}'s phone (Android)</T><Switch trackColor={{ true: colors.pri, false: colors.line }} thumbColor="#FFFFFF" {...WEB_SWITCH} value={f.on_lock === 1} onValueChange={(v) => setF({ ...f, on_lock: v ? 1 : 0 })} /></Row>
      <Button testID="help-save" label="Save" onPress={save} />

      <Card>
        <HelpLabel help="qrCode">QR code</HelpLabel>
        {h.token ? (
          <>
            <T small>The QR code is on. Anyone who scans it sees only this card.</T>
            <Button testID="help-show" variant="secondary" label="Show the card and QR code" onPress={() => go('showHelp')} />
            <Button testID="help-new-link" variant="ghost" label="Make a new QR code (stops the old one)" busy={busy} onPress={() => link('make')} />
            <Button testID="help-stop-link" variant="ghost" label="Stop the QR code" busy={busy} onPress={() => link('stop')} />
          </>
        ) : (
          <>
            <T small>Make a QR code to print for {c.ramName}'s bag or ID card. Needs the internet once.</T>
            <Button testID="help-make-link" variant="secondary" label="Make the QR code" busy={busy} onPress={() => link('make')} />
          </>
        )}
        {services.platform === 'web' && h.token ? <T small mut>To print: open the card, then use your browser's Print (Ctrl+P).</T> : null}
      </Card>
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
    </Screen>
  );
}
