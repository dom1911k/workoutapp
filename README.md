# Rack

A personal Android app for training in a home gym, eating enough at regular times, and steering
both by phase (getting back into it, cutting, maintaining, building). One person, one Pixel. It
works offline. If you switch it on, a laptop shares the data through your own Google Drive.

The full description is in [`docs/SPEC.md`](docs/SPEC.md). The drawings of the look are in
[`docs/redesign.html`](docs/redesign.html) (download it and open it in a browser). How the weekly
review steers 8 made-up people over 16 weeks, and how the weights grow with light dumbbells:
[`docs/simulation.md`](docs/simulation.md). Ideas for later: [`docs/IDEAS.md`](docs/IDEAS.md).

| Stage | What | State |
|---|---|---|
| 0 | Foundation, look, phone tests, mock-ups | done |
| 1a | Train | done |
| 1b | First eating and weighing | done |
| 2 | Eat | done |
| 3 | Steer | done |
| 4 | AI helper (plus “Ask in the Claude app”) | done |
| 5 | Look back | done |
| 6 | Leftovers, shopping list, other activities, home screen widget | done |
| 7 | The laptop: Rack as a website, synced through Google Drive | done |
| 8 | One thing now: a new look and a calmer Today ([`docs/REDESIGN_PROMPT.md`](docs/REDESIGN_PROMPT.md)) | done |
| 9 | Fixes, a calmer end of the day, and the last features before the 4 weeks | done |
| 10 | The first weeks: light dumbbells, logging food, and checks that live through them | done |

## Install on the phone

1. Open the newest release on the phone: this repository → **Releases**.
2. Tap `Rack-v….apk`, open the download and tap **Install**. Android asks once to allow installs
   from your browser.

The AI helper works through the Claude app (install it and sign in): each AI button has
**Ask in the Claude app**, and the answer comes back with **Paste Claude’s answer**. An API key
from platform.claude.com is an optional extra (**Settings → AI helper**), paid separately; it
stays on the phone, encrypted by Android.

After that, updates come from inside the app: a quiet card on **Today** when a new version
exists, or **Settings → App updates → Check**. Android asks once more, this time to allow Rack to
install updates. Never uninstall to update: that deletes your data.

## On the laptop

Set it up once with [`docs/google-setup.md`](docs/google-setup.md) (about 15 minutes). Then connect
the phone under **Settings → Laptop** and open https://dom1911k.github.io/workoutapp/ in Chrome. The
website holds only the program; your data stays on your devices and in your own Drive. It's
published after each release, or by hand: **Actions** → **Website** → **Run workflow**.

## Make a release

One-time setup: Android only installs an update signed with the same key as the installed app.
Rack has its own key (`rack-release.jks`, alias `rack`), kept outside this repository. Add two
secrets to this repository (**Settings → Secrets and variables → Actions → New repository
secret**): `ANDROID_KEYSTORE_BASE64` (the key file as base64 text) and `ANDROID_KEYSTORE_PASSWORD`.
Keep the key file and its password somewhere safe for good: without them, no update can be
installed over the app, and GitHub never shows a secret again.

Then for every release:

1. Repository → **Actions** → **Android release** → **Run workflow**.
2. Type a version higher than the last one, e.g. `0.2.0`.
3. After about 5 minutes the APK is on the **Releases** page, and the app offers the update.

## Food database

Search works offline from the German food database, which is part of the app: Max Rubner-Institut
(2025): Bundeslebensmittelschlüssel (BLS), Version 4.0, https://doi.org/10.25826/Data20251217-134202-0,
licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `src/data/bls-4.0.json` is
shortened to the names and 8 of the 138 values per food; `scripts/food-data.mjs` makes it from the
official file. Scanned packs come from Open Food Facts (ODbL).

## Restore a backup

Rack writes a backup every day to `Documents/Rack/Backups` (the last 7 days) and
**Send backup** puts a copy on Drive or in a mail.

- **Same phone:** Settings → Data and backup → tap a backup under Restore.
- **New phone, or after reinstalling:** install Rack, then Settings → Data and backup →
  **Choose a backup file…** and pick the newest `rack-….json` from `Documents/Rack/Backups`,
  Drive or your mail. (After a reinstall Android hides the old backup folder from the app, which
  is why it goes through the file picker.)

Restoring replaces everything in the app. What was there before is saved first as a
`before-restore-….json` file in the same folder.

## For development

```bash
npm install
npm run dev          # the app in a browser (the phone-only parts are switched off)
npm test             # unit tests
npm run screens      # screenshots at Pixel 9 size, light and dark, into .cache/screens
npm run synccheck    # phone → pretend Google Drive → website and back, in two browsers
npm run simulation   # the weekly review on 8 made-up people, written to docs/simulation.md
```

The rules (training, food, steering) live in `src/engine` as plain functions, and every number
from the spec is in `src/engine/tuning.ts`. Android code is in `android/app/src/main/java`.
Nothing personal is ever committed: no weights, records, photos, exports, backups or API keys.
