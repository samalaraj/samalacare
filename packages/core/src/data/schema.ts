import { column, Schema, Table } from '@powersync/common';

// The local copy on each phone or browser. Mirrors server/db/001_initial.sql
// (server-only tables such as sign-in methods are not here). PowerSync adds the "id" column.

const person = new Table({
  person_code: column.text,
  display_name: column.text,
  kind: column.text,
  backup_email: column.text,
  backup_skipped_at: column.text,
  created_at: column.text,
});

const circle = new Table({
  name: column.text,
  ram_person_id: column.text,
  created_by: column.text,
  created_at: column.text,
});

const membership = new Table(
  {
    circle_id: column.text,
    person_id: column.text,
    role: column.text,
    display_name: column.text,
    relation: column.text,
    phone: column.text,
    invite_phone: column.text,
    alerts_on: column.integer,
    status: column.text,
    shift_start: column.text,
    shift_end: column.text,
    shift_days: column.text,
    on_shift: column.integer,
    created_at: column.text,
  },
  { indexes: { circle: ['circle_id'], person: ['person_id'] } },
);

const consent = new Table({
  circle_id: column.text,
  person_id: column.text,
  kind: column.text,
  answer: column.text,
  text_version: column.text,
  created_at: column.text,
});

const ram_profile = new Table({
  circle_id: column.text,
  name: column.text,
  /** "he", "she" or "they" (0.8.4). Empty on older profiles: the app guesses from `about`. */
  pronoun: column.text,
  age: column.integer,
  about: column.text,
  loves: column.text,
  hard: column.text,
  helps: column.text,
  chimes: column.integer,
  location_on: column.integer,
  /** When someone in the family last tapped "Find <child>'s phone now" (set by the server). */
  location_ask_at: column.text,
  version: column.integer,
  updated_by: column.text,
  updated_at: column.text,
});

/** Ram's help card: the only part a stranger may see (lock screen, QR page). */
const help_card = new Table({
  circle_id: column.text,
  know: column.text,
  helps: column.text,
  avoid: column.text,
  contacts: column.text,
  on_lock: column.integer,
  link_token: column.text,
  version: column.integer,
  updated_by: column.text,
  updated_at: column.text,
});

/** Photos, videos and music for Ram's "My space". Files are downloaded to each device for offline use. */
const media = new Table(
  {
    circle_id: column.text,
    kind: column.text,
    title: column.text,
    content_type: column.text,
    bytes: column.integer,
    for_ram: column.integer,
    removed: column.integer,
    created_by: column.text,
    created_at: column.text,
  },
  { indexes: { circle: ['circle_id'] } },
);

/** Safe places (home, school, centre). */
const place = new Table(
  {
    circle_id: column.text,
    name: column.text,
    lat: column.real,
    lng: column.real,
    radius_m: column.integer,
    hours_from: column.text,
    hours_to: column.text,
    days: column.text,
    active: column.integer,
    created_at: column.text,
    /** JSON list of time slots: [{ from: "07:00", to: "09:00", days: "mon,tue" }] */
    slots: column.text,
    /** place = usual place; out = a short "We're out" place that ends by itself */
    kind: column.text,
    until: column.text,
    drive_min: column.integer,
  },
  { indexes: { circle: ['circle_id'] } },
);

/** "In the car now": while a trip is on, leaving a place is not an alert (family only). */
const trip = new Table(
  {
    circle_id: column.text,
    to_place_id: column.text,
    to_name: column.text,
    started_at: column.text,
    due_at: column.text,
    status: column.text,
    ended_at: column.text,
    by_name: column.text,
    created_at: column.text,
  },
  { indexes: { circle: ['circle_id'] } },
);

/** Where Ram's phone was last seen (family only). */
const last_location = new Table({
  circle_id: column.text,
  lat: column.real,
  lng: column.real,
  accuracy_m: column.integer,
  place_name: column.text,
  at: column.text,
});

/** Care Passport lines, each with the entries it was built from. */
const passport_line = new Table(
  {
    circle_id: column.text,
    section: column.text,
    text: column.text,
    sources: column.text,
    status: column.text,
    rule_key: column.text,
    updated_at: column.text,
  },
  { indexes: { circle: ['circle_id'] } },
);

const routine_item = new Table(
  {
    circle_id: column.text,
    time_hm: column.text,
    label: column.text,
    icon: column.text,
    earns_star: column.integer,
    days: column.text,
    active: column.integer,
    version: column.integer,
    updated_at: column.text,
  },
  { indexes: { circle: ['circle_id'] } },
);

const calm_plan = new Table({
  circle_id: column.text,
  early_signs: column.text,
  steps: column.text,
  avoid: column.text,
  call_after_min: column.integer,
  version: column.integer,
  updated_by: column.text,
  updated_at: column.text,
  // Phone only: the version an edit started from, so the server can spot two offline edits.
  edit_base: column.text,
});

const reward = new Table({
  circle_id: column.text,
  name: column.text,
  icon: column.text,
  stars: column.integer,
  daily: column.integer,
  active: column.integer,
  created_at: column.text,
});

const event = new Table(
  {
    circle_id: column.text,
    kind: column.text,
    at: column.text,
    by_person_id: column.text,
    by_name: column.text,
    by_role: column.text,
    text: column.text,
    data: column.text,
    ram_visible: column.integer,
    ref_id: column.text,
    to_person_id: column.text,
    created_at: column.text,
  },
  { indexes: { circle_at: ['circle_id', 'at'] } },
);

export const AppSchema = new Schema({
  person,
  circle,
  membership,
  consent,
  ram_profile,
  routine_item,
  calm_plan,
  reward,
  help_card,
  media,
  place,
  trip,
  last_location,
  passport_line,
  event,
});

export type Database = (typeof AppSchema)['types'];
export type PersonRow = Database['person'];
export type CircleRow = Database['circle'];
export type MembershipRow = Database['membership'];
export type RamProfileRow = Database['ram_profile'];
export type RoutineItemRow = Database['routine_item'];
export type CalmPlanRow = Database['calm_plan'];
export type RewardRow = Database['reward'];
export type HelpCardRow = Database['help_card'];
export type MediaRow = Database['media'];
export type EventRow = Database['event'];
