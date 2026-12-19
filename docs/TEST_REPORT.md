# SamalaCare test report, round 2: version 0.8.0

Date: 19 December 2026. Tested version: 0.8.0 (`main` at f48807d) plus one small fix.

| Part | How | Result |
|---|---|---|
| Upgrade | New API started on a database already at migration 006 with 142 people: it moved to 007 and kept everyone; PowerSync restarted with the new sync rules | pass |
| Server | `tests/api/api.js` (100 checks) and new `tests/api/places.js` (20 checks: place time slots and overlap, "We're out", trips, late trip after 15 min, Ram and strangers cannot start trips, decimal/broken slot data) | 100 of 100, 20 of 20 |
| Browser, phases 1 to 4 | `tests/e2e/phases.js` | 39 of 39 |
| 5 families | `tests/e2e/families.js` | 129 of 129 |
| New 0.8.0 screens | new `tests/e2e/v8.js`: place slots and overlap note, "We're out", "In the car now", 3 big photos shrunk to about 210 KB, What we're learning, Month by month, Change / Move to step 1 | 27 of 27 |
| Shared logic, types, web build | `npm test` 31 tests, `npm run typecheck`, `npm run web:build` | pass |
| Android and iPhone | JavaScript bundles built (910 and 911 modules); **not run on a device** | pass (build only) |
| Redesign walk-through | All 12 tiles on Ram's tab opened, no page errors; Home and Ram tab screenshots checked | pass |

## Found and NOT yet fixed (project team)

- **Microphone permission is missing on Android (found by the user on a phone; my first 0.8.0 round missed it because a JavaScript bundle build does not show the real permissions).** In `apps/mobile/app.json` the `expo-image-picker` plugin has `"microphonePermission": false`, which makes the build add `RECORD_AUDIO` with `tools:node="remove"`. Talk cannot ask for the microphone and SamalaCare is absent from the phone's Microphone list. Fix: delete that one line (confirmed: after deleting it the built manifest has `RECORD_AUDIO`). Check: `node tests/mobile/permissions.js` (34 checks; 5 fail until fixed). Covers microphone, location incl. background, notifications, network, photos/videos/music/documents pickers, camera (intentionally blocked), SMS (blocked) and the iPhone texts.

## Found and fixed

1. **Two different days' summaries looked like duplicates.** Home showed two "Summary from Lakshmi" cards with the same look but from different days. Yesterday's is now labelled "Yesterday". (`ParentHome.tsx`)

## Seen, not changed

Same list as the first round above (clock-trusting shift times, `link_token` in sync, cleartext traffic, revoked sessions, one second of "You"), plus: the "What we're learning" header counts suggestions but also lists "Leave" rows.

## Not testable here

Real phones: background location and geofence alerts, lock-screen SOS card, speech, on-device AI, SMS autofill, notifications; real SMS and email providers; Docker image builds.

---

# SamalaCare test report (phases 1 to 4)

Date: 12 to 13 December 2026. Tested version: 0.6.1 plus the fixes below.

## What was tested, and how

| Part | How | Result |
|---|---|---|
| Server (.NET API, Postgres, PowerSync, Caddy) | Brought up the full stack (Postgres 17, PowerSync, the API, Caddy). `tests/api/api.js`: 100 checks on sign-up, codes, PIN, sessions, upload permissions, pairing, help card, media, location, safe-place alerts and the support desk | 100 of 100 pass after fixes (92 before) |
| Browser app, phases 1 to 4 | Real Chromium against that stack. `tests/e2e/phases.js`: 33 checks (sign-up with PIN, setup conversation, SOS and its questions, offline note then log-out, PIN log-in, Ram's phone pairing, safe places, passport, help card and public QR page, support desk, privacy page) | 33 of 33 pass after fixes |
| 5 families, who sees what | The existing `tests/e2e/families.js` (129 checks) re-run on the fixed build | 129 of 129 pass |
| Shared logic | `npm test`: 18 tests before, 23 now (5 new for the parser bugs) | pass |
| Type checks, web build | `npm run typecheck`, `npm run web:build` | pass |
| Android and iPhone apps | JavaScript bundles built for both (`expo export`, 898 and 899 modules), type checks, review of app.json, the location code and both native AI modules (Kotlin, Swift) | pass, **but the apps were not run** (see limits) |

## Bugs found and fixed

1. **Log out threw away unsent notes (data loss).** Every "Log out of this device" button cleared the phone's local database, including notes written with no internet that had not reached the server. Now logging out first tries to send what is waiting; if it cannot (no internet) it asks "Not everything has been sent. Stay and send first / Log out anyway". Same for Ram's phone and caregivers. (`AppContext.tsx`, `connector.ts`; browser test checks it.)
2. **Five server requests ended as a 500 error instead of "not allowed".** Making Ram's pairing code, making the help-card link, uploading media and downloading media, when the person was signed in but not allowed (a stranger, or Ram asking for media not shared with him), crashed with an unhandled error. They now return a clear 403. (`Http.cs`)
3. **One bad change could block a phone's whole upload queue.** A decimal where a whole number belongs (for example a safe-place size of 200.7 m, or an age of 17.5) made the upload fail with a 500, so that phone retried forever and nothing after it was sent. Decimals are now rounded, and any other unreadable change is skipped and kept in `upload_rejected` (as the code's own comment already promised). (`UploadHandler.cs`)
4. **Pairing codes could be guessed.** The 6-digit code that signs a device in as Ram had no limit on wrong tries. Now 10 wrong tries per 15 minutes per address, then "Too many tries". (`AuthEndpoints.cs`)
5. **The documented routine example was read wrongly.** "…walk at 5 and sleeps at 10" lost the bedtime and made an item called "Walk at and sleeps at". Items joined by "and" are now split. (`parser.ts`)
6. **"School" became "Day centre", "bus" became "Car ride".** The parent's own word is now kept for school, class, bus, van and so on. (`parser.ts`)
7. **"Not upset" and "no meltdown" were saved as hard moments**, and "did not eat lunch" or "refused lunch" ticked the routine item and gave Ram a star. Negations are now understood. (`parser.ts`)
8. **"Loud noise is hard" showed as "Please avoid: Loud noise is hard"** on the SOS screen and in the passport; "Loud noise is hard, headphones help" put the hard part in "what helps". Now the thing alone is kept, and the sentence is split. (`parser.ts`)

Regression tests were added for 1 to 8 (unit tests in `packages/core/test/parser.test.ts`; `tests/api/api.js`; `tests/e2e/phases.js`).

## Seen, not changed (your call)

- For about one second after finishing setup, the home greeting says "You" and SOS shows the standard plan with "Ram" (the local copy is still filling in). It corrects itself. If SOS is opened in that second, the family's own plan is not shown yet.
- The server's help-card page limit counts every visit, so more than 20 views in 10 minutes from one address (for example a school's shared connection) are refused.
- A caregiver's note is accepted if its own timestamp falls inside their shift. The timestamp comes from the phone, so a wrong clock (or a person who edits it) can log notes outside the shift. Notes can be checked against the server time if you want this tighter.
- Sync rules send `help_card.link_token` (the secret in the QR link) to Ram's phone, caregivers and therapists as well as the family. It only opens the public card, but it is the one secret that makes the QR page work.
- `usesCleartextTraffic: true` in app.json lets the Android app use plain http. Fine for testing against a LAN server; consider false for the Play Store release.
- If a session is revoked on the server, the phone does not tell the person; it keeps showing the app and its uploads fail.
- Location sharing and the lock-screen card are Android only (iPhone shows no location option), as the screen says.

## Limits of this test (please read)

- **The Android and iPhone apps themselves were not launched.** This environment has no Android emulator or Xcode. What was checked for them is the shared screen code (which the browser app runs, so SOS, setup, passport, places, help card, Ram and caregiver screens were exercised there), the bundles building, and a read of the native code. Things that only a real phone can show were not tested: background location and geofence alerts, the lock-screen SOS card, speech recognition, the on-device AI model, SMS code auto-read, notification sounds, and phone-specific layout. The repository's Maestro phone test (`tests/android`, GitHub's `phone-test`) and a hand test on a real Android phone and iPhone are still needed for those.
- SMS and email were in demo mode (codes shown on screen); no real provider was called.
- The test server ran with Postgres, PowerSync and Caddy as containers and the API on the host, not through `docker compose` (Docker Hub rate-limited the image builds), so the compose file and Dockerfiles were not exercised here.
- Phase 2 media upload and caregiver shift behaviour were tested at the API level and by the 5-family test, not through every screen.

## How to repeat

```
# server stack with DEMO_CODES=true, DESK_USERS=+919999900001, OPERATOR_NAME="Test Operator", CONTACT_EMAIL=test@example.com
BASE=http://localhost node tests/api/api.js            # PAIR_THROTTLE=1 also tests the pairing limit (then restart the API)
BASE=http://localhost node tests/e2e/phases.js
BASE=http://localhost node tests/e2e/families.js
npm test && npm run typecheck
```
The API's rate limits are kept in memory: restart the API between runs of `api.js` and `phases.js`.
