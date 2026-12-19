# Demo family (6 months of made-up data)

To explore every screen with realistic data (weekly good news, the monthly lift, the Care Passport,
the timeline, sessions, SOS history) without touching a real family, load the demo family on the
server. It has its own login and is kept apart from every other family.

## Load it (on the server)

```bash
cd /opt/samalacare
node server/tools/seed-demo.mjs --mobile +91XXXXXXXXXX --pin 2468 \
  | docker compose -f deploy/docker-compose.yml exec -T postgres psql -q -v ON_ERROR_STOP=1 -U samalacare samalacare
```

- `--mobile` is the number you will log in with. Use a number that has **no** SamalaCare account yet
  (a second SIM is ideal). If that number already has an account, its sign-in moves to the demo parent.
- `--pin` is the PIN for quick log-in (4 to 6 digits).
- Optional: `--days 182` (how far back), `--key b` to make a second, separate demo family.
- If Node is not installed on the server, run the first half on any computer with Node 18 or newer,
  save the output (`> demo.sql`), copy it to the server and pipe it into the same `psql` command.

Running it again replaces the same demo family with fresh data (dated up to today).

## Log in

Open the app or the browser version, tap **Log in**, type the demo mobile number, then the PIN.
The demo parent is "Dad (demo)". Ram is 12; Mum, Lakshmi (caregiver) and Priya (therapist) appear
as invited members. To see Ram's own screen, use Care circle → Set up Ram's phone and link a second
phone or browser with the code.

## What is in it

About 4,300 entries over 6 months, India time: routine done with stars (later on weekends, Ram really
wakes around 7:15 on school days), voice notes from Mum and Dad, hard moments (mostly 4 to 6 PM, fewer
as the months go by), SOS with the steps that helped ("Ear defenders on" most), night wakings logged
from Ram's phone, a weekend nap that is not in his usual day, "How are you feeling?" answers, speech
therapy sessions three times a week with goals that slowly improve, Lakshmi's shift summaries and rewards.

## Remove it

```sql
-- in psql; replace demoa with demo<key> if you used --key
DELETE FROM event WHERE circle_id = 'demoa-circle';
-- or simply run the script again to replace it
```
