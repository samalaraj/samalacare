# Working on SamalaCare

## Every build: keep the full feature checklist up to date

Nothing goes for merge unless every check passes. With every change:

1. Add or change automatic checks for what changed (`tests/api`, `tests/e2e`, `tests/android`, `tests/mobile`,
   `packages/core/test`). A new server or browser test file must also be added to `tests/regression/run.js`.
2. Add or change the feature's row in `docs/REGRESSION_CHECKLIST.md` (which test checks it, and the real-phone step).
3. For a new version (`apps/mobile/app.json`): set "Checklist updated for version" in the checklist, add a CHANGELOG
   section, and write `docs/releases/<version>.md` from `docs/RELEASE_NOTE_TEMPLATE.md`
   (what changed, what was retested, what could be affected).
4. Check permissions on a **fresh install**, not only an update (`.github/scripts/launch-test.sh` does this in CI).

`tests/regression/guard.js` fails the build if 1 to 3 are missing. Run it locally with `node tests/regression/guard.js`.

## Running the checklist locally

```bash
cd deploy && cp .env.example .env   # set DEMO_CODES=true, DESK_USERS=+919999900001, OPERATOR_NAME, CONTACT_EMAIL, HTTP_PORT=8080
docker compose up -d --build
BASE=http://localhost:8080 PG_CONTAINER=samalacare-postgres-1 API_RESTART="docker restart samalacare-api-1" node tests/regression/run.js
node tests/mobile/permissions.js
```
