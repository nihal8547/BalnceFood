# Daraj (درج)

Surplus food at falling prices, made for Qatar. A shop posts what is left near closing time, the price drops one step at a time, and paying locks the price. Customers collect with a four-digit code.

| Folder | What it is |
|---|---|
| `apps/mobile` | The app for iPhone and Android, one codebase (Expo / React Native). Customers and shops use the same app, in English or Arabic. |
| `apps/admin` | The admin and super admin panel (Next.js), in English or Arabic. |
| `apps/api` | The backend (Node, Fastify, PostgreSQL with a Drizzle schema, Redis). **All rules live here.** The app and the panel only show data and take input. |
| `packages/shared` | Types, colours and country presets used by all three. |
| `deploy` | Everything needed to run it on a server: Docker Compose, nginx, limits. |

## Run it on your computer

You need Node 22.13 or newer. PostgreSQL and Redis come from Docker: `docker compose up -d` in this folder starts both, for this computer only. (Or use your own PostgreSQL 16+ and Redis 7+.)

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
| Customer (Sara) | +974 5512 3456 |
| Shop owner (Qamh Bakery) | +974 5000 0001 |
| Shop staff | +974 5000 0011 |
| Super admin | the email and password in `apps/api/.env`. A new password is asked for at the first sign-in. |

Tests: `npm test` (uses a second database, `daraj_test`, which the Docker setup makes for you) and `npm run typecheck`.

## Connect the WhatsApp OTP platform

Admin panel, **WhatsApp OTP** (super admin only). Nothing about the platform is fixed in the code. From its API documentation enter:

1. The API address and the key. The key is stored encrypted and never shown again.
2. The path, how the key is sent, the phone format, and the body. `{{phone}}`, `{{otp}}` and `{{message}}` are filled in for each message.
3. How a success looks in the answer, if the platform answers 200 even for failures.

Save, then **Send a test code**. When it arrives, tick **Send codes through this platform** and untick **Test mode**.

People sign in with a WhatsApp number from any country on the list in **Settings**, "Countries people can sign in from". Qatar is always first.

## Push notifications

The server sends them itself, straight to Google (Android) and Apple (iPhone). Every notice is first saved in the database together with the change that caused it, then delivered by the worker, with new tries if Google or Apple does not answer. What is sent: price alerts, last box, saved and nearby shops, pickup ending, new order (shop), refunds, shop approval, daily reminder, and news from the super admin. Each person chooses in the app, with quiet nights.

**Android**
1. Make a project in the [Firebase console](https://console.firebase.google.com) and add an Android app with the package name `com.balncefood.daraj`.
2. Download `google-services.json` into `apps/mobile/` and build the app again. Git ignores the file. For a build elsewhere, give its path in `GOOGLE_SERVICES_JSON`.
3. In Firebase: Project settings, Service accounts, Generate new private key. Add that file in the admin panel, **Push notifications**. Never put it in the repository or a chat.

**iPhone**
1. In the Apple Developer account make a key with Apple Push Notifications service, and note the Key ID and Team ID.
2. Add the `.p8` file and both ids in the admin panel, **Push notifications**.

Then sign in to the app on a phone, allow notifications, and use **Send a test notification** in the panel. It shows the exact answer from Google or Apple. Without `google-services.json` the app works, but Android phones cannot be reached. The sample data mode shows a notification made by the phone itself.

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

The `backup` service saves the database every night at 3:00 Qatar time in `deploy/backups` and keeps 14 days. Copy that folder and the `uploads` volume (photos) to another place too. By hand:

```bash
docker compose exec -T backup sh /backup.sh now
docker compose exec -T backup sh -c 'pg_restore --clean --if-exists -d daraj /backups/<file>'   # puts a copy back
```

Keep `APP_SECRET` safe. Without it the saved WhatsApp and push keys have to be entered again.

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

## Security rules

| Who | What they can do |
|---|---|
| Not signed in | Read the settings of the app, areas, and sign in. Nothing else. |
| Customer | Their own orders, alerts and profile. |
| Shop staff | See the shop's orders and check codes. No prices, no earnings. |
| Shop owner | Their own shop only. |
| Admin | Only the parts the super admin ticked: shops, offers, orders, complaints, payouts, customers. |
| Super admin | Everything, and alone: WhatsApp, push notifications, settings, areas, admins, activity log. |

The API checks this on every request; hiding a button is never the protection. `apps/api/test/push.test.ts` tries every admin route with every permission, and fails if a new route is added without a rule. Signing out, blocking a person or turning off an admin works at once.

Never commit: `.env`, `google-services.json`, service account files, `.p8`, `.pem`, keystores, database copies. `.gitignore` and `.dockerignore` cover them all.

Also: Argon2 passwords, short sign-in tokens with rotating renewal, admin tokens in httpOnly cookies, permissions checked in the API for every request, an activity log, and uploads checked to really be photos.

Cloudflare settings worth turning on: proxy (orange cloud) for both names, Bot Fight Mode, and in the server's firewall allow ports 80 and 443 only from [Cloudflare's addresses](https://www.cloudflare.com/ips/), so nobody can go around it. Protect the admin name with Cloudflare Access if you can.

`node apps/api/scripts/load.mjs` measures an API you own, on a normal day and during a flood.

More traffic: run more `api` containers behind nginx, keep one `worker`, and move PostgreSQL and Redis to their own servers.

## Build the app

Set the server first: `EXPO_PUBLIC_API_URL=https://api.example.com`. The app connects to this address by itself; people never see or type it. The admin panel gets the same API through `API_URL`. WhatsApp, push and all other keys are entered in the admin panel. A build without an address is a preview: any number and the code 123456 open it with sample data.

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
- Check the commission and fees in **Settings**. Qatar (QAR, +974) is already chosen.
- Pick a map provider (`mapTiles` in `apps/api/src/routes/app.ts`). The map uses OpenStreetMap's public tiles, which are not meant for a busy app.
- Have a native Arabic speaker and a lawyer read the texts and terms.
- Add the Firebase and Apple keys for push notifications, and send a test to a real phone of each kind.
