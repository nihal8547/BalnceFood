# Daraj (درج)

Surplus food at falling prices. A shop posts what is left near closing time, the price drops one step at a time, and paying locks the price. Customers collect with a four-digit code.

| Folder | What it is |
|---|---|
| `apps/mobile` | The app for iPhone and Android, one codebase (Expo / React Native). Customers and shops use the same app, in English or Arabic. |
| `apps/admin` | The admin and super admin panel (Next.js), in English or Arabic. |
| `apps/api` | The backend (Node, Fastify, PostgreSQL with a Drizzle schema, Redis). **All rules live here.** The app and the panel only show data and take input. |
| `packages/shared` | Types, colours and country presets used by all three. |
| `deploy` | Everything needed to run it on a server: Docker Compose, nginx, limits. |

## Run it on your computer

You need Node 22.13 or newer, PostgreSQL 16+ and Redis 7+.

```bash
npm install
cp apps/api/.env.example apps/api/.env       # fill in APP_SECRET, JWT_SECRET, SUPER_ADMIN_PASSWORD
cp apps/admin/.env.example apps/admin/.env
npm run db:migrate
npm run db:seed                              # sample shops, offers, orders. Replaces what is in the database.
npm run dev:api                              # http://localhost:4000
npm run dev:admin                            # http://localhost:3000
npm run dev:mobile
```

For a trial set `DEMO_MODE=true` (sample shops always have live offers) and `ALLOW_TEST_PAYMENTS=true` in `apps/api/.env`.

Sample sign-ins while test mode is on (code `123456`):

| Who | Number |
|---|---|
| Customer (Sara) | +966 50 123 4567 |
| Shop owner (Qamh Bakery) | +966 50 000 0001 |
| Shop staff | +966 50 000 0011 |
| Super admin | the email and password in `apps/api/.env`. A new password is asked for at the first sign-in. |

Tests: `npm test` (needs a second database, see `apps/api/vitest.config.ts`) and `npm run typecheck`.

## Connect the WhatsApp OTP platform

Admin panel, **WhatsApp OTP** (super admin only). Nothing about the platform is fixed in the code. From its API documentation enter:

1. The API address and the key. The key is stored encrypted and never shown again.
2. The path, how the key is sent, the phone format, and the body. `{{phone}}`, `{{otp}}` and `{{message}}` are filled in for each message.
3. How a success looks in the answer, if the platform answers 200 even for failures.

Save, then **Send a test code**. When it arrives, tick **Send codes through this platform** and untick **Test mode**.

## Put it on a server

One Linux server with Docker and two names pointing at it, for example `api.example.com` and `admin.example.com`.

```bash
cd deploy
cp .env.example .env            # fill in every value
# put the TLS certificate in certs/fullchain.pem and certs/privkey.pem
docker compose up -d --build
```

Database changes are applied on each start. Only nginx is open to the internet. With Cloudflare in front, use its "Origin certificate" for the two files and SSL mode "Full (strict)".

To begin with the sample data: `docker compose run --rm migrate node --import tsx src/db/seed.ts`. **This replaces everything in the database.**

Backup, every day, copied off the server: `docker compose exec -T db pg_dump -U daraj -Fc daraj > daraj.dump`. Shop and complaint photos are in the `uploads` volume.

Keep `APP_SECRET` safe. Without it the saved WhatsApp key has to be entered again.

## Too many requests and attacks

Each layer stops what the one before lets through.

| Layer | What it does |
|---|---|
| **Cloudflare (you set this up)** | Absorbs large attacks before they reach the server. A server's own line can be filled by a big DDoS whatever software runs on it, so this part cannot be done in code. |
| **nginx** (`deploy/nginx`) | 50 requests a second for one address (3 for sign-in and photos), 100 open connections, slow connections dropped after 10 to 15 seconds, small body limits. The visitor's address is taken from the connection or from Cloudflare only, so it cannot be faked. The API's admin routes are not reachable from outside. |
| **API limits** | `RATE_USER` a minute for each signed-in person, `RATE_IP` a minute for everyone else. An address refused `BLOCK_AFTER` times in a minute is shut out for `BLOCK_MINUTES`. Counted in Redis for all servers together, and in memory if Redis is down. |
| **Sign-in codes** | Limits for each number and address, five wrong tries, and `OTP_PER_HOUR` for everyone together, so an attack cannot run up the WhatsApp bill. |
| **Overload** | When the server is too busy it answers "busy, try again" at once. The app waits and tries again by itself. |
| **Orders** | Stock is locked in the database and payments carry a one-time key, so a rush or a double tap cannot sell the same box twice or charge twice. |

Also: Argon2 passwords, short sign-in tokens with rotating renewal, admin tokens in httpOnly cookies, permissions checked in the API for every request, an activity log, and uploads checked to really be photos.

Cloudflare settings worth turning on: proxy (orange cloud) for both names, Bot Fight Mode, and in the server's firewall allow ports 80 and 443 only from [Cloudflare's addresses](https://www.cloudflare.com/ips/), so nobody can go around it. Protect the admin name with Cloudflare Access if you can.

`node apps/api/scripts/load.mjs` measures an API you own, on a normal day and during a flood.

More traffic: run more `api` containers behind nginx, keep one `worker`, and move PostgreSQL and Redis to their own servers.

## Build the app

Set the server first: `EXPO_PUBLIC_API_URL=https://api.example.com`. Without it the app opens with sample data, and a server address can be typed in from the welcome page.

**Android**

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://api.example.com npx expo prebuild -p android
cd android && ./gradlew :app:assembleRelease    # APK in app/build/outputs/apk/release
```

A build made this way is signed with the debug key. That is fine for trying it on a phone. For Google Play, create your own key and keep it safe, or use EAS (`npx eas-cli build -p android`), which does it for you.

`ALLOW_HTTP=1` lets the app talk to a server without https, for tests on your own network. Leave it out for the store.

**iPhone**: the same code. It needs an Apple Developer account and either a Mac with Xcode (`npx expo prebuild -p ios`) or EAS (`npx eas-cli build -p ios`).

`node apps/mobile/scripts/record-demo.mjs` records the sample data again from a freshly seeded API.

## Before real customers

- Connect the WhatsApp platform and turn test mode off.
- Connect a payment gateway in `apps/api/src/services/payments.ts`. Until then only test payments exist, and they are refused when `ALLOW_TEST_PAYMENTS=false`.
- Choose the country, currency, commission and fees in **Settings**.
- Pick a map provider (`mapTiles` in `apps/api/src/routes/app.ts`). The map uses OpenStreetMap's public tiles, which are not meant for a busy app.
- Have a native Arabic speaker and a lawyer read the texts and terms.
- Phone push notifications are not built. Notices show inside the app.
