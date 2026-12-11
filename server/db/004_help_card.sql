-- Phase 1 extras: Ram's help card (lock screen and QR page), gentle chimes on Ram's phone,
-- and changing a family member's number.

-- synced to family and to Ram's phone. One per circle (id = circle id).
-- Only this "emergency tier" is ever shown to a stranger who scans the QR code.
CREATE TABLE help_card (
  id           text PRIMARY KEY,
  circle_id    text NOT NULL REFERENCES circle(id),
  know         text,                    -- "I am autistic. I may not answer when you talk to me."
  helps        text,                    -- "Speak slowly. Give me space."
  avoid        text,                    -- "Please don't touch me or shout."
  contacts     text,                    -- JSON array of membership ids to call, in order
  on_lock      integer NOT NULL DEFAULT 1,  -- show on the lock screen of Ram's phone
  link_token   text,                    -- random; the QR page link. Null = no QR page.
  version      integer NOT NULL DEFAULT 1,
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- server only: when the QR page was opened (for the family, and to slow down guessing)
CREATE TABLE help_view (
  id          bigserial PRIMARY KEY,
  circle_id   text NOT NULL,
  ip_hash     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX help_view_circle ON help_view(circle_id, created_at DESC);

-- Gentle chimes on Ram's phone when it is time for the next thing in his day.
ALTER TABLE ram_profile ADD COLUMN chimes integer NOT NULL DEFAULT 1;

ALTER PUBLICATION powersync ADD TABLE help_card;
