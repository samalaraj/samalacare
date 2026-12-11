# SamalaCare changes

Each Android build is named `SamalaCare-android-v<version>-build<number>.apk`. The version and
build number are also shown in the app: at the bottom of the log-in screen, and under **More**.
The browser version shows its version and the date and time it was built, in the same places.

## 0.3.0 (11 December 2026): phase 1 complete

- **Help card for strangers.** Ram tab → Help card. A few plain lines (what to know, what helps,
  what to avoid) and who to call. It shows on the **lock screen of Ram's Android phone**, under
  "My help card" on his screen, and from the SOS screen ("Show Ram's help card to someone").
- **QR code.** Make a QR code for Ram's bag or ID card. Anyone who scans it sees only the help
  card and can call the family. "Make a new QR code" stops the old one; "Stop the QR code" turns
  it off. The page is slowed down for anyone trying many links.
- **SOS on the lock screen (Android).** More → Lock screen → "SOS card on my lock screen".
  Tapping it opens the calm plan straight away, even with no internet.
- **Gentle chimes on Ram's phone.** A soft two-note chime at each time in his usual day, and when
  he finishes something. Parents can turn it off in Ram tab → Edit profile.
- **Sign-in code fills in by itself (Android).** When the SMS arrives, Android asks
  "Allow SamalaCare to read this message?". Tap Allow and the code is typed for you.
- **Change a family member's name or number.** Care circle → "Change name or number". If they
  have not signed in yet, the new number is the one they sign in with, and they get a new text.
  Parents can also remove a family member.
- **Change my own mobile number.** More → "Change my mobile number". A code goes to the new number
  first. Your Person ID and everything about Ram stay the same.
- "Needs you" now suggests making Ram's help card.
- iPhone on-phone AI moves to phase 4, together with the first TestFlight build.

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
