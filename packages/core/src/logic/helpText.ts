// The words behind every ⓘ button. One place, so the same text can feed the in-app help,
// the help page and the user guide. "{ram}" is the child's name; {he} {him} {his} {He} {His} {is} {has} {s}
// are the child's own pronouns (see logic/child.ts). Never write "Ram", "he" or "his" for the child here.
import { ChildWords, childWords, fill } from './child';

export interface HelpTopic {
  /** Shown as the heading of the help sheet. */
  title: string;
  /** One line: shown when you hover (web) and on the child tab tiles. */
  short: string;
  /** What this screen or feature is for. */
  about: string;
  /** What to do, in order. */
  steps?: string[];
  /** Each button on the screen and what it does. */
  buttons?: Array<[string, string]>;
  /** Anything worth knowing (privacy, offline, safety). */
  note?: string;
}

export const HELP = {
  home: {
    title: 'Home',
    short: "Today at a glance, and the things that need you.",
    about: "Your starting point. It shows how {ram}'s day is going, the notes everyone added today, and a short list of things that need you.",
    steps: [
      'Tap "Tell me about {ram}\'s day" and say or type what happened. The app turns it into notes for everyone.',
      'Look at "Needs you" and tap a card to deal with it.',
      'Tap "See earlier days" to look back.',
    ],
    buttons: [
      ["Tell me about {ram}'s day", 'Speak or type a note. Works with no internet; it sends later by itself.'],
      ['SOS', "Opens {ram}'s calm plan, one step at a time, and tells the family."],
      ['Needs you cards', 'Each card is one small job, like setting up a phone or a help card.'],
    ],
    note: 'Notes you add offline show "waiting to send" and go out as soon as the phone is back online.',
  },
  ram: {
    title: "{ram}'s tab",
    short: "Everything about {ram}, as tiles. Tap a tile to open it.",
    about: "All of {ram}'s information in one place: profile, usual day, calm plan, passport, safe places, photos, sessions, help card and rewards.",
    steps: ['Tap any tile to open that feature.', 'Tap the ⓘ on a tile to read what it does before opening it.'],
  },
  circle: {
    title: 'Care circle',
    short: 'The people who look after {ram}, and what each can see.',
    about: 'Everyone in the circle has their own sign-in. Family see everything. Caregivers see {ram}\'s day only around their shift. Therapists and centres see only the help card, the calm plan and their own sessions.',
    steps: ['Tap a person to change their name, shift hours or SOS alerts.', 'Use the buttons below to add someone new or set up {ram}\'s phone.'],
    buttons: [
      ['Add family member', 'Invite a parent or relative. They get a text with a code.'],
      ['Add a caregiver or therapist', 'Invite someone who helps. You choose their shift hours.'],
      ["Set up {ram}'s phone", "Link {ram}'s own phone with a code, for {his} calm screen and stars."],
      ['SOS alerts switch', 'Whether this person gets a text when SOS is opened.'],
    ],
  },
  more: {
    title: 'More',
    short: 'Your sign-in, voice, phone checks and privacy.',
    about: 'Settings for you and this device: your number, backup email, PIN, voice, the small on-phone AI and privacy.',
    buttons: [
      ['Add a backup email', 'A second way to log in if you lose your number.'],
      ['Change my mobile number', 'Moves your account to a new number. Your ID never changes.'],
      ['Make a PIN', 'Log in quickly on this device without waiting for a code.'],
      ['Log out of this device', 'Signs out here. Notes not yet sent are kept and sent first.'],
      ['Read questions aloud', 'The app speaks its questions to you.'],
    ],
  },
  profile: {
    title: 'Profile',
    short: "Name, age, what {ram} loves and what helps {him}.",
    about: "Who {ram} is, in a few words. Caregivers, the help card and the passport all use this.",
    steps: ['Change any box.', 'Tap Save. Every phone in the circle gets the change.'],
    buttons: [['Save', 'Saves for every phone in the circle.']],
  },
  timeline: {
    title: 'Timeline',
    short: 'Everything logged about {ram}, newest first.',
    about: 'Every note, finished activity, session and SOS, by day. Red lines are hard moments.',
    note: '"Waiting to send" means it is saved on this phone and goes out when you are back online.',
  },
  routine: {
    title: 'Usual day',
    short: "{ram}'s daily routine, with times and stars.",
    about: "The usual order of {ram}'s day. {His} phone shows what is now and next, and gives a star when an activity is done.",
    steps: ['Tap an activity to change its time or name.', 'Tap "Add activity" for a new one.', 'Or type or say the whole day in one go at the bottom, then tap "Replace the day".'],
    buttons: [
      ['Add activity', 'Adds one activity at a time.'],
      ['★', 'This activity earns a star when done.'],
      ['Replace the day', 'Swaps the whole routine for what you typed.'],
    ],
  },
  calmPlan: {
    title: 'Calm plan',
    short: 'What helps {ram} when {he} {is} upset, step by step.',
    about: "Your family's own know-how, in your words. It opens step by step when anyone taps SOS, on every phone, even with no internet.",
    steps: ['Write the early signs you notice.', 'Add the steps that help, in order. Use ↑ ↓ to move a step and ✕ to remove it.', 'Tap "Save for every phone".'],
    buttons: [
      ['Add a step', 'Adds one more thing that helps.'],
      ['↑ ↓', 'Moves a step up or down.'],
      ['✕', 'Removes a step.'],
      ['Save for every phone', 'Sends the new plan to everyone in the circle.'],
    ],
    note: 'It is not medical advice.',
  },
  rewards: {
    title: 'Stars and rewards',
    short: 'Rewards {ram} earns with stars.',
    about: '{ram} gets stars for finished activities. Set what a number of stars earns {him}, in a day or in a week. Stars are never taken away.',
    buttons: [['Add a reward', 'Name the reward and how many stars it needs.'], ['Done', 'Go back.']],
  },
  passport: {
    title: 'Care Passport',
    short: 'Short lines about {ram} for a doctor, school or new caregiver.',
    about: 'The app suggests short lines from your own notes and sessions. You choose which ones stay. Share it when someone new needs to know {ram} quickly.',
    steps: ['Read each new line at the bottom.', 'Tap Keep if it is right, Change to fix the words, or Not right to drop it.', 'Tap "Share the passport" to send it by WhatsApp or email.'],
    buttons: [
      ['Keep', 'Adds the line to the passport.'],
      ['Change', 'Lets you fix the words first.'],
      ['Not right', 'Drops the line. It will not come back.'],
      ['From N entries ▼', 'Shows the notes the line came from.'],
      ['Share the passport', 'Sends the kept lines as text.'],
    ],
    note: "The family's own know-how. It is not medical advice.",
  },
  places: {
    title: 'Safe places',
    short: "Home, school or centre. A text if {ram}'s phone leaves one.",
    about: "Add the places where {ram} should be, and when. If {his} phone leaves a place during those hours, the family gets a text.",
    steps: ['Turn on "Location from {ram}\'s phone" (needs a yes on {his} phone).', 'Tap "Add a safe place".', 'Name it, tap "Use where I am now" or paste a map location, choose the circle size and hours.', 'Tap "Save place".'],
    buttons: [
      ['Add a safe place', 'Opens a new place.'],
      ['Use where I am now', "Takes this phone's location."],
      ['Open in Maps', 'Shows the place on a map.'],
      ['Remove this place', 'Stops watching this place.'],
    ],
    note: 'If the phone has no data, it tells the family as soon as it is back online.',
  },
  media: {
    title: 'Photos, videos and music',
    short: "Things {ram} likes, kept on {his} phone so they work offline.",
    about: "Add photos, videos and music for {ram}'s own space. They download to {his} phone and open with no internet.",
    buttons: [['Photos', 'Pick as many photos as you like at once. Each is made small (about 150 KB) before it is sent, so {his} phone does not fill up.'], ['Camera', 'Take a photo now. It is made small too.'], ['Video', 'Pick a video.'], ['Music', 'Pick one or more songs or sounds.'], ['Document', 'Pick any documents: PDF, Word, Excel, text and more (not programs). They stay with the family unless you tap "Show to {ram}".'], ['Show to / Hide from', 'Choose whether it goes to {ram}\'s phone.'], ['Play / Stop', 'Try it here.']],
  },
  sessions: {
    title: 'Therapy and class sessions',
    short: 'Notes from each therapy or class session.',
    about: 'Record what was worked on, what went well and what to try at home. Therapists you add to the circle can add their own.',
    buttons: [['Add a session', 'Opens a short form for one session.']],
  },
  session: {
    title: 'Session',
    short: 'One therapy or class session.',
    about: 'Pick the goals worked on, say how each went, and write what to try at home.',
    buttons: [['Add another goal', 'Adds one more goal.'], ['Save session', 'Saves it for the family.']],
  },
  helpCard: {
    title: 'Help card for strangers',
    short: "What a stranger should know if {ram} is upset or alone.",
    about: "A short card shown on the lock screen of {ram}'s phone, and through a QR code for {his} bag. Keep it short. Only this card is ever shown to strangers.",
    steps: ['Fill in the three boxes.', 'Choose who they should call, in order.', 'Tap Save, then "Make the QR code" to print or stick it on {his} bag.'],
    buttons: [
      ['Save', 'Saves the card for every phone.'],
      ['Make the QR code', 'Makes a code that opens this card in any phone camera.'],
      ['Make a new QR code', 'Stops the old code working, for example if a bag was lost.'],
      ['Show the card and QR code', 'Shows it full screen.'],
    ],
  },
  showHelp: {
    title: 'Help card',
    short: 'Show this to someone helping {ram}.',
    about: 'Hand the phone to the person helping. They can read the card and call the family.',
  },
  addFamily: {
    title: 'Add someone',
    short: 'Invite a person to the care circle.',
    about: 'Enter their mobile number and choose their role. They get a text to join.',
    buttons: [['Family / Caregiver / Therapist', 'What they can see.'], ['Shift starts / ends', 'For caregivers: when they see the day.']],
  },
  ramPhone: {
    title: "{ram}'s phone",
    short: "Link {ram}'s own phone.",
    about: "{ram}'s phone shows {his} own calm screen: now and next, stars, {his} space and the help card. Link it with a code.",
    steps: ['Install SamalaCare on {his} phone.', 'Tap "Show a code" here.', 'On {his} phone choose "Link this phone" and type the code.'],
  },
  ramConsent: {
    title: 'Ask {ram}',
    short: '{ram} says yes in {his} own way, with pictures.',
    about: 'Shows {ram} simple pictures and asks if {he} {is} OK with the family seeing {his} day and {his} location.',
  },
  pin: { title: 'PIN', short: 'Quick log-in on this device.', about: 'A PIN lets you log in here without waiting for a code.' },
  editMember: {
    title: 'Person',
    short: "Change this person's details.",
    about: 'Change their name, role, shift hours and SOS alerts, or remove them from the circle.',
  },
  changeMobile: { title: 'Change my number', short: 'Move to a new mobile number.', about: 'We send a code to the new number. Your ID and everything in the circle stay the same.' },
  caregiver: {
    title: 'Your shift',
    short: "{ram}'s day during your shift.",
    about: "You see {ram}'s day only around your shift. Mark activities done, add notes, and send a summary to the family at the end.",
    buttons: [
      ["Tell me about {ram}'s day", 'Speak or type a note.'],
      ['Open SOS', 'Opens the calm plan step by step.'],
      ['End shift and send summary', 'Sends the family a short summary.'],
    ],
  },
  summary: { title: 'Summary', short: 'What happened in your shift.', about: 'Check the summary, add anything for tomorrow, then send it to the family.' },
  readPlan: { title: 'Calm plan', short: 'What helps {ram} when {he} {is} upset.', about: "The family's calm plan. Tap SOS to go through it step by step." },
  aboutRam: { title: 'About {ram}', short: 'Who {ram} is.', about: "What {ram} loves, what is hard, and what helps." },
  ramDay: { title: "{ram}'s day", short: 'The latest about {ram}, and {his} stars today.', about: "Shows the newest note about {ram}, when it was added and by whom, and how many stars {he} {has} earned today. It updates by itself when anyone in the circle adds something." },
  todaysNotes: { title: "Today's notes", short: 'Every note added today, newest first.', about: 'Each note shows the time and who added it. "Waiting to send" means it is saved on this phone and goes out when you are back online.', buttons: [['See earlier days', "Opens {ram}'s full timeline."]] },
  needsYou: { title: 'Needs you', short: 'Small jobs waiting for you.', about: 'A short list of things that make SamalaCare work better for {ram}. Tap a card to do it. A card goes away once it is done.' },
  todayList: { title: 'Today', short: "{ram}'s routine for today. Tap to mark done.", about: "Today's activities from the usual day. Tap one to mark it done; {ram} gets a star if it earns one.", buttons: [['○ / ✓', 'Not done yet / done.']] },
  weekNews: { title: 'Good news this week', short: 'Kind counts from this week.', about: 'A few plain lines about what went well this week, from your own notes. Counted over the last 7 days and compared with the week before. Shown on Home and on the {ram} tab.' },
  waiting: { title: 'Waiting to send', short: 'Notes saved here, not sent yet.', about: 'These are safe on this phone. They send by themselves as soon as there is internet.' },
  ramSays: { title: '{ram} says', short: "{ram}'s own answer, from {his} phone.", about: "{ram} answered a picture question on {his} own phone. This is {his} side of the story." },
  fromCircle: { title: 'From the circle', short: 'Summaries and sessions from helpers.', about: 'Shift summaries from caregivers and session notes from therapists in the last two days. You can reply.' },
  earned: { title: 'Reward earned', short: '{ram} has enough stars for a reward.', about: 'Give {ram} the reward, then tap "Given ✓" so {his} phone shows it as given.' },
  needBackup: { title: 'Backup email', short: 'A second way to log in.', about: 'If you lose or change your phone number, the backup email lets you get back in. We only use it for log-in codes.' },
  needFamily: { title: 'Add family', short: 'Invite another parent or relative.', about: 'Family members see everything and get SOS alerts if you turn them on. They get a text with a code to join.' },
  signIn: { title: 'Your sign-in', short: 'Your number, email, ID and PIN.', about: 'Your Person ID never changes, even if your number does. The record belongs to this ID.' },
  voice: { title: 'Voice', short: 'Spoken questions.', about: 'When on, the app reads its questions aloud while you talk to it.' },
  lockScreen: { title: 'Lock screen', short: 'SOS card on your lock screen.', about: 'Shows a small SOS card on your lock screen, so you can open the calm plan in one tap.' },
  sync: { title: 'Sync', short: 'Whether this device is up to date.', about: 'Shows when this device last synced and how many changes are still waiting to send.' },
  appAbout: { title: 'About', short: 'Version and build.', about: 'The app version and build number. Tell us these if something goes wrong.' },
  smallAi: { title: 'Small AI', short: 'Understands what you say, on this device.', about: 'A small AI that runs on this device, with no internet, to understand your notes better. Download it once on Wi-Fi.' },
  thisPhone: { title: 'This phone', short: 'Can this phone run everything?', about: 'Checks memory and Android version, and says which parts of SamalaCare this phone can run well.' },
  privacy: { title: 'Privacy and your data', short: 'What we keep and why.', about: "Read what SamalaCare keeps, who can see it, and how to get or delete your family's data." },
  fromFamily: { title: 'From the family', short: 'Messages for you from the family.', about: "Notes the family left for your shift. Read them before you start." },
  cgToday: { title: 'Today', short: "{ram}'s routine. Tap when done.", about: 'Tap an activity when it is done. {ram} gets {his} star and the family sees it.' },
  placeWhere: { title: 'Where is it?', short: "The place's location.", about: 'Tap "Use where I am now" when you are at the place, or paste a location from Google Maps.' },
  placeSize: { title: 'How big?', short: 'The circle around the place.', about: 'How far {ram} can go before the family is told. Bigger circles mean fewer false alarms; smaller ones tell you sooner.' },
  placeHours: { title: 'When should {he} be here?', short: 'One or more times and days for this place.', about: 'Alerts only happen in these times. Add as many as you need, such as 7 to 9 am on school days and 4 pm to 7 am every day for Home. Times may overlap with another place: the overlap counts as travel time, so leaving one then is not an alert. With no times, the place is watched all day.', buttons: [['Add another time', 'Adds one more time and days.'], ['Remove this time', 'Takes that time away.']] },
  driveTime: { title: 'Time by car', short: 'How long the drive usually takes.', about: 'Used to fill in "In the car now". The trip is due this long after you start, plus 10 minutes spare.' },
  trip: { title: 'In the car now', short: 'Pauses leaving alerts while you drive.', about: 'Start a trip when {ram} is in the car with you, for example from Home to the therapy centre. Leaving a safe place is not an alert while it is on. It ends by itself when {his} phone reaches the place. If {his} phone has not arrived 15 minutes after it was due, the family gets a text.', buttons: [["We've arrived", 'Ends the trip now.'], ['End trip', 'Ends the trip without arriving, for example if plans changed.']] },
  outNow: { title: "We're out", short: 'A safe place for now, such as a movie or an event.', about: 'Adds a short safe place around where you are now, with a size you pick (100 m to 1 km) and an end time. If {ram}\'s phone leaves it before then, the family is told. While it is on, it is the only place that counts. It ends by itself.', buttons: [["We're done, end it", 'Ends it now.']] },
  learning: { title: "What we're learning", short: "Patterns in {ram}'s own notes, worked out on this phone.", about: "SamalaCare looks at the last 4 weeks of notes about {ram} only (not other children): when things really happen, night waking, when hard moments happen and which calm step helps most. It is done on this phone; nothing is sent anywhere. It only suggests. Nothing changes until you tap yes, and then {ram}'s phone follows the change.", buttons: [['Change', "Moves that activity in {his} usual day to the time it really happens."], ['Add', 'Adds the nap to {his} day on those days.'], ['Move to step 1', 'Puts that step first in the calm plan.'], ['Not now', 'Hides the suggestion for a week.']] },
  learnCard: { title: 'Learned this week', short: "One thing learned from {ram}'s notes.", about: "At most one suggestion a day, from the last 4 weeks of notes, worked out on this phone. Tap yes to change {his} usual day or calm plan; {his} phone follows it. \"Not now\" hides it for a week. See everything under the {ram} tab, What we're learning.", buttons: [['Change / Add / Move', 'Makes the change.'], ['Not now', 'Hides it for a week.']] },
  realDay: { title: '{His} real day', short: 'When things really happen, against {his} usual day.', about: 'From the times activities were marked done. "Varies" means the times spread out a lot, so no change is suggested. A change is only suggested when it is steady: most days within about 25 minutes.' },
  nights: { title: 'Nights', short: 'Night waking this week.', about: 'Counts "Woke up" taps from {ram}\'s phone or yours between 10 PM and 5 AM. Tap "I am doing something", then "Woke up", any time of night.' },
  hardWhen: { title: 'When hard moments happen', short: 'The 2-hour window with the most hard moments.', about: 'From the last 10 hard moments and SOS (an SOS a few minutes after a hard moment counts once), and what was noted as starting them.' },
  helpsMost: { title: 'What helps most', short: 'The calm step that helped most often.', about: 'From the steps marked "helped" when SOS was closed. Moving the best one to step 1 means it is tried first next time.' },
  outUntil: { title: 'For how long?', short: 'When this place ends by itself.', about: 'After this time, leaving is not an alert any more.' },
  callOrder: { title: 'Who should they call?', short: 'People a stranger should call, in order.', about: 'Tap people in the order they should be called. The card shows their numbers.' },
  qrCode: { title: 'QR code', short: 'Opens the help card in any phone camera.', about: 'Print it or stick it on a bag. Anyone who scans it sees only the help card, nothing else.' },
  calmSteps: { title: 'What helps, in order', short: 'The steps of the calm plan.', about: 'SOS shows these one at a time. Put the most helpful first.' },
  sessionGoals: { title: 'Goals', short: 'What was worked on.', about: 'Pick the goals from this session and say how each went.' },
  passportNew: { title: 'New lines', short: 'Suggestions from your notes.', about: 'Keep, change or drop each one. Kept lines go into the passport.' },
  progress: { title: 'Month by month', short: "How {ram}'s months are going, compared with the month before.", about: "Counts from your own entries for each of the last 6 months: calm days, stars, hard moments, how fast {he} {is} calm again after SOS, night wakings and sessions. Tap a month to see it. Nothing is sent anywhere; it is counted on this device.", buttons: [['Month chips', 'Pick which month to look at.']], note: 'It is not medical advice.' },
  monthWorking: { title: "What's working", short: 'Things that went better this month.', about: 'Plain lines from your entries: what helped most in a hard moment, goals moving forward, fewer hard moments or night wakings.' },
  monthNotYet: { title: 'Still hard', short: 'Patterns worth watching.', about: 'When hard moments tend to happen, what most often starts them, and anything that went up compared with last month.' },
  cues: { title: 'Gentle reminders', short: 'One chime when you are up, one at midday.', about: "A soft chime each morning (a little after {ram}'s wake-up time) and a midday catch-up, so noting {his} day becomes an easy habit. Never more than two a day, never at night, and the morning one is skipped if you already added a note.", buttons: [['Switch', 'Turn the two daily reminders on or off on this phone.']] },
} satisfies Record<string, HelpTopic>;

export type HelpKey = keyof typeof HELP;

/** The topic with the child's name filled in. */
export function helpFor(key: HelpKey, child: ChildWords | string): HelpTopic {
  const t: HelpTopic = HELP[key];
  const c = typeof child === 'string' ? childWords(child) : child;
  const f = (s: string) => fill(s, c);
  return {
    title: f(t.title),
    short: f(t.short),
    about: f(t.about),
    steps: t.steps?.map(f),
    buttons: t.buttons?.map(([a, b]) => [f(a), f(b)] as [string, string]),
    note: t.note ? f(t.note) : undefined,
  };
}
