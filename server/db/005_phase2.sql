-- Phase 2: caregivers and centres, shift summaries and family replies, therapy sessions,
-- more than one reward, and "My space" (photos, videos and music kept on the phones).

-- Caregiver shift hours. Ram's information is on a caregiver's phone only from 2 hours before
-- the shift starts until 1 hour after it ends (the server turns on_shift on and off).
ALTER TABLE membership ADD COLUMN shift_start text;      -- "09:00" (India time)
ALTER TABLE membership ADD COLUMN shift_end   text;      -- "17:00"
ALTER TABLE membership ADD COLUMN shift_days  text;      -- "mon,tue,wed,thu,fri"
ALTER TABLE membership ADD COLUMN on_shift    integer NOT NULL DEFAULT 0;

-- An event meant for one person (for example a family reply to a caregiver's summary).
ALTER TABLE event ADD COLUMN to_person_id text;
CREATE INDEX event_to_person ON event(to_person_id) WHERE to_person_id IS NOT NULL;
CREATE INDEX event_by_person ON event(by_person_id);

-- Photos, videos and music. The file is on the server; each phone keeps a copy for offline use.
CREATE TABLE media (
  id            text PRIMARY KEY,
  circle_id     text NOT NULL REFERENCES circle(id),
  kind          text NOT NULL,                 -- photo | video | audio
  title         text,
  content_type  text NOT NULL,
  bytes         bigint NOT NULL,
  for_ram       integer NOT NULL DEFAULT 1,     -- shown in Ram's "My space"
  removed       integer NOT NULL DEFAULT 0,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_circle ON media(circle_id);

ALTER PUBLICATION powersync ADD TABLE media;
