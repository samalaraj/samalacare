-- SamalaCare phase 1 schema.
-- Tables marked "synced" are copied to phones and browsers by PowerSync.
-- Every synced table has a text primary key called "id" (a UUID made on the device),
-- because PowerSync and offline writes need ids that can be created without the server.

-- ---------- People and sign-in (server side) ----------

-- synced (each person only gets their own row)
CREATE TABLE person (
  id              text PRIMARY KEY,
  person_code     text NOT NULL UNIQUE,          -- permanent Person ID shown to the user, e.g. SC-7F3K-2Q9M
  display_name    text,
  kind            text NOT NULL DEFAULT 'adult', -- adult | ram
  backup_email    text,                          -- masked copy for display; the real value is in sign_in_method
  backup_skipped_at timestamptz,                 -- when they tapped "Skip for now" (reminder after 7 days)
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- server only: the ways a person can sign in. Changing these never touches Ram's record.
CREATE TABLE sign_in_method (
  id            text PRIMARY KEY,
  person_id     text NOT NULL REFERENCES person(id),
  kind          text NOT NULL,                   -- mobile | email
  value         text NOT NULL,                   -- normalised: +919876543210 or name@example.com
  is_backup     boolean NOT NULL DEFAULT false,
  verified_at   timestamptz NOT NULL DEFAULT now(),
  removed_at    timestamptz
);
CREATE UNIQUE INDEX sign_in_method_active ON sign_in_method(kind, value) WHERE removed_at IS NULL;

-- server only: one-time codes (only a hash of the code is stored)
CREATE TABLE otp_challenge (
  id           text PRIMARY KEY,
  kind         text NOT NULL,
  value        text NOT NULL,
  purpose      text NOT NULL,                    -- sign_in | backup_email
  person_id    text,
  code_hash    text NOT NULL,
  attempts     int  NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_challenge_value ON otp_challenge(kind, value, created_at DESC);

-- server only: long-lived device sessions (only a hash of the token is stored)
CREATE TABLE app_session (
  id           text PRIMARY KEY,
  person_id    text NOT NULL REFERENCES person(id),
  token_hash   text NOT NULL UNIQUE,
  device_label text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz
);

-- server only: short codes a parent makes to set up Ram's phone
CREATE TABLE pairing_code (
  code_hash    text PRIMARY KEY,
  circle_id    text NOT NULL,
  ram_person_id text NOT NULL,
  created_by   text NOT NULL,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz
);

-- server only: SMS and email that were sent (for support; no codes are kept)
CREATE TABLE outbound_message (
  id          bigserial PRIMARY KEY,
  channel     text NOT NULL,
  to_masked   text NOT NULL,
  purpose     text NOT NULL,
  provider    text,
  ok          boolean NOT NULL,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Ram's circle (all synced) ----------

CREATE TABLE circle (
  id          text PRIMARY KEY,
  name        text NOT NULL,                     -- e.g. "Ram's circle"
  ram_person_id text REFERENCES person(id),
  created_by  text NOT NULL REFERENCES person(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE membership (
  id            text PRIMARY KEY,
  circle_id     text NOT NULL REFERENCES circle(id),
  person_id     text REFERENCES person(id),      -- null until an invited person signs in
  role          text NOT NULL,                   -- owner | family | caregiver | centre | ram
  display_name  text NOT NULL,                   -- how Ram sees them, e.g. "Dad"
  relation      text,                            -- father, mother, ...
  phone         text,                            -- for calls and SOS alerts
  invite_phone  text,                            -- mobile number that claims this place on first sign-in
  alerts_on     integer NOT NULL DEFAULT 1,      -- told straight away when SOS is used
  status        text NOT NULL DEFAULT 'active',  -- invited | active | removed
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_person ON membership(person_id);
CREATE INDEX membership_circle ON membership(circle_id);

-- The one overall consent at onboarding (guardian's yes and Ram's own yes)
CREATE TABLE consent (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL REFERENCES circle(id),
  person_id   text NOT NULL,
  kind        text NOT NULL,                     -- guardian_overall | ram_overall
  answer      text NOT NULL,                     -- yes | later | no
  text_version text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ram_profile (
  id          text PRIMARY KEY,                  -- same as circle id (one profile per circle)
  circle_id   text NOT NULL REFERENCES circle(id),
  name        text NOT NULL,
  age         integer,
  about       text,
  loves       text,
  hard        text,
  helps       text,
  version     integer NOT NULL DEFAULT 1,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE routine_item (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL REFERENCES circle(id),
  time_hm     text NOT NULL,                     -- "07:10"
  label       text NOT NULL,                     -- "Brush teeth"
  icon        text NOT NULL DEFAULT 'star',
  earns_star  integer NOT NULL DEFAULT 1,
  days        text NOT NULL DEFAULT 'mon,tue,wed,thu,fri,sat,sun',
  active      integer NOT NULL DEFAULT 1,
  version     integer NOT NULL DEFAULT 1,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX routine_item_circle ON routine_item(circle_id);

CREATE TABLE calm_plan (
  id            text PRIMARY KEY,                -- same as circle id
  circle_id     text NOT NULL REFERENCES circle(id),
  early_signs   text,
  steps         text NOT NULL,                   -- JSON array of {title, detail, action?}
  avoid         text,
  call_after_min integer NOT NULL DEFAULT 20,
  version       integer NOT NULL DEFAULT 1,
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reward (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL REFERENCES circle(id),
  name        text NOT NULL,
  icon        text NOT NULL DEFAULT 'gift',
  stars       integer NOT NULL,
  daily       integer NOT NULL DEFAULT 1,
  active      integer NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Everything that happens. Append-only: rows are added, never changed or removed,
-- so two offline phones can never conflict.
CREATE TABLE event (
  id            text PRIMARY KEY,
  circle_id     text NOT NULL REFERENCES circle(id),
  kind          text NOT NULL,                   -- log | routine_done | star | ram_says | hard_moment | sos_open | sos_step | sos_close | ram_help | note
  at            timestamptz NOT NULL,            -- when it happened
  by_person_id  text,
  by_name       text,
  by_role       text,
  text          text,
  data          text,                            -- JSON
  ram_visible   integer NOT NULL DEFAULT 0,      -- 1 = also synced to Ram's phone
  ref_id        text,                            -- links SOS steps to their SOS, a star to its routine, ...
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_circle_at ON event(circle_id, at DESC);

-- PowerSync reads changes through this publication.
CREATE PUBLICATION powersync FOR TABLE person, circle, membership, consent, ram_profile, routine_item, calm_plan, reward, event;
