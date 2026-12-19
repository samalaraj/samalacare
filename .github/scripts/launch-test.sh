#!/usr/bin/env bash
# Installs the APK on the Android emulator, opens the app and checks it is still running
# 30 seconds later. Prints any crash from the phone's log. Fails if the app does not stay open.
set -u
APK=$(ls dist/*.apk | head -1)
PKG=com.samalacare.app
adb wait-for-device
adb shell settings put global window_animation_scale 0
adb logcat -c
echo "Installing $APK"
adb install -r "$APK" || { echo "::error title=Install failed::The APK did not install on the emulator"; exit 1; }
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1
sleep 30
PID=$(adb shell pidof $PKG | tr -d '\r')
adb exec-out screencap -p > dist/launch-screen.png || true
adb logcat -d > dist/logcat.txt
echo "----- crash lines -----"
grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNativeJS|Unhandled|Exception|Error:" dist/logcat.txt | grep -v "^.*W/.*deprecated" | head -150
if [ -z "$PID" ]; then
  MSG=$(grep -A3 "FATAL EXCEPTION" dist/logcat.txt | head -4 | tr '\n' ' ' | cut -c1-900)
  echo "::error title=App closed after opening::$MSG"
  exit 1
fi
# On first open the app must ask for the microphone, camera and notifications (Android cannot grant them at install).
ASKED=0
for i in 1 2 3 4 5; do
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb exec-out cat /sdcard/ui.xml > dist/ui.xml 2>/dev/null || true
  grep -q 'com.android.permissioncontroller' dist/ui.xml || break
  ASKED=$((ASKED+1))
  # Tap "Allow" / "While using the app".
  XY=$(python3 - <<'PY'
import re
x = open('dist/ui.xml', encoding='utf-8', errors='ignore').read()
m = re.search(r'resource-id="com.android.permissioncontroller:id/permission_allow(?:_foreground_only)?_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x)
print(f"{(int(m[1])+int(m[3]))//2} {(int(m[2])+int(m[4]))//2}" if m else "")
PY
)
  [ -n "$XY" ] && adb shell input tap $XY
  sleep 3
done
# A fresh install must end with the microphone, camera and notifications allowed, and must NOT
# ask for location yet (location is asked only when the family turns it on).
DUMP=$(adb shell dumpsys package $PKG)
granted() { echo "$DUMP" | grep -qE "android.permission.$1: granted=true"; }
FAILED=""
for P in RECORD_AUDIO CAMERA POST_NOTIFICATIONS; do granted $P || FAILED="$FAILED $P"; done
if [ "$ASKED" -lt 1 ] || [ -n "$FAILED" ]; then
  echo "::error title=Permissions not asked::On first open the app should ask for the microphone, camera and notifications (asked $ASKED times; not allowed:${FAILED:- none})"
  exit 1
fi
if granted ACCESS_FINE_LOCATION || granted ACCESS_BACKGROUND_LOCATION; then
  echo "::error title=Location asked too early::A fresh install asked for location on first open; it should only ask when the family turns location on"
  exit 1
fi
# Second open: it must not ask again.
adb shell am force-stop $PKG
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 12
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
adb exec-out cat /sdcard/ui.xml > dist/ui2.xml 2>/dev/null || true
if grep -q 'com.android.permissioncontroller' dist/ui2.xml; then
  echo "::error title=Asked again::The app asked for permissions again on its second open"
  exit 1
fi
echo "::notice title=Permissions::Fresh install: the app asked $ASKED times on first open; microphone, camera and notifications are allowed; location was not asked; nothing asked on the second open."
echo "::notice title=Launch test::The app opened on Android 14 (emulator) and was still running after 30 seconds (pid $PID)."
