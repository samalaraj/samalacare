# SamalaCare changes

Each Android build is named `SamalaCare-android-v<version>-build<number>.apk`. The version and
build number are also shown in the app: at the bottom of the log-in screen, and under **More**.
The browser version shows its version and the date and time it was built, in the same places.

## 0.8.4: each child's own name and pronouns, everywhere

- **No more "Ram" for other families.** Home ("Set up …'s phone", "Make …'s help card", "… asked for help"), the
  child's tab, every ⓘ help text, the Care Passport, weekly news, month by month, learning, places, photos, rewards,
  the phone permission texts and the SMS alerts now use each family's own child's name.
- **He, she or they.** The child's profile now keeps their pronouns. Setup takes them from "my son" / "my daughter"
  or asks once ("Should I say he, she or they?"). Parents can change it under the child's tab > Profile. Families who
  set up before 0.8.4 get a careful guess from what they wrote, otherwise "they" until they pick.
- **Setup's usual day** keeps only the activity: "So she wake up at 7 a.m." is now "Wake up".
- Talk understands the child's own name ("Chinmayee said 'park please'"), and the small AI is told the child's name
  instead of "their son".
- The help SMS now ends "Please check on <name>." instead of "Please check on him." (see the release note if your
  DLT template was registered with the old words).
- **Tests:** new `packages/core/test/child.test.ts`; `tests/e2e/families.js` checks all 5 families see their own
  child's name and pronoun on Home and their tab.

## 0.8.3: intro video, Ram's Mic and choices, permissions page, location on demand

- **Intro video for parents.** The first time SamalaCare opens on a phone, iPhone or in the browser, the 90-second
  welcome video plays before anything else, with a **Skip** button. It shows once per device; watch it again from
  the log-in screen ("Watch the 90-second intro") or under **More**. It closes by itself when it ends.
- The video is inside the phone app, so it plays with no internet. The browser app gets it from the server
  (`/intro.mp4`). Browsers that do not allow sound yet play it silently with a "Turn sound on" button; the words
  are on the video.
- Ram's own phone never plays it by itself, also after an update.
- **Ram's phone, "What are you doing?":** a big Mic ("Tell with my voice"): Ram says it, sees what was heard, and
  sends it to his family. **Eating** asks Breakfast, Lunch, Snack time or Dinner; **Playing** asks Pictures, Laptop or Puzzle.
- **"This phone's permissions"** page for parents (More), caregivers and Ram's phone: notifications, microphone,
  camera and location, each Allowed, Not asked yet or Turned off, with a button to allow or open Settings.
- **Location on demand.** Ram's phone no longer sends where it is every few minutes. It answers only when someone in
  the family taps **"Find Ram's phone now"** (at once if SamalaCare is open on it, otherwise within about 15
  minutes), and still tells the family if it leaves a safe place (Android watches the places itself).
- **Tests:** new `tests/e2e/intro.js`, `tests/e2e/v83.js` (browser), `tests/api/locate.js` (server) and
  `tests/android/intro.yaml` (fresh install on the emulator). The other browser tests start with the video already seen.
- This version also includes everything in 0.8.2 below (the Talk fix).

## 0.8.2: Talk saves what you said, correctly

The phone heard the words well, but the step that turns them into timeline entries got several things wrong. Fixed:

- **"a.m." and "p.m." with dots** were read as full stops: "9 p.m." became 9 AM and the words were cut ("Took his medicine p").
- **Speech without full stops** ("woke up at 6:30 brushed at 7 breakfast at 8") became one entry; now each part is its own entry.
- **Times written as numbers** by the speech service, like "830" or "8830", are read as 8:30.
- **Night wake-ups**: "11 p.m. in the night" said the next morning is placed last night, not tonight, and a second or third wake-up is
  kept as "Woke up in the night". The last one ("slept till 8:30") is the routine wake-up and gets the star.
- **Nothing is dropped on save.** If the same routine item was said twice, or was already done today, it used to vanish silently;
  now it is saved as a note.
- **Fewer fragments**: a time on its own ("At around 10 o'clock"), "so that's his schedule for the day" and similar are no longer
  entries, and "o'clock" is not left in the words.
- **Your own words** are kept for things that are not on the routine ("Played with his train set for one hour", not just "Play").
- **Tests:** new reader tests with Raj's own sentence, and a new browser test `tests/e2e/v82.js` that types it into Talk and checks
  what is heard, what reaches the server, and Home.

## 0.8.1: microphone, camera and documents

- **Talk works again on Android.** A setting for the photo picker was removing the microphone permission from the app, so
  Android asked to allow the microphone but SamalaCare was not in the list. The app now includes it again.
- **Asked once on first open.** Android cannot give permissions at install, so the first time the app opens it asks
  for notifications, the microphone and the camera. Location is still asked only when the family turns it on.
- **Camera** in Ram's space: take a photo now (made small like picked photos).
- **Documents of any type** in Ram's space: PDF, Word, Excel, text and more, several at once. Programs and web pages
  are refused. Documents stay with the family unless you tap "Show to Ram"; each item can be shown or hidden.
  "Open" hands it to another app on the phone, or downloads it in the browser.
- **Tests:** every Android build now fails if the microphone, camera, notifications or location permission is
  missing; the emulator check fails if the app does not ask for them on first open; the phone test checks they are declared.
- **Full feature checklist** (`docs/REGRESSION_CHECKLIST.md`): every feature that works today and the test that checks it.
  A new GitHub check, "Full feature checklist", runs every server and browser test against the whole server on every
  pull request and push, plus the phone permission test; it fails if anything breaks or if the checklist and release
  note were not updated. New tests for documents, the Camera button, programs being refused, and permissions on a
  fresh install (camera and notifications allowed, location not asked early, nothing asked twice). Release notes now
  live in `docs/releases/`.

## 0.8.0 test round

- New test `tests/mobile/permissions.js` builds the real Android manifest and checks microphone, location (also in the background), notifications, network and the iPhone permission texts. It currently FAILS: the microphone permission is stripped from the Android app (see test report). Fix is with the project team.
- Yesterday's caregiver and session summaries on Home are labelled "Yesterday". New tests: `tests/api/places.js`, `tests/e2e/v8.js`. See docs/TEST_REPORT.md.

## 0.8.0: photos, safe places and "What we're learning" (rounds 2 and 3, and the learning AI)

- **Many photos at once.** In Ram's space, "Photos" lets you pick as many as you like. Each one is made small
  before it is sent (longest side 1280 px, JPEG; about 150 KB for a normal photo), on the phone and in the
  browser, so Ram's phone does not fill up. Music can also be picked several at a time.
- **Safe places with several times.** A place can have as many times and days as you need, such as Home
  7 to 9 AM on school days and 4 PM to 7 AM every day. Times may overlap with another place: the overlap counts
  as travel time, so leaving one then is not an alert. The size is now a slider from 100 m to 1 km.
- **In the car now.** Pick where you are going (each place can keep its usual car time from Home). Leaving
  alerts pause until Ram's phone reaches the place, then the trip ends by itself. If it has not arrived
  15 minutes after it was due, the family gets a text and the support desk is told.
- **We're out.** A quick button on Home adds a short safe place around where you are now (a movie, an event),
  with a size from 100 m to 1 km and an end time. While it is on, it is the only place that counts. It ends by itself.
- **What we're learning** (a new tile on Ram's tab, and at most one card a day on Home). From the last 4 weeks
  of Ram's own notes, worked out on the phone or in the browser, never sent anywhere: when things really
  happen against his usual day, a nap that is not in his day, night waking, when hard moments happen and
  what starts them, and which calm step helps most. It only suggests; nothing changes until a parent taps yes,
  and then Ram's phone follows the new day. "Not now" hides a suggestion for a week.
- **Ram's phone:** in free time, the choice he picks most (music or photos) comes first. Counted on his phone only.
- Server: new database step `007_places_v2.sql` (runs by itself on start), a new sync table `trip` (the
  PowerSync sync rules changed, so restart PowerSync after deploying), and a minute-by-minute check for late trips.

## 0.7.0: new design (round 1 of the phase 2 changes)

- **"Blue and lavender" colours**, chosen by the family from three options: a soft periwinkle blue with lavender
  and mint. Low glare for sensitive eyes: no bright yellow, no pure black.
- **One solid bar at the top of every screen** with Back, the screen's name, ⓘ and SOS. Text no longer scrolls
  under the offline note.
- **ⓘ help everywhere**: on every screen, every card on Home (Ram's day, Today's notes, Needs you and each job in it),
  every tile on the Ram tab and every section in More, Care circle, Safe places, Help card and the rest.
  On the web, hovering shows one line; tapping opens a short guide with what to do and what each button does.
- **Ram's tab is a grid of tiles**: Profile, Timeline, Usual day, Calm plan, Care Passport, Safe places,
  Photos & music, Sessions, Help card and Rewards.
- **Ram's own phone**: Now and Next are always shown (after the last activity, Next shows tomorrow's first one).
  "Free time" (or "Rest time" at night) offers Music and Photos. His stars and the next reward are on his home
  screen with a calm progress bar. "My day" is always there.
- **Ram can say what he is doing at any time**, day or night: "Doing something else?" lists the activities of his
  day that are not done yet (in any order, still earning stars) and things like Woke up, Eating, Toilet, Going to
  sleep, In the car. The family sees these in Today's notes. *Needs the new server version.*
- **My space is sorted** into Photos, Music, Videos and Other, on Ram's phone and in the parent's list.
- **No more squashed buttons.** Rows of buttons wrap instead of breaking words, and text stops growing past a
  readable size when the phone's font size is set very large.

## Unreleased: test fixes (see docs/TEST_REPORT.md)

- **Logging out no longer loses notes** that had not been sent yet; it sends them first, or asks.
- **Server:** refused requests give a clear "not allowed" instead of an error; one unreadable change can't block a phone's upload queue; pairing codes can't be guessed by trying many.
- **Reading what you say:** "bus" and "school" keep your words; "walk at 5 and sleeps at 10" gives two items; "not upset" and "did not eat lunch" are no longer logged as a hard moment or a done routine item; "Loud noise is hard" shows as "Loud noise".

## 0.6.1 (12 December 2026): notes you can find, and a 5-family test

- **Today's notes on the home screen.** Every note you add with "Tell me about Ram's day" now shows
  straight away on the home screen under **Today's notes**, with the time and who added it. Before,
  the home screen showed only the latest status line, so a new note often seemed to disappear (it
  was only under Ram → Timeline).
- **"Waiting to send".** A note made with no internet shows "waiting to send" next to it until it
  has reached the server. **More → Sync** now also says how many changes on this phone are still
  waiting, or "Everything from this phone has been sent". Before, it only said whether this phone
  had received the latest changes, which read as "synced" even when your own notes had not gone yet.
- **Privacy fix.** Routine items ticked off from a note no longer carry a copy of the parent's own
  words to Ram's phone or the caregiver.
- **Adding a family member straight after setup.** It no longer fails silently while the circle is
  still getting ready; it says so and works a moment later.
- **Sending after the internet comes back.** If changes are still waiting about 40 seconds after
  the server can be reached again, the app opens a fresh connection so they send straight away.
  Before, a phone could keep a dead connection and show "Sending 3 changes…" for minutes.
- **Server address box.** Tapping it now selects the whole address, so typing a new one replaces
  it, and an address that isn't valid is refused instead of saved.
- **Tested with 5 families.** A repeatable test (tests/e2e/families.js) sets up 5 families, each
  with 2 or 3 family members, the person being cared for and in two families a caregiver, and checks
  notes online and offline, who sees what, and that no family ever receives another family's data.
  A new phone test on GitHub's Android emulator checks the same on the real app (phone-test).

## 0.6.0 (11 December 2026): phase 4, ready for the pilot

- **Calm plan changed on two phones with no internet.** Before, the last phone to reconnect quietly
  won. Now the first change stays in use, and a parent sees "Two versions of the calm plan" under
  Needs you, with both side by side, and taps "Keep this one".
- **Typing is never wiped.** The calm plan, "About Ram" and help card screens now open only once the
  saved text is in them, so a slow phone can't replace what you have started typing. Changes synced
  from another phone no longer clear "About Ram" while you are editing it.
- **Privacy and your data.** A plain-language privacy page at /privacy (needed for the Play Store),
  and a card under More saying who to write to for a copy of your data or to have it deleted. Set
  OPERATOR_NAME and CONTACT_EMAIL on the server.
- **iPhone.** The small on-phone AI now works on iPhones with about 6 GB of memory (iPhone 13 Pro,
  14, 15 and newer), with the same model file as Android. iPhone builds use Xcode 27, and a new
  automatic iPhone build check runs on every change.
- **Play Store file.** Once your own signing key is added to GitHub, each build also makes a
  `-playstore.aab` file to upload to Google Play internal testing.
- Tested: two phones editing offline; closing the app straight after a change with no internet (the
  change was kept and sent later); SOS opened with no internet (55 ms); signing in and syncing at
  2G speed (35 seconds for the first sync, about 1 second for each change after that).

## 0.5.0 (11 December 2026): phase 3, safe places and the passport

- **Safe places and leaving alerts.** Ram tab → Safe places. Turn on "Location from Ram's phone"
  (it asks first, and the yes is saved). Add places such as School or Home: tap "Use where I am
  now" while you are there, or paste a Google Maps link. Set the size (default 200 m) and, if you
  want, the hours and days Ram is expected there. If Ram's phone leaves a safe place in those
  hours, the family gets a text with a map link, and a red card shows at the top of the home screen.
  At most one alert per place every 30 minutes.
- **Where the phone is now.** The Safe places screen shows where Ram's phone was last seen, with a
  map link. The server keeps the location history for 30 days only, then deletes it.
- **Support desk.** A page at /desk for the people who answer alerts. Only mobile numbers listed in
  DESK_USERS on the server can sign in. It checks for new alerts every 10 seconds, chimes, shows the
  map and the family's numbers, and has "I'm on it" and "Close: all OK" with a note.
- **Care Passport.** Ram tab → Care Passport. Short lines for a doctor, school or new caregiver,
  made from your own entries (what helps when he is upset, what can upset him, what he loves, how
  he is doing in therapy). Each line shows the entries it came from. Keep, Change, or "Not right".
  "Share the passport" sends the kept lines.
- **Phone check.** More → This phone. Shows how well this phone can run the on-phone AI, and can
  send the phone's model and memory to the server to help plan the pilot (off unless you turn it on).
- Fixed: the Care Passport screen could freeze on opening (found in testing before release).

## 0.4.0 (11 December 2026): phase 2, carers and centres

- **Caregivers.** Care circle → "Add a caregiver or therapist" → Caregiver, with shift hours and
  days. The caregiver signs up with that mobile number and sees only: Ram's day (now, next, tap when
  done), Talk, SOS with the calm plan, the help card, "About Ram", and Ram's space. Ram's
  information comes to their phone 2 hours before the shift and leaves 1 hour after it ends; the
  server enforces this. Once it has arrived, a full shift works with no internet.
- **End-of-shift summary.** "End shift and send summary" makes a first draft from what the caregiver
  logged (done, stars, hard moments, notes). They can change it, add "for tomorrow", and send.
- **Family replies.** The summary shows on the parents' home screen with quick replies
  ("Thank you 🙏", "Noted 👍", "Please call me") or a typed one. The caregiver sees the reply.
- **Therapists and centres.** They see only the help card, the calm plan and their own sessions.
  "Add a session": type, goals with how each went (Not yet → On his own), what worked, what to try
  at home. Parents can add sessions too (Ram tab → Therapy and class sessions) and reply.
- **More than one reward.** Ram tab → Change the rewards. Each reward is for stars in a day or in a
  week. When Ram earns one, the parent's home screen shows it with a "Given ✓" button.
- **Ram's story questions.** After 3 PM Ram's phone asks up to three picture questions ("What did
  you do today?", "Who did you see?", "How was your day?"). "My day" turns his day and his answers
  into a short story in his own voice, read aloud if he likes.
- **My space.** Ram tab → Ram's space. Add photos, videos and music (up to 200 MB each). They are
  kept on Ram's phone, so they open with no internet.
- Server: needs a one-line nginx change for bigger uploads (see the update steps).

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
