-- Phase 3: safe places and wandering alerts, the support desk, the Care Passport,
-- and phone checks for the minimum phone.

-- Safe places (home, school, centre). Ram's phone tells the family if he leaves one
-- while he is expected to be there. synced to family and to Ram's phone.
CREATE TABLE place (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL REFERENCES circle(id),
  name        text NOT NULL,
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  radius_m    integer NOT NULL DEFAULT 200,
  hours_from  text,                    -- "09:00": only alert in these hours (null = any time)
  hours_to    text,
  days        text,                    -- "mon,tue,wed,thu,fri" (null = every day)
  active      integer NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX place_circle ON place(circle_id);

-- Location sharing on Ram's phone (only with the family's yes).
ALTER TABLE ram_profile ADD COLUMN location_on integer NOT NULL DEFAULT 0;

-- Where Ram's phone was last seen. One row per circle, synced to the family only.
CREATE TABLE last_location (
  id          text PRIMARY KEY,         -- circle id
  circle_id   text NOT NULL REFERENCES circle(id),
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  accuracy_m  integer,
  place_name  text,                     -- inside this safe place, or null
  at          timestamptz NOT NULL
);

-- server only: location history, kept 30 days (deleted every night).
CREATE TABLE location_log (
  id          bigserial PRIMARY KEY,
  circle_id   text NOT NULL,
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  accuracy_m  integer,
  place_id    text,
  at          timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX location_log_circle ON location_log(circle_id, at DESC);

-- server only: the support desk's list of alerts (fence exits, SOS, "I need help").
CREATE TABLE desk_alert (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL,
  kind        text NOT NULL,            -- fence_exit | sos_open | ram_help
  text        text,
  lat         double precision,
  lng         double precision,
  status      text NOT NULL DEFAULT 'open',  -- open | seen | closed
  seen_by     text,
  seen_at     timestamptz,
  closed_by   text,
  closed_at   timestamptz,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX desk_alert_open ON desk_alert(status, created_at DESC);

-- Care Passport: short lines about Ram, each built from the family's own entries (its sources).
-- The family keeps, changes or removes each line. synced to family.
CREATE TABLE passport_line (
  id          text PRIMARY KEY,
  circle_id   text NOT NULL REFERENCES circle(id),
  section     text NOT NULL,            -- calm | triggers | day | talk | learning | loves
  text        text NOT NULL,
  sources     text,                     -- JSON array of event ids
  status      text NOT NULL DEFAULT 'kept',  -- kept | removed
  rule_key    text,                     -- which rule made it (so it can be refreshed)
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX passport_circle ON passport_line(circle_id);

-- server only: phones used by testers (with their yes), to set the minimum phone from real use.
CREATE TABLE device_report (
  id           text PRIMARY KEY,        -- one per device install
  person_id    text,
  platform     text,
  model        text,
  os_version   text,
  ram_gb       double precision,
  free_gb      double precision,
  abi64        boolean,
  tier         text,
  app_version  text,
  ai_runs      integer,
  ai_avg_ms    integer,
  ai_max_ms    integer,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

ALTER PUBLICATION powersync ADD TABLE place, last_location, passport_line;
