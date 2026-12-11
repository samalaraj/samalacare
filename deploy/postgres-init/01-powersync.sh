#!/bin/bash
# Runs once, the first time the database starts.
# Makes a read-only replication user for PowerSync and a separate database for its own storage.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-SQL
  CREATE ROLE powersync_role WITH REPLICATION LOGIN PASSWORD '${POWERSYNC_DB_PASSWORD}';
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO powersync_role;
  ALTER DEFAULT PRIVILEGES FOR ROLE "${POSTGRES_USER}" IN SCHEMA public GRANT SELECT ON TABLES TO powersync_role;
  CREATE DATABASE powersync_storage OWNER powersync_role;
SQL
