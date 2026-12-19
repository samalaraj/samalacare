import React, { useCallback, useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Row, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import type { PermissionKey, PermissionState } from '../services';

// "This phone's permissions": one page, for every kind of user (parents, caregivers, Ram's phone),
// that says what this device lets SamalaCare use, and lets you turn each one on.

const WHAT: Record<PermissionKey, { icon: string; name: string; why: (ram: string) => string }> = {
  notifications: { icon: '🔔', name: 'Notifications', why: (r) => `Alerts about ${r}, gentle chimes and the SOS card on the lock screen.` },
  microphone: { icon: '🎤', name: 'Microphone', why: () => 'Talk: say a note instead of typing.' },
  camera: { icon: '📷', name: 'Camera', why: (r) => `Take a photo for ${r}'s space.` },
  location: { icon: '📍', name: 'Location', why: () => 'Save a safe place, and find the phone when the family asks.' },
  locationAlways: { icon: '🛰️', name: 'Location when the app is closed', why: (r) => `Lets ${r}'s phone answer "Where is he?" and tell the family if it leaves a safe place.` },
};

const SHOWN: Record<PermissionState, { text: string; color: string }> = {
  allowed: { text: 'Allowed', color: colors.ok },
  ask: { text: 'Not asked yet', color: colors.waiting },
  denied: { text: 'Turned off', color: colors.sos },
  unknown: { text: 'Not known', color: colors.mut },
};

export function PermissionsPage({ onBack }: { onBack: () => void }) {
  const { services, session } = useApp();
  const c = useCircle();
  const perms = services.permissions;
  const [rows, setRows] = useState<Array<{ key: PermissionKey; state: PermissionState }> | null>(null);
  const [sharing, setSharing] = useState<boolean | null>(null);
  const prof = useQuery<{ location_on: number | null }>('SELECT location_on FROM ram_profile WHERE circle_id = ?', [c.circleId ?? '']);
  const familyOn = (prof.data[0]?.location_on ?? 0) === 1;
  const isRam = session?.mode === 'ram';

  const load = useCallback(async () => {
    try { setRows(perms ? await perms.check() : []); } catch { setRows([]); }
    try { setSharing(services.location ? await services.location.sharing() : null); } catch { setSharing(null); }
  }, [perms, services]);
  useEffect(() => { load(); }, [load]);

  const ram = c.ramName || 'your child';
  return (
    <Screen>
      <T title>This phone's permissions</T>
      <T mut>What this {services.platform === 'web' ? 'browser' : 'phone'} lets SamalaCare use. Tap Allow to turn one on.</T>

      {rows === null ? <T mut>Checking…</T> : null}
      {rows?.length === 0 ? <T mut>This device can't show its permissions here.</T> : null}
      {rows?.map((r) => (
        <Card key={r.key} testID={`perm-${r.key}`}>
          <Row>
            <T style={{ fontSize: 26 }}>{WHAT[r.key].icon}</T>
            <View style={{ flex: 1 }}>
              <T bold>{WHAT[r.key].name}</T>
              <T small mut>{WHAT[r.key].why(ram)}</T>
            </View>
            <T testID={`perm-${r.key}-state`} bold style={{ color: SHOWN[r.state].color }}>{SHOWN[r.state].text}</T>
          </Row>
          {r.state === 'ask' && perms ? <Button testID={`perm-${r.key}-allow`} variant="secondary" label="Allow" onPress={async () => { await perms.ask(r.key).catch(() => undefined); load(); }} /> : null}
          {r.state === 'denied' ? (perms?.openSettings
            ? <Button variant="ghost" label="Turn it on in the phone's Settings" onPress={() => perms.openSettings?.()} />
            : <T small mut>Turn it on with the icon next to the web address.</T>) : null}
        </Card>
      ))}

      {services.location ? (
        <Card testID="perm-sharing" tint={colors.tint}>
          <T bold>📍 Location from {ram}'s phone</T>
          <T testID="perm-sharing-family">{familyOn ? 'Turned on by the family.' : 'Off. The family turns it on in the Ram tab, under Places.'.replace('Ram tab', `${ram} tab`)}</T>
          {isRam ? <T testID="perm-sharing-phone" bold style={{ color: sharing ? colors.ok : colors.mut }}>{sharing ? 'This phone is ready to share where it is.' : 'This phone is not sharing.'}</T> : null}
        </Card>
      ) : null}

      <Button testID="perm-refresh" variant="ghost" label="Check again" onPress={load} />
      <Button testID="perm-back" big variant="secondary" label="Back" onPress={onBack} />
    </Screen>
  );
}

/** A button that opens the permissions page over whatever screen it is on (works for every kind of user). */
export function PermissionsButton({ label = "This phone's permissions", variant = 'ghost' as const, testID = 'open-permissions' }: { label?: string; variant?: 'ghost' | 'secondary'; testID?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button testID={testID} variant={variant} icon="⚙️" label={label} onPress={() => setOpen(true)} />
      {open ? (
        <Modal visible animationType="slide" onRequestClose={() => setOpen(false)}>
          <View style={{ flex: 1, backgroundColor: colors.bg }}>
            <PermissionsPage onBack={() => setOpen(false)} />
          </View>
        </Modal>
      ) : null}
    </>
  );
}
