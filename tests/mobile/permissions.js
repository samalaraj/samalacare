// Permission check for the phone apps. Builds the REAL Android manifest and reads the iPhone texts,
// then checks every permission each feature needs is present and not stripped by another plugin.
// Run: node tests/mobile/permissions.js   (exit 1 if anything is missing)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const mobile = path.join(__dirname, '..', '..', 'apps', 'mobile');
execSync('npx expo prebuild --platform android --no-install --clean', { cwd: mobile, stdio: 'ignore' });
const manifest = fs.readFileSync(path.join(mobile, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
const app = JSON.parse(fs.readFileSync(path.join(mobile, 'app.json'), 'utf8')).expo;
const src = fs.readdirSync(path.join(mobile, 'src')).map((f) => fs.readFileSync(path.join(mobile, 'src', f), 'utf8')).join('\n');
let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) ok++; else { bad++; console.log('FAIL', name); } };
const tags = (p) => manifest.match(new RegExp(`<uses-permission[^>]*android:name="android.permission.${p}"[^>]*>`, 'g')) || [];
const granted = (p) => tags(p).length > 0 && !tags(p).some((l) => /tools:node="remove"/.test(l));

// Android: feature -> permissions it cannot work without
const android = {
  'Talk / microphone': ['RECORD_AUDIO'],
  'Server connection': ['INTERNET', 'ACCESS_NETWORK_STATE'],
  'Notifications (chimes, alerts)': ['POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED'],
  'Location (safe places)': ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
  'Location in the background (Ram\'s phone)': ['ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION'],
};
for (const [feature, perms] of Object.entries(android)) for (const p of perms) check(`Android: ${feature} needs ${p}`, granted(p));

// Photos, videos, music, documents use the system pickers (no storage permission needed on Android 13+).
check('Android: photos/videos picker plugin configured', JSON.stringify(app.plugins).includes('expo-image-picker'));
check('Android: document/music picker installed', /expo-document-picker/.test(src));
// If the code ever asks for the camera, the permission must not be blocked.
if (/launchCameraAsync|requestCameraPermissions|expo-camera/.test(src)) check('Android: camera used so CAMERA must be granted', granted('CAMERA'));
else check('Android: camera not used (CAMERA may stay blocked)', true);

// Nothing the app needs may be stripped by a plugin: only these may carry tools:node="remove"
const allowedRemoved = ['READ_SMS', 'SEND_SMS']; // CAMERA is used since 0.8.1 (Camera button), so it may no longer be removed
const removed = [...manifest.matchAll(/android.permission.(\w+)"[^>]*tools:node="remove"/g)].map((m) => m[1]);
for (const r of removed) check(`Android: ${r} is removed, which is not on the intended list`, allowedRemoved.includes(r));
// A permission declared in app.json must reach the manifest
for (const p of app.android.permissions) check(`Android: app.json permission ${p.split('.').pop()} reaches the manifest`, granted(p.split('.').pop()));

// iPhone: each feature must have its explanation text (iOS refuses to ask without it)
const plist = app.ios.infoPlist;
const pluginText = (name, key) => { const e = app.plugins.find((p) => Array.isArray(p) && p[0] === name); return e && e[1][key]; };
check('iPhone: microphone text', !!plist.NSMicrophoneUsageDescription);
check('iPhone: speech recognition text', !!plist.NSSpeechRecognitionUsageDescription);
check('iPhone: photos text', !!pluginText('expo-image-picker', 'photosPermission'));
check('iPhone: location while using text', !!pluginText('expo-location', 'locationWhenInUsePermission'));
check('iPhone: location always text', !!pluginText('expo-location', 'locationAlwaysAndWhenInUsePermission'));
check('iPhone: image picker does not block the microphone', pluginText('expo-image-picker', 'microphonePermission') !== false);
check('Android: image picker does not block the microphone', pluginText('expo-image-picker', 'microphonePermission') !== false);

console.log(`${ok} of ${ok + bad} permission checks passed.`);
process.exit(bad ? 1 : 0);
