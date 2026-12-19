-- Safe places, round 3: several time slots per place (overlaps allowed), a quick
-- "We're out" place that ends by itself, and car trips that pause leaving alerts.

-- [{"from":"07:00","to":"09:00","days":"mon,tue,wed,thu,fri"}, ...]; null = use hours_from/hours_to.
ALTER TABLE place ADD COLUMN slots text;
-- place = a usual place (Home, School); out = a short "We're out" place (a movie, an event).
ALTER TABLE place ADD COLUMN kind text NOT NULL DEFAULT 'place';
-- For an "out" place: when it ends. After this it is not watched any more.
ALTER TABLE place ADD COLUMN until timestamptz;
-- Usual minutes by car from Home, used to fill in "In the car now".
ALTER TABLE place ADD COLUMN drive_min integer;

-- "In the car now": while a trip is on, leaving a place is not an alert. If Ram's phone has not
-- reached the place 15 minutes after it was due, the family is told. Synced to the family only.
CREATE TABLE trip (
  id           text PRIMARY KEY,
  circle_id    text NOT NULL REFERENCES circle(id),
  to_place_id  text,
  to_name      text NOT NULL,
  started_at   timestamptz NOT NULL,
  due_at       timestamptz NOT NULL,
  status       text NOT NULL DEFAULT 'on',   -- on | arrived | ended | late
  ended_at     timestamptz,
  by_name      text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_circle ON trip(circle_id, started_at DESC);

ALTER PUBLICATION powersync ADD TABLE trip;
