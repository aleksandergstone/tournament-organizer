# Rundeo

**Run your tournament on your own computer.** A free desktop app for the people who organise
cups, leagues, club nights and regattas: create the bracket, enter results as they happen, print final
standings — **offline, without an account, on your own machine.**

[![CI](https://github.com/aleksandergstone/tournament-organizer/actions/workflows/ci.yml/badge.svg)](https://github.com/aleksandergstone/tournament-organizer/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/aleksandergstone/tournament-organizer?label=release)](https://github.com/aleksandergstone/tournament-organizer/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[⬇ Download the latest release](https://github.com/aleksandergstone/tournament-organizer/releases/latest)** ·
Windows · macOS · Linux · Android · MIT licensed

## What it does

- **Nine competition formats** — single elimination, double elimination (winners + losers
  bracket, grand final, conditional reset), round robin, Swiss, groups + knockout, league
  season, team and individual match events, custom schedule.
- **Brackets that stay correct** — change a result and the bracket recomputes: winners advance,
  results that became impossible are cleared instead of silently kept.
- **A bracket you can read at a glance** — the single-elimination bracket is drawn as a
  “spider”: rounds as columns, the winner's line in yellow all the way to the title. The same picture
  prints on its own page.
- **Result entry made for a venue** — two score fields and a button, plus walkover, unfinished
  and interrupted states, and keyboard navigation (`j`/`k`, `/`, `Enter`).
- **Standings with your rules** — points, tiebreak order, group tables, and qualifier selection
  that seeds the knockout stage. A knockout event has no points table, so it shows the final
  result instead: champion, runner-up, third place.
- **Offline and local-first** — no account, no cloud, no telemetry. Autosave to the device,
  export one portable `.top.json` file you own.
- **Recovery built in** — undo/redo, validated import, CSV export and a print sheet.
- **Four languages** — English, Polish, German and Spanish. The switch is in
  Settings → Appearance, and the printed documents follow it: headings, column names, status
  words and dates all come out in the chosen language.

## Screens

Real screens from the app with a demo tournament. The film and more pictures are on
[tooboxplatform.online](https://tooboxplatform.online/).

Only need a bracket? Make one in the browser: [bracket maker](https://tooboxplatform.online/en/bracket-maker), nothing to install.

| | |
|---|---|
| ![Bracket with the winners' lines in yellow](docs/images/bracket.webp) | ![Entering a match result](docs/images/results.webp) |
| The bracket moves on after every result | Type both scores and press Enter |
| ![Audience screen in the hall](docs/images/display.webp) | ![Regatta table with race points](docs/images/series.webp) |
| The audience screen changes pages on its own | Regattas scored by the Racing Rules of Sailing |

## Getting started

1. **Create** a tournament — name, sport and format.
2. **Add participants** — one by one, or paste a whole list.
3. **Set rules and generate** — the schedule appears instantly.
4. **Enter results** — brackets and standings update by themselves.
5. **Export or print** — `.top.json` backup, CSV, or a print sheet.

Full walkthrough: **[User guide](docs/USER_GUIDE.md)** · **[Instrukcja po polsku](docs/INSTRUKCJA.md)**.

## Downloads

| Your system | File | Install |
|---|---|---|
| Windows (x64) | `Rundeo-<version>-win-x64.exe` | Run the installer, follow the prompts |
| macOS (Intel & Apple silicon) | `Rundeo-<version>-mac-<arch>.dmg` | Open the disk image, drag to Applications |
| Linux (x64) | `Rundeo-<version>-linux-x86_64.AppImage` | `chmod +x`, then run it |
| Android (phone & tablet, Android 7+) | `Rundeo-<version>-android-release.apk` | Copy the APK to the phone, allow installs from your file manager, tap it |

> **The desktop installers are not code-signed.** Windows shows “Unknown publisher” — choose
> *More info → Run anyway*. macOS needs right-click → *Open* the first time. This is expected
> for a free, unsigned release and does not affect how the app works.

### The same app on a phone

The Android build is the **same source code**, not a separate app: the same engine, the same
screens, the same documents, the same four languages, the same version number. It is built by
wrapping the shared web bundle in a small native shell, and the handful of things a phone
cannot do are handled by one bridge module (`src/engine/mobile-bridge.ts`):

- **Saving and printing** open Android's own dialogs — *Save as PDF* from the print dialog,
  the system file picker for backups and CSV.
- **The hardware back button** walks out of a screen; at the Home screen it closes the app.
- **Hosting a Wi-Fi share** needs the desktop app (a phone cannot open a listening port), so
  the phone pulls and pushes to a desktop by its address instead. That is the only thing the
  APK's single *internet* permission is for, and only when you start it.
- **Layout** adapts for thumbs: a scrollable navigation row, larger tap targets, and the
  action bar stuck to the bottom of the screen.

## Offline by design

Tournament data lives in the app's local storage on the computer where you created it. There is
no account and no analytics — nothing leaves your machine unless you export it yourself, turn on
the online page of an event, or share the project with your own devices over Wi-Fi.
See [PRIVACY.md](PRIVACY.md).

## Event operations (new in 1.1)

- **Display** — a big read-only screen for a projector or TV: current match, what is
  next, the top five and a live clock. Open it in a second window or full screen; it
  updates by itself and holds no organizer controls.
- **Schedule** — define your courts, tables or stations and put matches on them with a
  start time and a duration. Conflicts are listed, and *Fill free slots* plans a day
  without double-booking anything.
- **QR codes** — print check-in codes per participant, a code per match and per station.
  Scanning one opens the app on that exact participant or match. Codes are generated
  locally; nothing is uploaded.
- **Settings → Event operations** — share the project on the local network so a second
  or third device (referee, display, laptop) can receive or send it. No account, no
  internet; merges are per match, newest edit wins, and every merge is undoable.
- **Standings** — *Preview knockout stage* shows who advances, in what order, and the
  bracket that will be created. Nothing is created until you confirm.

Full walkthrough: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Support

- **Bug or idea:** open an issue in the repository (templates included).
- **Releases and downloads:** the repository's *Releases* page.
- **Which version am I running?** Settings → About.
- **Guides:** [user guide](docs/USER_GUIDE.md) · [release process](docs/RELEASE.md) ·
  [release notes](docs/releases/) · [changelog](CHANGELOG.md).

---

## For developers

### Requirements

Node.js 20+ (CI uses 22). Nothing else — the app is fully offline and has no
runtime dependencies.

### Run (development)

```powershell
cd "$env:USERPROFILE\Desktop\tournament-organizer"
npm.cmd ci         # reproducible install from package-lock.json
npm.cmd run dev    # http://localhost:5173
npm.cmd test       # engine + feature-boundary tests
```

Run the desktop shell against a dev server (two terminals):

```powershell
# terminal 1
npm.cmd run dev
# terminal 2 (auto-detects the dev server when no build exists)
npm.cmd run electron
```

Run the packaged-like build locally:

```powershell
npm.cmd run start    # build + electron
```

Shortcuts: `Ctrl+Z` undo · `Ctrl+Y` redo · `Ctrl+S` save · in Results: `j/k` move, `Enter` in score = save played, `/` search.

### Build & package a release

```powershell
npm.cmd run dist       # version:check + tests + build + electron-builder → release\
npm.cmd run dist:win   # Windows installer only
```

Artifacts land in `release/` with the naming convention
`Rundeo-<version>-<os>-<arch>.<ext>` (e.g. `Rundeo-1.0.0-win-x64.exe` NSIS installer).
See [docs/RELEASE.md](docs/RELEASE.md) for the full version-bump → publish checklist.

### Build the Android APK

One-time toolchain (JDK 21 + Android SDK, installed into `tools/`, nothing system-wide):

```powershell
npm.cmd run android:toolchain
```

Then, for every build:

```powershell
npm.cmd run android:apk          # signed release APK → release\Rundeo-<version>-android-release.apk
npm.cmd run android:apk:debug    # debug APK, no signing needed
```

The script builds the shared web bundle, copies it into `android/` with Capacitor, runs Gradle
and drops the APK next to the desktop installers. A release build is signed with
`android/to-release.keystore` — the keystore and `android/keystore.properties` are secrets and
are **not** in git; to build signed, create your own pair (below). `version:check` verifies that
`android/app/build.gradle` carries the same `versionName` as `package.json`, so the two builds
can never be published as different versions.

Without a keystore the release build still runs and produces an unsigned APK; for your own
phone, a debug APK installs just as well:

```powershell
# one-time, for your own signing key
tools\jdk21\bin\keytool.exe -genkeypair -v -keystore android\to-release.keystore `
  -alias tournament-organizer -keyalg RSA -keysize 2048 -validity 10950
# then fill android/keystore.properties:
#   storeFile=to-release.keystore
#   storePassword=…
#   keyAlias=tournament-organizer
#   keyPassword=…
```

- Version comes from `package.json` and is displayed in the app (Settings → About, Home footer).
  `npm run version:check` fails if package.json, CHANGELOG.md, the app build and artifact
  names ever disagree.
- `build/icon.png` + `build/icon.ico` are drawn from the logo SVG in the brand kit
  (the generated icons themselves are committed — CI needs them on Linux/macOS runners).
- Builds are reproducible from a clean checkout: `npm.cmd ci && npm.cmd run dist`.

### Repository & CI

- **CI** (`.github/workflows/ci.yml`): every push and pull request runs
  `npm run release:check` on Ubuntu and builds the Windows installer as an artifact.
- **Releases** (`.github/workflows/release.yml`): pushing a `v*` tag whose version matches
  `package.json` builds Windows/macOS/Linux artifacts and attaches them to the GitHub Release
  automatically. First-time setup: [docs/RELEASE.md § 0](docs/RELEASE.md).
- **One version source of truth**: `package.json` → injected into the UI at build time,
  embedded in release file names, mirrored by the CHANGELOG entry.
- Tracked: `src/`, `tests/`, `electron/`, `build/`, `docs/`, CI and config files.
  Ignored: `node_modules/`, `dist/`, `release/`, `logs/` (see `.gitignore`).

### Launch assets

- `site/` — an instant redirect to the main site, https://tooboxplatform.online
  (GitHub Pages via `.github/workflows/pages.yml`). It keeps the path and query,
  so an old `*.github.io/tournament-organizer/...` link lands on the same page on
  the main site. The real landing page lives in the `tournament-organizer-site`
  repo and is served from `/`; this folder holds no copy of it.
- `site/assets/screens/*.png` — screenshots captured from the real app by
  `npm run screenshots`: it builds the app, generates a demo tournament with the actual engine
  (`scripts/demo-fixture.ts`) and photographs real screens (`scripts/screenshots.cjs`).
  Re-run it whenever the UI changes; it never uses mockups.
- Public release notes live in `docs/releases/`, based on `docs/RELEASE_NOTES_TEMPLATE.md`.

### Engine rules (deterministic, UI-independent)

- Bracket slots carry provenance (`match.bracket.srcHome/srcAway`: winner-of / loser-of / seed).
  Every result edit runs full `recomputeBracket()`: derived slots re-resolve, stale
  downstream results are voided (never preserved), bye auto-advance only for
  generation-time manual byes.
- All result writes go through `recordResult()` (`src/engine/result.ts`): validates
  scores, rejects knockout draws explicitly, stamps occupant tag, recomputes.
- `computeStandings()` is pure (no input mutation): walkovers = points only (no
  free goals), unfinished/interrupted ignored, tiebreak order from rules + id fallback.
- Withdrawal ejects from unplayed matches (walkover, tagged `[withdrawal]`), keeps history.
- Double elim: WB + LB (fresh losers paired, then survivors vs new losers, WB-final
  loser awaits in last LB round) + Grand Final + Conditional Reset (only if L-side wins GF1).
- Import validates deeply (ids, dup ids, match shape, version 0–1), drops dangling
  matches with a warning, recomputes brackets on load; v0 migrates with warning.

### Data

- `localStorage` autosave (~800ms, failures surface as a banner — never silent);
  `.top.json` portable backup; standings/matches CSV; print stylesheet.
- The app is free. There is no Pro edition, no licence and no entitlement: every
  feature in `src/engine/features.ts` is declared `free`, `has()` reads no licence
  state, and no screen can be gated. `tests/free-and-support.test.ts` fails if a gate,
  a Pro badge or purchase wording reappears.
- Voluntary support is configured in one place, `src/support.ts`. The URL is empty by
  design, so nothing renders until a support page exists; when one is set, a small
  dismissible note appears on Home and in Settings only.

### Project layout

```
electron/     main.cjs (window state, file dialogs, single instance) + preload.cjs
src/engine/   pure domain logic (no UI, no I/O) — fully tested
src/state/    React store (history, autosave, settings)
src/ui/       screens
scripts/      version check, demo fixture, screenshot capture
site/         instant redirect to tooboxplatform.online (GitHub Pages)
tests/        vitest suites
docs/         user guide, release process, public release notes
build/        icon assets + icon generator
```
