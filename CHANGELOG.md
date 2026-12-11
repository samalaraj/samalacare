# SamalaCare changes

Each Android build is named `SamalaCare-android-v<version>-build<number>.apk`. The version and
build number are also shown in the app: at the bottom of the log-in screen, and under **More**.
The browser version shows its version and the date and time it was built, in the same places.

## 0.2.2 (11 December 2026)

Talk understands better (from Raj's test of 0.2.0):

- "He usually gets up at 6:30 but today he got up late around 7:30" now saves only today's
  wake-up, at 7:30, marked "(late)". Sentences about what usually happens are left out.
- Times said in words work: "seven thirty", "quarter past eight", "quarter to nine".
- "Gets up" counts as waking up; "a little bit late" is no longer mistaken for biting.
- The small AI gets clearer instructions and an example. If it ever drops a time you said,
  the built-in reader's answer is used instead.
- Android voice waits longer through pauses before restarting, so fewer words are lost.

## 0.2.1 (11 December 2026)

- The browser version now shows the date and time it was built (India time), for example
  "Version 0.2.1 (browser, built 11 Dec 2026, 10:05)", so each server update can be told apart.
  Phones show the build number, for example "Version 0.2.1 (build 14)".

## 0.2.0 (December 2026)

Fixes from the first round of testing.

- **Log in and sign up.** The first screen shows Log in and "I'm new: sign up". After the first
  code you make a 4 to 6 digit PIN; next time, on any phone or computer, log in with your number
  and PIN. "Forgot your PIN?" sends a code and lets you make a new one.
- **No repeat setup.** Logging in again, or on a new browser, brings back your family's information
  instead of asking the setup questions again.
- **Linking a phone for the person you care for** is a small link on the first screen ("Link this
  device with a code"); the app no longer says "Ram's phone" before it knows who it is.
- **Log out** is in More (in the sign-in box), and on the cared-for person's screen behind two taps.
- **Voice keeps listening** through pauses until you tap the stop button, on phones and in browsers.
- **Android microphone** works with the phone's normal speech service; if voice stops, it says why.
- **Talk:** each thing the app understood has **Edit** (words, time, kind) next to the remove button.
  What you said is kept and shown with what was saved, and in the timeline.
- **Small AI on Android** is now really inside the app (it was missing from the 0.1 builds).
- **Small AI in the browser:** Chrome or Edge on a computer with WebGPU can download and use it.
- The Android app opens on the SamalaCare server address by default.
- Each Android build is opened on an Android emulator before it is shared, to check it starts.

## 0.1.0 (December 2026)

First version: sign-in, setup as a conversation, voice logging, parent home screen, Meltdown SOS,
Ram's own screen, family members, on Android, iPhone (TestFlight) and in the browser.
