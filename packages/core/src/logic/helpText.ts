// The words behind every ⓘ button. One place, so the same text can feed the in-app help,
// the help page and the user guide. "{ram}" is replaced with the child's name.

export interface HelpTopic {
  /** Shown as the heading of the help sheet. */
  title: string;
  /** One line: shown when you hover (web) and on the Ram tab tiles. */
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
      ["Set up {ram}'s phone", "Link {ram}'s own phone with a code, for his calm screen and stars."],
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
    short: "Name, age, what {ram} loves and what helps him.",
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
    about: "The usual order of {ram}'s day. His phone shows what is now and next, and gives a star when an activity is done.",
    steps: ['Tap an activity to change its time or name.', 'Tap "Add activity" for a new one.', 'Or type or say the whole day in one go at the bottom, then tap "Replace the day".'],
    buttons: [
      ['Add activity', 'Adds one activity at a time.'],
      ['★', 'This activity earns a star when done.'],
      ['Replace the day', 'Swaps the whole routine for what you typed.'],
    ],
  },
  calmPlan: {
    title: 'Calm plan',
    short: 'What helps {ram} when he is upset, step by step.',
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
    about: '{ram} gets stars for finished activities. Set what a number of stars earns him, in a day or in a week. Stars are never taken away.',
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
    about: "Add the places where {ram} should be, and when. If his phone leaves a place during those hours, the family gets a text.",
    steps: ['Turn on "Location from {ram}\'s phone" (needs a yes on his phone).', 'Tap "Add a safe place".', 'Name it, tap "Use where I am now" or paste a map location, choose the circle size and hours.', 'Tap "Save place".'],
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
    short: "Things {ram} likes, kept on his phone so they work offline.",
    about: "Add photos, videos and music for {ram}'s own space. They download to his phone and open with no internet.",
    buttons: [['Photo', 'Pick a photo from this phone.'], ['Video', 'Pick a video.'], ['Music', 'Pick a song or sound.'], ['Play / Stop', 'Try it here.']],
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
    about: "A short card shown on the lock screen of {ram}'s phone, and through a QR code for his bag. Keep it short. Only this card is ever shown to strangers.",
    steps: ['Fill in the three boxes.', 'Choose who they should call, in order.', 'Tap Save, then "Make the QR code" to print or stick it on his bag.'],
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
    about: "{ram}'s phone shows his own calm screen: now and next, stars, his space and the help card. Link it with a code.",
    steps: ['Install SamalaCare on his phone.', 'Tap "Show a code" here.', 'On his phone choose "Link this phone" and type the code.'],
  },
  ramConsent: {
    title: 'Ask {ram}',
    short: '{ram} says yes in his own way, with pictures.',
    about: 'Shows {ram} simple pictures and asks if he is OK with the family seeing his day and his location.',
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
  readPlan: { title: 'Calm plan', short: 'What helps {ram} when he is upset.', about: "The family's calm plan. Tap SOS to go through it step by step." },
  aboutRam: { title: 'About {ram}', short: 'Who {ram} is.', about: "What {ram} loves, what is hard, and what helps." },
} satisfies Record<string, HelpTopic>;

export type HelpKey = keyof typeof HELP;

/** The topic with the child's name filled in. */
export function helpFor(key: HelpKey, ram: string): HelpTopic {
  const t: HelpTopic = HELP[key];
  const f = (s: string) => s.split('{ram}').join(ram);
  return {
    title: f(t.title),
    short: f(t.short),
    about: f(t.about),
    steps: t.steps?.map(f),
    buttons: t.buttons?.map(([a, b]) => [f(a), f(b)] as [string, string]),
    note: t.note ? f(t.note) : undefined,
  };
}
