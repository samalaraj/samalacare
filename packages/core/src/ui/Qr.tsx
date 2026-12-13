import React, { useMemo } from 'react';
import { View } from 'react-native';
import qrcode from 'qrcode-generator';

/** A QR code drawn with plain views, so it works the same on phones and in the browser, offline. */
export function Qr({ value, size = 220, testID }: { value: string; size?: number; testID?: string }) {
  const rows = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(value);
    q.make();
    const n = q.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
  }, [value]);
  const quiet = 4;
  const cell = Math.max(2, Math.floor(size / (rows.length + quiet * 2)));
  return (
    <View testID={testID} accessibilityLabel="QR code" style={{ backgroundColor: '#fff', padding: cell * quiet, alignSelf: 'center' }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((dark, c) => <View key={c} style={{ width: cell, height: cell, backgroundColor: dark ? '#000' : '#fff' }} />)}
        </View>
      ))}
    </View>
  );
}
