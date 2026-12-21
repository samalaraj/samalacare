# Full feature checklist: server and browser

All passed: 449 of 449 checks passed in 11 test files.

| Result | Test | Covers | Checks | Minutes |
|---|---|---|---|---|
| PASS | `tests/api/api.js` | Server: sign-in, PIN, permissions, pairing, help card, media, location, safe-place alerts, desk | 101 passed | 0.2 |
| PASS | `tests/api/places.js` | Server: safe places with time slots, "We're out", car trips and late alerts | 20 passed | 0.9 |
| PASS | `tests/api/locate.js` | Server: location on demand ("Find Ram's phone now"): only the family asks, the phone answers once, old questions dropped | 15 passed | 0.0 |
| PASS | `tests/api/media.js` | Server: documents (family only until shown), programs refused, who may download | 27 passed | 0.0 |
| PASS | `tests/e2e/phases.js` | Browser: sign-up, setup, Talk, SOS, offline notes and log-out, PIN, Ram's phone, places, passport, help card, desk, privacy | 39 passed | 0.5 |
| PASS | `tests/e2e/families.js` | Browser: 5 families, who sees what, offline sync, caregivers on and off shift, two versions | 144 passed | 3.8 |
| PASS | `tests/e2e/v8.js` | Browser: place slots, "We're out", car trips, many photos, learning page, month by month | 27 passed | 0.9 |
| PASS | `tests/e2e/intro.js` | Browser: intro video on first open, Skip, not again, watch again from log-in and More, never on Ram's phone | 22 passed | 0.5 |
| PASS | `tests/e2e/v81.js` | Browser: Camera and Document buttons, documents family only, Show/Hide to Ram, programs refused, Open | 15 passed | 0.5 |
| PASS | `tests/e2e/v83.js` | Browser: Ram's Mic, Eating and Playing questions, permissions page, "Find Ram's phone now" (no trail) | 28 passed | 0.5 |
| PASS | `tests/e2e/v82.js` | Browser: Talk carries what was heard forward correctly (night wake-ups, a.m./p.m., "8830", nothing dropped on save) | 11 passed | 0.3 |

