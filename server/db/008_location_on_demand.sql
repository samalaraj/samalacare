-- 0.8.3: location on demand. Ram's phone sends where it is only when someone in the family asks
-- ("Find Ram's phone now"), and when it leaves or reaches a safe place. The server sets this time;
-- Ram's phone sees it through sync (or checks /api/location/ask every 15 minutes) and answers once.
ALTER TABLE ram_profile ADD COLUMN IF NOT EXISTS location_ask_at timestamptz;
-- When Ram's phone last sent a position (server only; not synced). A question is open while it is older than location_ask_at.
ALTER TABLE ram_profile ADD COLUMN IF NOT EXISTS location_answered_at timestamptz;
