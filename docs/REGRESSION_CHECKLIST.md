# SamalaCare full feature checklist

Checklist updated for version: 0.8.4

Every feature that works today is on this list, with the automatic test that checks it. The tests run
on every pull request and on every push to `main`. If any check fails, the build fails and nothing goes
for merge.

**This list must be updated with every build.** When a feature is added or changed:

1. Add or change its automatic checks (a test file below, or a new one under `tests/`).
2. Add or change its row here.
3. Write the release note `docs/releases/<version>.md` from `docs/RELEASE_NOTE_TEMPLATE.md`.

`tests/regression/guard.js` enforces this in CI: a pull request that changes the app or server without
touching this list or a test fails, a new version without a release note fails, and every test file must
appear on this list.

## Where each test runs

| Name in GitHub Actions | Workflow | What it runs |
|---|---|---|
| Full feature checklist > Checklist is up to date | `regression.yml` | `tests/regression/guard.js` |
| Full feature checklist > Phone permissions | `regression.yml` | `tests/mobile/permissions.js` (builds the real Android manifest; reads the iPhone texts) |
| Full feature checklist > Server and browser | `regression.yml` | The whole server in Docker, then `tests/regression/run.js` (every `tests/api` and `tests/e2e` file) |
| Checks | `ci.yml` | `npm test` (shared logic), type checks, browser app build, .NET build, server images |
| Android app > apk | `android.yml` | Builds the APK; fails if a permission is missing from the manifest or the small AI is not linked |
| Android app > launch-test | `android.yml` | **Fresh install** on an Android 14 emulator: opens, stays open, asks for permissions (`.github/scripts/launch-test.sh`) |
| Android app > phone-test | `phone-test.yml` | The whole server plus the APK on an emulator: log-in, notes online and offline, sync, reopen, Ram's space (`tests/android/run.js`) |
| iPhone build check | `ios-check.yml` | The iPhone app still builds |

## Permissions (fresh install)

| # | Feature | Automatic check | Real phone (fresh install, not an update) |
|---|---|---|---|
| P1 | Microphone for Talk is in the app (Android and iPhone) | `tests/mobile/permissions.js`; `android.yml` manifest step; `tests/android/run.js` (declared in the installed app) | Uninstall, install, open: Android asks for the microphone; SamalaCare is in Settings > Microphone |
| P2 | On first open the app asks for microphone, camera and notifications, once | `.github/scripts/launch-test.sh` (all three allowed after first open; not asked again on second open) | Same fresh install: three questions on first open, none on the second |
| P3 | Location is not asked on first open; only when the family turns it on | `.github/scripts/launch-test.sh` (location not granted after first open) | Turn on "Location from Ram's phone": it asks then |
| P4 | Location in the background for Ram's phone (to answer "Find Ram's phone now" and watch safe places with the app closed) | `tests/mobile/permissions.js` | Ram's phone: "Allow all the time" is offered |
| P9 | "This phone's permissions" page: notifications, microphone, camera, location (and "when closed" on Android), each Allowed / Not asked yet / Turned off, with Allow or "Turn it on in Settings"; for parents (More), caregivers and Ram's phone | `tests/e2e/v83.js` | Open it on each phone; turn one off in Settings and see "Turned off" |
| P5 | Camera permission present and not stripped by a plugin | `tests/mobile/permissions.js`; `android.yml` manifest step | Camera button opens the camera |
| P6 | Notifications (chimes, alerts) and start after restart | `tests/mobile/permissions.js` | A chime sounds at the next routine time |
| P7 | No permission is removed by a plugin except READ_SMS and SEND_SMS | `tests/mobile/permissions.js` | |
| P8 | iPhone has every permission text (microphone, speech, photos, location) | `tests/mobile/permissions.js` | |

## Intro video (first open)

| # | Feature | Automatic check | Real phone (fresh install, not an update) |
|---|---|---|---|
| V1 | First open on a new device: the 90-second intro video shows before anything else, with a Skip button (browser, Android, iPhone) | `tests/e2e/intro.js`; `tests/android/intro.yaml` (in `tests/android/run.js`) | Uninstall, install, open: the video plays with sound; the permission questions appear over it |
| V2 | Skip goes to the log-in screen; the video does not show again on the next open | `tests/e2e/intro.js`; `tests/android/intro.yaml` | Tap Skip; close and reopen: log-in screen, no video |
| V3 | Watch it again: "Watch the 90-second intro" on the log-in screen, "Watch the 90-second intro again" under More (keeps your place) | `tests/e2e/intro.js` | More > About > Watch again; Skip returns to More |
| V4 | When the video ends it closes by itself; in the browser it plays silently with "Turn sound on" if the browser does not allow sound yet | `tests/e2e/intro.js` (in a browser that can play MP4) | Let it play to the end once |
| V5 | The video is inside the app (plays with no internet) and served by the server at `/intro.mp4` in parts (iPhone Safari) | `tests/e2e/intro.js` | Airplane mode, fresh install: the video still plays |
| V6 | Ram's own phone never plays it by itself, also after an update | `tests/e2e/intro.js` | Update Ram's phone: no video |

## Sign-in and accounts

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| A1 | Sign up and log in with a mobile or email code (demo codes in tests) | `tests/api/api.js`; `tests/e2e/phases.js`; `tests/e2e/families.js` | Real SMS code arrives and fills in by itself (Android) |
| A2 | PIN: set, log in, wrong PIN counts tries | `tests/api/api.js`; `tests/e2e/phases.js` | |
| A3 | Log in again brings the family back with no setup questions | `tests/e2e/phases.js` | |
| A4 | Log out never throws away unsent notes | `tests/e2e/phases.js` | |
| A5 | Sessions, revoking, change my number, change a member's name or number | `tests/api/api.js` | |
| A6 | Log in on the Android app with number and PIN | `tests/android/login.yaml` (in `tests/android/run.js`) | |

## Setup and Talk

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| S1 | Setup as a conversation: name, about Ram, consent, usual day, what's hard and helps, reward | `tests/e2e/phases.js`; `tests/e2e/families.js` | Setup by voice |
| S2 | Voice reader understands notes (routine, negations, "and" lists, own words like school or bus; since 0.8.2: "a.m."/"p.m." with dots, speech without full stops, "830"/"8830" for 8:30, night wake-ups placed last night, the same routine item said twice kept as a note) | `packages/core/test/parser.test.ts` (in `ci.yml`); `tests/e2e/v82.js` | Speak: "He woke up at 11 p.m. in the night and at 2 a.m. and then slept till 8:30". What I heard shows three entries |
| S3 | Talk: type or speak a note, see what was heard, edit, save (since 0.8.2: nothing heard is dropped on save) | `tests/e2e/phases.js`; `tests/android/note.yaml` | Speak a note; the words appear |
| S4 | Today's notes on Home, "waiting to send" when offline (since 0.8.2: a wake-up from last night stays with the words it came from) | `tests/e2e/families.js`; `tests/android/run.js`; `packages/core/test/notes.test.ts`; `tests/e2e/v82.js` | |
| S5 | Small AI on the phone is linked into the app | `android.yml` "small AI" step | More > This phone: download and use it |
| S6 | Setup asks "he, she or they?" once, only when "my son" or "my daughter" (or he/she in the words) didn't already say it; the answer is saved with the child's profile and can be changed under Profile (0.8.4) | `tests/e2e/families.js` (He, She, They, "my daughter", "my son"); `tests/e2e/phases.js`; `packages/core/test/child.test.ts` | Set up a girl with "My child …": tap She |
| S7 | Setup's usual day keeps only the activity: "So she wake up at 7 a.m." is "Wake up" (0.8.4) | `packages/core/test/child.test.ts` | Say the usual day starting with "So she…" |

## Home and Ram's tab

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| H1 | Parent home: Ram now, Talk, needs you, today's routine | `tests/e2e/phases.js` | |
| H2 | Weekly good news, "December so far", yesterday's summaries labelled | `tests/e2e/v8.js` | |
| H3 | Ram tab tiles all open (Profile, Timeline, Usual day, Calm plan, Learning, Month by month, Passport, Places, Photos & music, Sessions, Help card, Rewards) | `tests/e2e/v8.js`; `tests/e2e/phases.js` | |
| H4 | Routine, stars and rewards rules | `packages/core/test/care.test.ts` | |
| H5 | Notes logic | `packages/core/test/notes.test.ts` | |
| H6 | Every family sees their own child's name and pronouns everywhere (Needs you, tab name, help texts, passport, week news, alerts), never "Ram" or another child's "he/his" (0.8.4) | `tests/e2e/families.js` (5 families: home and child's tab); `packages/core/test/child.test.ts` (every help text, Needs you, passport, no "Ram" in any screen text) | A girl's profile: Home says "Make <name>'s help card … Goes on her lock screen" |

## SOS and safety

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| E1 | SOS opens the family's calm plan at step 1; 112 and help card buttons | `tests/e2e/phases.js` | |
| E2 | SOS alerts the family; the support desk sees it | `tests/api/api.js`; `tests/e2e/phases.js` | A real SMS arrives |
| E3 | After SOS: three quick taps; "calm again" shows under Today | `tests/e2e/phases.js` | |
| E4 | SOS card on the lock screen (Android) | (real phone only) | More > Lock screen: card shows; tapping opens SOS |
| E5 | Help card and its public QR page (no log-in), wrong link mentions 112, guessing is limited | `tests/api/api.js`; `tests/e2e/phases.js` | Scan the QR with another phone |
| E6 | Privacy page names the operator, contact and 30-day location history | `tests/e2e/phases.js` | |

## Location, safe places and trips

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| L1 | Safe places from a Google Maps link, with several time slots, size and car time | `tests/e2e/phases.js`; `tests/e2e/v8.js`; `tests/api/places.js` | |
| L2 | Overlapping times count as travel time | `tests/e2e/v8.js`; `tests/api/places.js`; `packages/core/test/places.test.ts` | |
| L3 | Leaving a safe place alerts the family and the desk | `tests/api/api.js`; `tests/api/places.js` | Walk Ram's phone out of a place: alert arrives |
| L4 | "We're out": short place that ends by itself | `tests/e2e/v8.js`; `tests/api/places.js` | |
| L5 | "In the car now": alerts pause, ends on arrival, late after 15 minutes; Ram and strangers cannot start trips | `tests/e2e/v8.js`; `tests/api/places.js` | |
| L6 | Where Ram's phone is now (last seen) | `tests/api/api.js`; `tests/e2e/v83.js` | |
| L7 | Location on demand (0.8.3): no moving trail; "Find Ram's phone now" asks once; his phone answers at once with the app open, else within about 15 minutes; only the family can ask; old questions dropped | `tests/api/locate.js`; `tests/e2e/v83.js` | Ram's phone closed: tap Find, an answer arrives within 15 minutes; Settings shows no "sharing location" note |

## Photos, documents and Ram's space

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| M1 | Many photos at once, each made small (JPEG, under 400 KB) | `tests/e2e/v8.js` | Pick 5 photos on the phone |
| M2 | Camera button takes a photo, made small, shown to Ram | `tests/e2e/v81.js`; `tests/android/media.yaml` (button on the phone) | Take a photo with the camera |
| M3 | Document button: PDF, Word, Excel, text, several at once, family only by default | `tests/e2e/v81.js`; `tests/api/media.js`; `tests/android/media.yaml` | Pick a PDF from Downloads |
| M4 | "Show to Ram" / "Hide from Ram" controls what his phone can download | `tests/e2e/v81.js`; `tests/api/media.js` | |
| M5 | Programs, scripts and web pages are refused | `tests/api/media.js`; `tests/e2e/v81.js`; `tests/api/api.js` | |
| M6 | A document opens with "Open" (another app on the phone, a download in the browser) | `tests/e2e/v81.js` | Open a PDF: the phone offers an app |
| M7 | Who may upload and download media (strangers, Ram, caregivers on shift) | `tests/api/api.js`; `tests/api/media.js` | |
| M8 | Videos and music | `tests/api/api.js` | Play a song on Ram's phone with no internet |

## Offline and sync

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| O1 | Notes made offline show "waiting to send", then reach the family | `tests/e2e/families.js`; `tests/android/run.js` (airplane mode) | |
| O2 | More shows what is waiting to send, and when everything is sent | `tests/android/outbox.yaml` | |
| O3 | Notes still there after closing and reopening the app | `tests/android/relaunch.yaml`; `tests/android/sees.yaml` | |
| O4 | A note from the browser reaches the phone | `tests/android/run.js` | |
| O5 | One bad change never blocks the upload queue | `tests/api/api.js` | |
| O6 | Calm plan changed on two phones offline shows "Two versions" | `tests/e2e/families.js` | |

## Care circle: family, Ram's phone, caregivers

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| C1 | Five families never see each other's data (screen and raw sync data) | `tests/e2e/families.js` | |
| C2 | Add family members; they see the family's notes | `tests/e2e/families.js`; `tests/api/api.js` | |
| C3 | Ram's phone: pairing code (limited tries), now and next, Done and stars, "I need help", calm screen | `tests/api/api.js`; `tests/e2e/phases.js`; `tests/e2e/families.js` | Pair a real second phone |
| C7 | Ram's phone, "What are you doing?": Eating asks Breakfast, Lunch, Snack time or Dinner; Playing asks Pictures, Laptop or Puzzle; the family sees "Eating: Lunch" | `tests/e2e/v83.js` | Tap Eating, then Lunch |
| C8 | Ram's phone: Mic ("Tell with my voice") in "What are you doing?" and in each question; he sees what was heard; "Send to my family" shows as Ram says "..." | `tests/e2e/v83.js` | Speak on Ram's phone: words appear, family sees them |
| C4 | Ram's phone and caregivers never get the parents' own words | `tests/e2e/families.js` | |
| C5 | Caregivers: nothing off shift, only Ram's day on shift; end-of-shift summary | `tests/e2e/families.js`; `tests/api/api.js` | |
| C6 | Support desk: only listed people can open it | `tests/e2e/phases.js`; `tests/api/api.js` | |

## Learning and progress

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| G1 | What we're learning: real day, nights, hard moments, what helps; stays on the phone | `tests/e2e/v8.js`; `packages/core/test/learn.test.ts` | |
| G2 | "Change" moves a routine time; "Move to step 1" reorders the calm plan | `tests/e2e/v8.js` | |
| G3 | One "Learned this week" card at most on Home | `tests/e2e/v8.js` | |
| G4 | Month by month: six months, open another month | `tests/e2e/v8.js`; `packages/core/test/month.test.ts` | |
| G5 | Care Passport: suggests lines, keep a line, share as text | `tests/e2e/phases.js` | |

## The phone app itself

| # | Feature | Automatic check | Real phone |
|---|---|---|---|
| D1 | APK installs and stays open on Android 14 | `.github/scripts/launch-test.sh`; `tests/android/run.js` | Install the APK from the release |
| D2 | Version and build number shown at log-in and under More | (visual) | Check it matches the file name |
| D3 | Emulator helpers (wait for "isn't responding") | `tests/android/wait.yaml` | |

## Before each release, on a real phone (about 10 minutes)

Automatic tests cannot hear a microphone, see a lock screen or receive a real SMS. Before telling the
family a version is ready, do this once on a real Android phone:

1. **Uninstall SamalaCare first** (a fresh install, not an update), then install the new APK.
2. Open it: it asks for notifications, the microphone and the camera. Allow all three.
3. Log in. Tap Talk and speak a sentence with times, such as "He woke up at 11 p.m. in the night and at 2 a.m. and then slept till 8:30, he had breakfast at 9 a.m.": the words appear, and "What I heard" shows each part at its own time.
4. Ram tab > Photos & music: Camera takes a photo; Document adds a PDF.
5. SOS opens the calm plan. More > Lock screen shows the SOS card.
6. Turn on airplane mode, add a note (it says "waiting to send"), turn it off: it sends.
7. Write the result in the release note under "Real-phone check".
