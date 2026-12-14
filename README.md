# Footbridge

A shared care app for anyone helping someone else with appointments, medicines and daily life.
Caregivers get a full dashboard; the person cared for gets a large, simple view.

Live at **footbridgecare.com** (formerly Breadbox, and before that Porchlight). The old breadboxcare.com address redirects here permanently.

The name comes from the Perkins Cove drawbridge in Ogunquit, Maine: a white wooden footbridge whose two halves meet in the middle, like a caregiver and the person they care for meeting halfway.

**Privacy model:** care details are encrypted on each person's device before they're saved.
The server (a Cloudflare Worker) stores who belongs to which care circle and encrypted blobs it can't read.

## What's here (phase 1: foundation)

| Path | What it is |
| --- | --- |
| `src/worker.js` | The API: sign-in (Apple, Google, email link), sessions, circles, encrypted saves, invites, roles, account deletion |
| `schema.sql` | Database tables (Cloudflare D1) |
| `public/js/vault.js` | On-device encryption: circle keys, invite links, recovery codes, key storage |
| `public/js/api.js` | Client that keeps a circle's decrypted data in sync and merges simultaneous edits |
| `public/home.html` | Home page for visitors at `/` (people with a session cookie get the app instead; see `src/worker.js`) |
| `public/index.html` | The app shell. Served by the Worker it runs live (sign-in, encrypted sync); opened on its own it runs as a demo on sample data. Sign-in lives at `/signin` |
| `public/css/app.css` | All app styles (the porch look: night navy and lantern gold in dark mode, warm paper in light mode; the lantern is lit with fireflies at night and off by day, with a random visitor: butterflies, dandelion seeds, sun glints, a bird or nothing), including display settings (text size, high contrast, light/dark). The design tokens at the top (type sizes, corners, spacing, brand colors, fonts) set the look; `npm run check` fails if a style uses a raw size instead of a token |
| `public/js/ui/*.js` | The app's screens as plain scripts sharing one scope, loaded in order: `i18n` (language, display settings), `core` (helpers), `family` (Family mode logic and sample data), `state` (state and scheduling), `caregiver`, `child`, `recipient` (screens), `forms` (pop-up forms and dialog focus handling), `app` (render, clicks, startup) |
| `public/js/ui/together.js` | Team plan (who's covering each day, team to-dos, shared expenses), "Since you last looked", the printable emergency sheet and doctor-visit summary, and the document vault |
| Self-care (your own profile, "Myself") | `kind: 'self'` in `public/js/ui/*`: "Your day", no Messages or Team plan until someone joins, a simpler Alerts screen, and an invite for an optional backup person. Reminders go to your own devices ("Time for your…", then "Did you take…?"), and missed-dose alerts to the backup (`public/js/live/push.js`). New accounts start with Just me / Someone I care for / My kids. |
| `public/js/ui/handoff.js` | Caregiver handoff: notes plus an automatic summary (medicines since the last handoff, next doses, open to-dos, this week's appointments) sent to one named caregiver, who accepts it. On Team plan, with a card on Overview for the person it was sent to |
| `public/fonts/` | Self-hosted fonts: Fraunces (headings), Atkinson Hyperlegible (body), Lexend (home page), Pixelify Sans and Fredoka (kids' big themes) |
| Kids' Customize sheet | A Customize button on a child's screen opens big themes (Pixel Arcade, Dream Pink, Outer Space, Jungle: each changes fonts, colors, shapes and background), plus colors, backgrounds, light or dark, and avatar. Themes are listed in `KSKINS` (family.js) and styled under "Kids' big themes" in app.css |
| `public/js/es.js` | Spanish: exact phrases plus patterns for sentences with names, numbers and dates |
| `/demo` | "See how it works": the full app with sample data, nothing saved (same page, `index.html`) |
| `public/privacy.html` | Privacy policy, served at `/privacy` |
| `public/js/live.js` | Live mode: sign-in screens, loading and unlocking circles, saving, polling for changes |
| `public/js/live/` | Parts of live mode: `team.js` (care team card, invites, access, recovery codes, account deletion), `push.js` (encrypted notifications and reminders), `devices.js` (approving a new device by code), `docs.js` (document vault) |
| `public/js/merge.js` | Three-way merge so two people editing at once both keep their changes |
| `scripts/e2e.mjs` | API checks against a local server (18) |
| `scripts/merge.test.mjs` | Merge checks (8) |
| `scripts/check.mjs` | Quick checks, no server needed: no screen script declares or replaces a name another one has, styles use the design tokens, the Spanish dictionary loads and lists no phrase twice |
| `scripts/i18n_test.py` | Opens every screen of the demo in Spanish, morning and night, and fails on any text still in English. Names and sample data that stay as typed go in `scripts/i18n-allow.txt` |
| `.github/workflows/test.yml` | Runs all of the above on every push; on `main`, deploys only if they pass (once the Cloudflare secrets are added, see below) |
| `scripts/browser_test.py` | Three browsers at once: caregiver, second caregiver, the person cared for, a new device, privacy page, account deletion, Call/Text buttons, demo, patient portals, Family mode, goals and achievements, deals, personalization, caregiver handoff |

## How the encryption works

- Each care circle (one per person cared for) has a random 256-bit key. Data is encrypted with AES-GCM before upload, bound to the circle's id.
- **Invites** are links like `https://app/join#INVITE_ID.SECRET`. Browsers never send the part after `#` to a server. The server keeps the circle key wrapped with that secret, so it can hand the wrapped key to whoever opens the link, but it can't unwrap it.
- **Recovery code**: the circle key written out (`K7QM-2XTA-...`) with a typo check, for the owner to keep somewhere safe.
- **Keys on a device** live in the browser's IndexedDB. A new device gets the key from a fresh invite link or the recovery code.
- **Simultaneous edits**: every save names the version it started from. If someone else saved first, the server returns 409 with their version, and the app re-applies the change on top of it.

## Run it locally

```bash
npm install
cp .dev.vars.example .dev.vars   # turns on the local-testing login
npm run dev                      # http://127.0.0.1:8787
npm test                         # in a second terminal: API + merge checks
npm run check                    # formatting, design tokens, names declared twice, Spanish dictionary
npm run test:browser             # browser tests + Spanish coverage: needs `pip install playwright && playwright install chromium`
npm run test:a11y                # accessibility scan of every screen, light and dark, phone and desktop
npm run format                   # tidy the code (Prettier) before committing
```

Open http://127.0.0.1:8787 and use the "Local testing: sign in as" box. Open a second browser profile (or a private window) to be a second person, and paste an invite link there.

Local dev allows `POST /api/auth/dev {"name": "Sarah"}` so you can test without real sign-in. It is off unless `ALLOW_DEV_LOGIN=true`.

## Deploy to Cloudflare

Every push runs the tests on GitHub (the **Actions** tab shows the results).

**Deploy only when the tests pass (recommended):** add two repository secrets in GitHub → Settings → Secrets and variables → Actions: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (a token made from the "Edit Cloudflare Workers" template). The workflow then deploys `main` after the checks pass. After that, turn off Cloudflare's own automatic deploy (Workers & Pages → footbridge → Settings → Build → disconnect the repository, or turn off builds for `main`) so a failing push can't go live.

Until those secrets are added, Cloudflare's own build still deploys every push to `main`, as before:

1. Cloudflare dashboard → **Storage & databases → D1** → Create a database named `footbridge`. Put its ID in `wrangler.toml` (`database_id`) and push.
2. **Workers & Pages → Create → Import a repository** → connect GitHub → pick `Footbridge`. Leave the deploy command as `npx wrangler deploy`.
3. Done. On its first request the server creates its tables and its own session-signing key. (You can set a `SESSION_SECRET` secret instead if you prefer.)

From your own computer you can also run `npx wrangler login` then `npm run deploy`.

### Google sign-in
Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application). Add your domain as an authorised JavaScript origin. Put the client ID in `GOOGLE_CLIENT_IDS`. The front end uses Google Identity Services and posts the ID token to `/api/auth/google`.

### Apple sign-in
Apple Developer account → Identifiers → a Services ID for the web, with Sign in with Apple enabled, your domain, and return URL `https://YOUR_DOMAIN/signin`. Put the Services ID in `APPLE_CLIENT_IDS` (add the iOS bundle ID later). The front end posts Apple's `id_token` (and the name, which Apple only shares the first time) to `/api/auth/apple`.

### Email sign-in (links sent from no-reply@footbridgecare.com)
The code is in place and stays hidden until all three of these are done:
1. Cloudflare Email Sending needs the **Workers Paid** plan ($5/month) while it's in beta.
2. Cloudflare dashboard → **Compute → Email Service → Email Sending → Onboard Domain** → `footbridgecare.com` (it adds the DNS records that let mail arrive instead of landing in spam).
3. In `wrangler.toml`, add the binding and turn it on, then push:
   ```toml
   [[send_email]]
   name = "EMAIL"
   # and under [vars]:
   EMAIL_SENDING = "true"
   ```
Each address gets at most 3 live links at a time (each lasts 15 minutes), and links always point at footbridgecare.com.

## API

| Method | Path | Who |
| --- | --- | --- |
| POST | `/api/auth/google` `{idToken}` · `/api/auth/apple` `{idToken, name?}` | anyone |
| POST | `/api/auth/email/start` `{email}` · `/api/auth/email/verify` `{token}` | anyone (sending the email comes in phase 2) |
| GET / PATCH / DELETE | `/api/me` | signed in |
| POST | `/api/circles` | signed in, becomes owner |
| GET | `/api/circles/:id[?since=version]` | members |
| PUT | `/api/circles/:id/data` `{baseVersion, iv, ciphertext}` | owner, caregiver, aide, recipient |
| PATCH / DELETE | `/api/circles/:id/members/:userId` | owner (or yourself, to leave) |
| GET / POST | `/api/circles/:id/invites` | owner, caregiver |
| POST | `/api/invites/:id/accept` | signed in |

Roles: `owner`, `caregiver`, `aide`, `viewer`, `recipient`.

## Google Calendar sync (planned, phase 2)

Families with a shared wall display (Skylight and similar) or who live in Google Calendar can connect one Google Calendar per care circle. A caregiver's device writes appointments and events straight to that calendar with the Google Calendar API, so the data goes from the device to Google and never through this server. Skylight's two-way Google sync then puts them on the wall, and events added there can flow back into Footbridge.

- Connecting a calendar is separate from how someone signs in: an Apple or email user can still connect a Google Calendar.
- Turned on per circle, with a choice of detail (full, titles only, or just "Appointment"); medicines stay off the calendar unless switched on.
- Needs Google's review for calendar access before public launch.

## How syncing works in the app

- Changes save automatically about a second after you make them, encrypted on your device.
- Every 8 seconds (and when you come back to the tab) the app checks for other people's changes. If nothing changed, nothing is downloaded.
- If two people edited at once, the changes are combined item by item: new appointments, meds, messages and activity from both sides are kept; if both changed the very same value, the latest save wins.
- View-only members can look but their edits are undone with a note.
- The person cared for, when invited with that role, only sees their simple screen.

## Known gaps (next up)

- **Removing someone doesn't revoke what they already downloaded.** Proper revocation means rotating the circle key and giving it to each remaining member, which needs a key pair per person. Planned next.
- **Role limits inside the data** (e.g. an aide can check off doses but not read insurance details) are enforced by the app, not the server, because the server can't read the data. Splitting the data into separately keyed sections fixes that later.
- Email sign-in links aren't emailed yet (phase 2). Locally the link is shown on screen.
- Changes reach other people within about 8 seconds (polling). Instant updates can come later with WebSockets.
- Rate limiting on sign-in endpoints before public launch.

## Privacy rules for contributors

- **Health-data consent.** Nobody can create or join a care circle, or save care data, until they've agreed to the health-data consent screen. The server records the wording version (`CONSENT_VERSION` in `src/worker.js`) and the time. If you change the wording, bump the version: everyone is asked again on next sign-in.
- **No trackers, ever.** No analytics, ad pixels, session recorders or third-party embeds. `public/_headers` sets a Content-Security-Policy that only allows Footbridge itself plus Google and Apple sign-in, so the browser blocks anything else. Fonts are self-hosted in `public/fonts` (SIL Open Font License).

## Language and accessibility

- **Spanish.** Templates are written in English. With Spanish chosen (Display & language in the sidebar, the link under the sign-in card, or a Spanish browser), `js/ui/i18n.js` translates interface text as it's drawn, using `js/es.js`. Typed data is left alone unless it exactly matches an interface phrase. To add a string, add it to `exact` (or a pattern if it contains a name or number). Caregiver and kid screens use "tú"; the simple screen for the person being cared for uses "usted". The privacy policy has its own Spanish version; English governs.
- **Display settings** (per device): text size (normal, large, larger), contrast (standard, high), and theme. High contrast also follows the system "increase contrast" setting, and Windows high-contrast mode is respected.
- **Screen readers and keyboards:** skip link, landmarks, named dialogs that keep focus inside and return it on close, labelled controls, `aria-current` on the selected tab and today's date.
- **Checks:** `npm run test:a11y` (`scripts/a11y_test.py`) runs axe-core (WCAG 2.1 A/AA) on every tab of the demo for each sample person, both views, the main forms and each caregiver handoff, in light and dark, on a phone and a desktop. `scripts/browser_test.py` also scans the home, app and privacy pages. axe-core comes with `npm install`.

## The Footbridge scene and weather

- **Where it shows:** the sign-in screen, the top bar, and the cared-for person's screen (slower, softer motion there). Drawn in SVG and moved with CSS (`js/scene.js`, `css/scene.css`); no images or video. Everything holds still with Reduce Motion.
- **Time of day** comes from the device clock: dawn, day (butterflies), dusk and night (fireflies). The lantern is always lit. Once a town's sunrise and sunset are known they set the times; until then a seasonal guess does.
- **Weather** (clear, overcast, rain, snow, fog) comes from the town saved in a profile: the cared-for person's town (Care info) for their screen, and each caregiver's own town (Display & language) for the top bar. Never a device's location (the site's `Permissions-Policy` blocks location outright).
- **How it's fetched:** the app calls `GET /api/weather?town=…`; the Worker looks the town up with Open-Meteo (geocoding, then forecast) and caches each town for 30 minutes. If anything fails, the scene is plain day or night and nothing is shown to the person.
- **Open-Meteo's free API is for non-commercial use.** Before Footbridge charges anyone or shows ads, buy an Open-Meteo plan and add its key as the Worker secret `OPEN_METEO_KEY`; the same code then uses Open-Meteo's customer servers. Nothing else changes.
- **Local testing:** `WEATHER_FAKE="true"` in `.dev.vars` makes up weather from the town's name ("Rainville" rains, "Snowfield" snows).
- **Weather note:** on the cared-for person's screen, one line when rain or snow is expected later today, tied to their next appointment when they overlap ("Rain this afternoon. Take an umbrella to your 2:00 pm appointment.").

## Who's free? (Google Calendar busy times)

- Each person can choose **Connect Google Calendar** on the Calendar tab. The browser asks Google directly (Google Identity Services token client, `calendar.freebusy` scope, which Google classes as non-sensitive) and reads **busy blocks only** for the next 60 days from the primary calendar: never titles, people or places. The permission stays in page memory and is never saved.
- The busy blocks are saved with each care team the person belongs to (the shared "Everyday care" section, encrypted like everything else). **Add appointment** then shows who on the team is free or busy at that time. **Stop sharing** removes them and revokes Google's permission.
- The Content-Security-Policy allows exactly one extra address for this: `https://www.googleapis.com/calendar/v3/freeBusy`. The Calendar API is enabled in the Google Cloud project, and the scope is declared under Data Access.

## Devices

- **Your devices** (Care info tab) lists every phone, tablet and computer on your account. Removing one deletes its keys on the server, gives every section it could open a new key, and signs it out: the server refuses any request carrying a removed device's id (`401`, `code: device_removed`), and the app on that device then deletes its stored keys and shows why.
- **A team member's devices:** owners and caregivers can remove one of a member's devices from this person's care (`DELETE /api/circles/:id/members/:uid/devices/:deviceId`). Its keys here are deleted and the sections it held get new keys; the member can approve it again from another of their own devices.

## MyChart (Epic)

- **What it does:** on Care info, "Connect MyChart" brings in the cared-for person's medicine list and allergies. A caregiver reviews everything before it's added; medicines arrive without reminder times.
- **How it stays private:** the browser does the whole SMART on FHIR sign-in itself (public client, OAuth 2 with PKCE, no secret). It trades the code for a short-lived token, reads `Patient`, `MedicationRequest` and `AllergyIntolerance` directly from the health system, and drops the token. Footbridge's server only looks up a health system's public sign-in addresses (`/api/mychart/auth`) and the list of Epic health systems (`/api/mychart/orgs`); it never sees the records.
- **Return page:** `/mychart/callback` is the only page allowed to contact other https servers (its Content-Security-Policy adds `https:` to `connect-src`); every other page stays locked to Footbridge.
- **Epic app:** "Footbridge", app 67715 at fhir.epic.com (USCDI v3 automatic distribution; read-only Patient, MedicationRequest, AllergyIntolerance). Client IDs are in `wrangler.toml`.
- **Going live:** while `EPIC_LIVE = "false"`, only Epic's test system with sample patients is offered. When the app is marked Ready in Epic and has propagated, set `EPIC_LIVE = "true"`: the health-system search turns on and the production client ID is used.

## Icons

`python3 scripts/make_icons.py` rebuilds every icon from one drawing: web app icons (night: cream bridge on navy, the default), a maskable icon with safe padding, apple-touch, favicon (SVG that switches to the day icon in light mode, plus PNG and ICO), the notification badge, and `assets/ios/` light, dark and tinted 1024px icons for a future App Store build.

## Document vault

Photos are shrunk on the device (longest side 2000 px, JPEG), PDFs can be up to 1.3 MB. Each file is encrypted with the circle's key, bound to the circle and document id, and stored in the `docs` table; titles and file types live in the circle's encrypted data. Limits: about 1.35 MB per document and 60 documents per circle (D1 rows max out at 2 MB). Deleting a circle deletes its documents.

## Who sees what: a key per section (encryption version 2)

Each person's data is split into sections, each with its own AES-256 key: **core** (calendar, medicines, messages, team plan), **care** (care info, contacts, portals), **docs** (document vault) and **money** (expenses). See `SECTION_FIELDS` in `public/js/api.js`.

- **Devices:** each device makes an ECDH P-256 key pair on first sign-in (private half not exportable, kept in IndexedDB). Section keys are wrapped for a device's public key (`wrapFor` in `vault.js`) and stored in the `keyring` table.
- **Access:** `members.sections` says what each person may see; the server only accepts key hand-offs that match it and refuses documents without `docs`. Owners and caregivers change it under Care team → Change access.
- **New keys:** turning a section off, removing someone, or someone leaving gives those sections a new key ("epoch"), handed only to devices that still have access, then old keys are deleted. The `epochs` table makes sure only one person creates each new key. A device never writes a section with an older key than it was last saved with.
- **New devices:** approved from another device of the same person after comparing a 6-digit code, or unlocked with the recovery code (owners and caregivers), or a new invite.
- **Recovery code:** the private half of a recovery key pair; its public half is stored with the circle so new keys can be handed to it without the code. "Make a new recovery code" replaces it.
- **Documents:** each file has its own key, stored inside the encrypted Documents section, so new section keys don't require re-encrypting files.
- **Upgrade from version 1:** the first owner or caregiver to open an old circle upgrades it and gets a new recovery code. Other devices that held the old key pick up their section keys from a bundle sealed with it, until the first time anyone loses access.

## Notifications, layouts, requests, everyone's calendar

- **Push notifications** (`public/sw.js`, `push` in `public/js/live.js`, push routes in `src/worker.js`): the app encrypts every notification itself for each browser subscription (RFC 8291 `aes128gcm`, `encryptPush` in `vault.js`), and the server only forwards ciphertext signed with its VAPID key (made once and kept in `settings`). Sent right away: Team plan claims and changes, a caregiver handoff (to the person it's for, and back to the sender when accepted), messages, requests from the person cared for, kids' quick messages. Scheduled ahead (next 7 days, kept in `push_queue`, sent by the every-minute cron trigger): medicine reminders to the person's own device, missed-dose alerts to caregivers (cancelled when the dose is marked), appointment reminders, and a heads-up to the team a day before the week runs out. The server can't read the medicine list, so any open team device re-sends the set when something that affects reminders changes, and at least every 6 hours. They follow the Alerts tab's "app notification" switches. iPhone and iPad need Footbridge added to the Home Screen first (`manifest.webmanifest`).
- **Layouts** (Display & language): Simple, Standard, Advanced (30 days of medicine history, longer activity), or your own choice and order of tabs, per device.
- **Requests:** the person cared for can add a doctor visit, a visit or something else with simple prompts, and ask to move an appointment; caregivers see the request on Overview and move it or reply.
- **Everyone's calendar:** the Calendar tab's Everyone switch shows all the people you care for together and flags plans within 90 minutes of each other.
