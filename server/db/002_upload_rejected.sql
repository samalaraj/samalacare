-- Changes from a device that the server did not save (not allowed, or invalid).
-- Kept so the support team can look into them and recover anything that matters.
CREATE TABLE upload_rejected (
  id          bigserial PRIMARY KEY,
  person_id   text NOT NULL,
  op          text NOT NULL,
  table_name  text NOT NULL,
  row_id      text NOT NULL,
  data        jsonb,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
