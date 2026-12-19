# SamalaCare

One calm, shared picture of Ram's day. Ram is at the centre; his family sees what they need, and Ram has his own calm screen. Works with no internet. Voice first. Non-clinical: it holds the family's own know-how and gives no medical advice.

## What's in phase 1

- **Sign-in** by mobile or email code, with a permanent Person ID, an optional backup email, and setting up Ram's own phone with a short code.
- **Setup as a conversation** (talk or type): your name, about Ram, the one overall consent, his usual day, what's hard and what helps (which becomes a starter calm plan), and a reward for his stars.
- **Voice logging**: say what happened, see what was heard, save. Routine items give Ram his stars. The small AI on the phone (Gemma 3 1B) is used when downloaded, and a built-in reader always works.
- **Parent home screen**: Ram right now, a big Talk button, "Ram says", what needs you (three at most), today's routine, and good news on Sundays.
- **Meltdown SOS**: the family's calm plan one step at a time, alerts to the family (SMS when online, a ready-to-send SMS when offline), call buttons and 112, then three quick taps afterwards.
- **Ram's screen**: now and next, "Done" with a success card and a star, his stars, "I need help", and his calm screen.
- The same app runs on **Android**, **iPhone** and in the **browser**, and every feature is in all three.

## How it's built

| Part | Folder | What it is |
|---|---|---|
| Shared screens and logic | `packages/core` | React Native screens used by both apps, the offline data layer, the voice reader, SOS and stars rules |
| Phone app | `apps/mobile` | Expo (React Native) for Android and iPhone, with the on-phone AI module in `modules/samala-ai` |
| Browser app | `apps/web` | Next.js, showing the same screens through react-native-web |
| Middle layer | `server/api` | .NET (ASP.NET Core): sign-in, permissions, saving changes, SMS adapter, email |
| Database | `server/db` | PostgreSQL tables (applied automatically on start) |
| Sync | `server/powersync` | PowerSync, self-hosted: what each person's device receives |
| Deployment | `deploy` | Docker Compose setup with Caddy (https), for Azure or your own servers |

## Guides

- [Deployment guide](docs/DEPLOYMENT_GUIDE.md): step by step, for Azure or your own server, plus the Android and iPhone builds.
- [Connecting your SMS providers](docs/SMS_PROVIDERS.md)
- [Phase 1: what to test](docs/PHASE1_TESTING.md)
- [Full feature checklist](docs/REGRESSION_CHECKLIST.md): every feature and the automatic test that checks it, run on every build
- [Release notes](docs/releases/)

## For developers

```bash
npm install
npm test                  # voice reader tests
npm run typecheck
npm run web:dev           # browser app on http://localhost:3000 (set NEXT_PUBLIC_SERVER_URL)
cd apps/mobile && npx expo run:android
cd deploy && cp .env.example .env && docker compose up -d   # the whole server
```
