-- Server only (not synced): a short PIN for quick log-in on a new device or browser.
-- Stored as a slow salted hash. Five wrong tries lock it for 15 minutes; a sign-in code always works.
CREATE TABLE person_pin (
  person_id     text PRIMARY KEY REFERENCES person(id),
  pin_hash      text NOT NULL,
  failed        int NOT NULL DEFAULT 0,
  locked_until  timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
