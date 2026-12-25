# Changelog

All notable changes to Rundeo (until 1.13 called Tournament Organizer).
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow semver.

## [1.14.1] — 2026-12-25

### Added

- **A tutorial for the first tournament.** It goes along on the real screens, rings the control to use next and ends with a tournament you can keep. Start it from the home screen.
- **A bracket to play with on the home screen** — tap who wins and the yellow line runs on to the champion.

### Changed

- **Creating a tournament is one large button** that opens the form at once. Regattas moved to a small link beside it.

## [1.14.0] — 2026-12-25

### Changed

- **The app is now called Rundeo.** Your tournaments, settings and online addresses stay where they were, and old project files open as before.
- **A new look for the whole app** — court lines, a wide typeface and one rule: yellow marks the winner's way through the bracket. Light and dark.
- **The bracket draws the winner's line** from the first match to the title, on screen, on the audience screen and in the documents.
- Larger score boxes, a clearer audience screen, and pictures of each format when you create a tournament.

### Fixed

- The list of tournaments was squeezed on narrow phones.
- On the audience screen in dark colours, a team's name vanished while the mouse pointer rested on its row.

## [1.13.0] — 2026-12-24

### Added

- **Matches for places in a knockout** — a third place match, or matches for places 3–8. Choose it in the rules before the draw, or add it on the Bracket screen while the cup is already being played.

## [1.12.0] — 2026-12-24

### Changed

- **The spectator screen shows everything the event page shows** — flags and the countdown on the water, results, standings, timetable, notices, protests, entries, bracket and rules. It turns through them by itself, also without internet.
- **Results also list races that are not approved yet**, marked as unofficial, on the event page and on the spectator screen.

## [1.11.0] — 2026-12-24

### Added

- **Several classes in one starting sequence** — the committee panel starts empty: add a sequence, tick the races in it, then start it.
- **Breaks in the regatta timetable**, for example for lunch. Only the first warning signal of a day and the first after a break have an hour; the other races follow the one before them.
- **Notices from the panel and of several kinds** — notice to competitors, change to the sailing instructions, event information, weather, other. The app has its own notice board screen.
- Two boats can change places in the panel before the race is closed, and the panel has a log out button.

### Changed

- **A finish closed in the panel is entered as the result at once** and waits to be approved, changed or cleared. The public page and the spectators' screen show it as a result only after approval.
- Race results show the place, or the code of a boat without one, and always the points, also for OCS.
- PDFs on the public page look like the app's own preview: its colours, header and rounded tables.
- Every flag comes with its letter or name and what it means. Class flags are white with the first letter of the class, the others keep their shape.

### Fixed

- The series screen kept loading and never showed its table.

## [1.10.0] — 2026-12-24

### Added

- **Regatta timetable** — every class in one order, split into days, with starting signals, time limits and moving of races.
- **Race committee panel** on the website — starts, flags, a shared finish line for several classes, early starts, who is afloat and a log. Opens with a password set in the app, works without signal and shows the public page what happens as it happens.
- **Finish record import** — results become official only in the app, where the record can be corrected first. Early starts stay private until then.
- **Protests** — filed in the app or online with the boat's own code, with protest time, hearings and decisions that change the result.
- **Notice board** and your own PDF files (notice of race, sailing instructions) on the public page.
- Crew size for each class and a role for each person aboard; any number of classes when creating a regatta.
- **Race office** — entries sent from the public page and accepted in the app, and a check of fees, licences and papers.
- **Separate passwords** for the race committee, the protest committee and the race office. Each sees only its own work.
- **Handicap racing** — time on time, Portsmouth and time on distance, with places counted from the start and finish times.
- **Categories, club standings and a series of regattas**, counted from the same races.
- **Import of an entry list** from Excel or CSV, and crew changes that apply from a chosen race.
- **Second finish record** from another device, compared with the main one, and a finishing window that scores late boats DNF.
- **Phone notifications** about postponements and notices for those who turn them on.
- **Prize list and certificates**, a printed hearing schedule, and a history of every changed result.
- Hearings with witnesses, requests to correct a score, numbered notices, and results marked provisional or final with the time.
- The committee panel, protests and notices also work for duel regattas.

### Changed

- Results and entries are shown by class, one row for each boat.
- New look of the documents. PDFs from the website use the event's colours and logo.

### Fixed

- After a disqualification the race list skipped the place of the boat that was taken out.
- A result that could not be sent for lack of internet is now sent when the connection returns.

## [1.9.0] — 2026-12-23

### Added

- **Regattas** — classes, fleet races, discards, letter scores and duel regattas, from setup to the published page.
- **Event details can be edited after creation** — name, venue and dates, under *Look and details*.
- **Regulations online** — the rules you write are printed as a document and shown as a page of the public site.
- **Online page header preview** in the app, and a button that opens the published page.
- Both accent colours now reach the public page, where they are adjusted to stay readable in light and dark mode.

### Changed

- Simpler navigation, settings and setup screens, readable on a phone and in the dark theme.
- The document preview shows the regatta's own table, or its start list before the first race.
- Logos keep their proportions online, and "Do not show" hides the logo there too.
- The bracket is drawn by one shared component in the app, in documents and online.

### Fixed

- Background, text, line and row colours were offered but never used in documents.
- Long regulations and inserted pictures were cut off when saved.
- Line breaks in notes were lost.
- The document footer could cover the last lines of a full page.
- File names dropped Polish letters ("Łódź Cup" became "d-cup").
- Ranking, tie-break, Swiss, double-elimination and scoring errors, now covered by tests that check the results themselves.

## [1.8.2] — 2026-11-17

### Added

- **One bracket everywhere** — the same drabinki component renders identically in the app (Bracket tab), in Documents/PDF, and on the public online preview page. Single Elimination, Double Elimination and Groups → Knockout all supported online, read-only.
- Published snapshot now includes `bracket` data (placed tree, nodes, links, rounds, geometry) so the public page can draw the bracket.

### Fixed

- Removed the standalone document-only bracket implementation; documents now use the same `renderBracketHtml` as the on-screen canvas.

## [1.8.0] — 2026-11-10

### Fixed

- Restored the complete tournament creation wizard so standard tournament setup,
  mode selection, presets, settings and validation remain available.
- Added the missing sailing preset definitions and corrected the catalogue test
  to match the three sailing formats present in the current code.
- Completed the release notes and changelog metadata for version 1.8.0.

### Note

- The sailing creation screen remains unfinished; this release does not claim
  that the sailing setup flow is complete.

## [1.7.2] — 2026-10-04

The public page stops speaking only English. Everything the site says — headings,
statuses, the documents, the metadata a search engine reads, even the "3 hours ago"
on a page left open all evening — now reads in the language you publish in.

### Added

- **The public page speaks your language.** Publish in **English, Polish, German or
  Spanish** and the page is written in it: navigation, statuses (*Played*, *Rozegrany*,
  *Gespielt*, *Jugado*), standings columns, empty states, the documents page, the print
  sheets, the PDF and CSV headings, and the title and description a search engine reads.
  `<html lang>` and `og:locale` follow the event.
- **Dates in your calendar, not the server's.** Kick-off times and dates are written the
  way your language writes them — `2 paź 2026`, `2. Okt. 2026`, `2 oct 2026`,
  `2 Oct 2026` — always in UTC, exactly as you entered them.
- **A page with no event still answers in your language.** The 404 and the site root
  follow the reader's own browser language, and English when nothing else is asked for.

### Fixed

- **Words are translated, not pluralised.** A team is no longer "Teams" in a language
  that inflects the word: Polish says *Drużyny*, German *Mannschaften*. The same applies
  to "Courts" in the schedule description, which used to produce "Plätzs" in German.

### Compatibility

- Events published before this release keep their English page: a snapshot without a
  language, or in one nobody has written yet, reads in English rather than showing a
  raw label. No re-sending is required.

## [1.7.1] — 2026-10-04

Everything 1.7.0 set up, finished: results now reach the page without being pushed,
and the page carries the organizer's own name, colours and logo — plus real PDF
documents.

### Added

- **Results publish themselves.** While sharing is on, a result entered in the app
  reaches the public page by itself, a few seconds after you stop typing. The button
  on **Online preview** still sends them again on demand, and the page says so.
- **Your logo, on the page and on the share card.** A logo set in Branding is shrunk
  and published with the event, so the public page shows it and a shared link has an
  image instead of a blank card.
- **Your wording, your colours.** The event title, competition line, edition, note
  and accent colour from Branding are published too — the page takes the accent for
  its tabs and links, and shows the title you gave the event.
- **Real PDF documents.** Every document is now a PDF as well as a CSV: standings,
  fixtures or matches, participants and an event summary, each a one-page file with
  the event's details at the top, generated by the site itself.
- **The page is written in the organizer's language** wherever the desktop app sends
  its vocabulary, and every document names the sport the way the organizer does.

### Fixed

- **The APK build could package yesterday's app.** A Gradle daemon left over from an
  earlier build kept the Android assets locked, the copy of the new web bundle failed
  quietly, and the build reported success while shipping the previous bundle. The
  build now stops such a daemon first and fails loudly if the file inside the APK is
  not the one that was just built.

## [1.7.0] — 2026-10-04

A release about the **public page**: the link you share now reads like the same
product as the app that produced it, tells a spectator whether the event is live,
and hands over paperwork they can actually use.

### Added

- **An event, not just a page.** The first thing on every public page is the event:
  its name, its sport, its format, its dates and venue, whether it is a tournament
  or a league, and whether it is live, about to start, in progress or finished.
- **Live states a spectator can trust.** A match being scored reads as *Live*, one
  whose kick-off has passed reads as *Delayed*, and one stopped mid-way reads as
  *Interrupted* — and the page says how long ago the results were updated.
- **A league is not a tournament.** A league gets a table, its fixtures grouped by
  round or matchday, and no bracket; a knockout gets its bracket and no table. The
  page works out which it is from the event's own format.
- **Documents to take away.** Every published event has a documents page: the
  standings, the fixture list, the participants and an event summary as CSV files
  that open in any spreadsheet, plus a clean print sheet for the browser's own
  "save as PDF". Only documents the event can fill are offered.
- **A print sheet that prints.** Printing a public page gives the standings, the
  bracket or the fixtures on white paper, without the navigation or the buttons.

### Changed

- **Wording.** Counted words are pluralised properly — "Matches", never "Matchses" —
  a league's table is called a table, and its fixtures are called fixtures. Every page
  carries its own description, so no two pages of one event read identically to a
  search engine.
- **Mobile and dark mode.** Wider tables scroll inside their own frame instead of
  stretching the page, the current match is readable at arm's length, and the page
  follows a phone that prefers a dark screen.
- **Live updates degrade honestly.** If the event stream drops, the page says the
  update is on a slower footing and keeps refreshing by polling, rather than leaving
  a "Live" dot that quietly stopped meaning anything.

### Fixed

- **A league was handed a bracket.** Any event with matches outside a group — which
  every round robin is — offered a "bracket" page built from its own matchdays. The
  page now follows the event's format instead of the shape of its data.

## [1.6.0] — 2026-10-04

A release about *sharing*, and about the app staying the only place that decides
anything. A tournament can be published to a website for spectators to follow
live, and taken down again — without ever leaving the organizer's computer first.

### Added

- **Online preview, off by default.** One button turns it on, and nothing is sent
  until you press it. An accidental publish is visible to the whole internet;
  a tournament run on one laptop has no business being online at all.
- **Nothing to type before the first publish.** No address, no account and no
  token to paste: the site and the publish key already ship with the app. Anyone
  running their own website can still set their own token, and it wins.
- **The link is the event's name, shown before you commit.** You never type an
  address, and the address that will be created is on screen before anything is
  sent. If a name is already taken, a few more characters are added automatically.
- **Two levels of visibility.** *Anyone with the link* — shareable but never
  advertised. *Anyone, including search engines* — for an event you want found.
  Changing it while the link is live is pushed at once, rather than waiting for
  the next update.
- **The link stays yours until you delete it.** Results stay published — through
  app restarts and site restarts — until you press *Delete link*, which takes the
  page down immediately instead of quietly serving results that are no longer true.
- **A link that does not move.** Renaming the tournament leaves the published
  address exactly as it was handed out, and *Delete link* revokes precisely that one.
- **Copy, and a QR code.** The link goes to the clipboard in one press, and can
  be shown as a QR code for a phone or a sheet of paper.
- **The website draws, the app decides.** The public site renders a precomputed
  snapshot and never calculates a table of its own, so a rule you change cannot
  make two screens disagree.
- **Only what belongs on a match sheet.** Participants, results and standings go
  out. Your tags, audit history and tournament rules stay on your machine.
- **A site with no publish token says so.** Instead of a generic failure, the app
  reports that sharing is switched off there, which no retry could fix.

### Fixed

- **Published results no longer vanish.** The site kept the live event only in
  the memory of one server instance, so a restart made every organizer's link
  404 for no reason they could act on. It is stored durably now, which is what
  "shared until I delete it" has to mean.

## [1.5.0] — 2026-10-02

A release about what happens *during* an event, and about the app saying what
each sport actually calls things.

### Added

- **Live scorer.** A dedicated screen for entering a match as it is played: one
  tap for a point, the set ends by itself at the threshold, and the result is
  written straight to the match. No more typing a final score after the fact.
- **Sets and points, per match.** New rule group covering points per set, sets to
  win the match, and the two-clear-points rule. Sports without sets (football,
  chess) set the threshold to 0 and the score stays one running total.
- **Discipline-aware setup.** The wizard now starts from the sport: football
  arrives with 3/1/0 and a penalty draw rule, volleyball with 25 points, three
  sets and no draws, chess with ½-point draws and Buchholz. Every value stays
  editable afterwards.
- **Seasons and series.** A season screen that groups several events into one
  running table, so a league can be read across its rounds.
- **Regulations.** The tournament rules as a document of their own, printable
  next to the results or on their own sheet.
- **Document titles and file names.** Standings, match list, schedule, bracket
  and groups can each be renamed, with a document title, a base file name, a
  date format and a time format that apply to everything printed.

### Changed

- **Neutral venue wording.** A place is a "court", "table", "pitch" or "board"
  depending on the discipline, instead of one word for every sport. The
  underlying value stays neutral, so saved files and QR deep links are unchanged.
- The version shown in the app still comes from `package.json` alone; this
  release follows the same single-source rule as 1.4.2.

## [1.4.2] — 2026-10-01

Version housekeeping. No user-visible change to the app: everything that
disagreed about the version now agrees.

### Fixed

- **One version string everywhere.** `1.4.01` is not valid semver. Build tools
  parse it as `1.4.1`, so every downloaded file, the installer's version
  resource and Windows' list of installed programs all said 1.4.1, while the app
  itself printed `1.4.01` in Settings and in the footer. The version is now the
  canonical `1.4.2` in `package.json`, and everything reads from there.
- **The Android version is no longer a second, hand-maintained copy.**
  `versionName` and `versionCode` are both derived from `package.json`, so the
  phone build cannot drift from the desktop build again.
- **`versionCode` now rises with the version.** It was pinned to `1`, so an
  update over an already-installed 1.4.x APK would have been rejected by Android
  for a lower version code. It is now computed as
  `major * 10000 + minor * 100 + patch`.
- **The version guard rejects leading zeros.** Both `check-version.mjs` and the
  release test accepted `1.4.01` under a plain `x.y.z` pattern, which is exactly
  how this slipped through. They now require canonical semver.

## [1.4.01] — 2026-10-01

A UI-only pass: text that escaped its box, an incomplete dark theme, and cramped
layouts on small screens. No behaviour or feature changed.

### Fixed

- **Text no longer pushes the layout sideways.** Flex and grid children are now
  allowed to shrink below their content, long unbroken tokens break instead of
  widening a card, and the page itself can no longer scroll horizontally. Team and
  player names now wrap rather than being truncated to an ellipsis — the name is
  the thing you are scanning for, so it stays readable.
- **Long German labels fit.** The label column beside a rule, a preset or a
  glossary entry is a fixed 132px track with an unshrinkable value column, which
  pushed the page sideways with strings like "Rückgängig" or "Niedriglage ist
  Schluss". Undo / Redo / Save / Settings now have their own scrollable row on a
  phone instead of sitting beside the brand.
- **Primary actions stay reachable.** The foot bar on a phone was
  `nowrap` + sideways scroll, so "Continue" could sit off-screen with nothing to
  show it was there. It wraps now.
- **Page and panel headers stack on a phone.** Titles were being squeezed to one
  word per line by the action buttons beside them.
- **The dark theme covers the states a token swap cannot reach.** Hover,
  disabled, selected and ghost states on buttons, pills, chips, cards and
  inputs were still using light-mode colours; scrollbars stayed light grey.
- **The support note was grey-on-grey in dark mode** — it referenced a `--fg`
  token that never existed, so it fell back to a hard-coded `#444`.
- **The drop-down chevron rendered as a huge triangle in dark mode.** `background`
  is a shorthand and was resetting the gradient's size and position; the chevron
  is now drawn from a token so the theme never re-declares it.

### Changed

- Cards, mode pickers and preset grids collapse to one column on a phone; the
  document preview is sized to the viewport instead of a fixed 620px.
- Narrow-screen rules for selectors declared late in the stylesheet moved to the
  end of the file: a media query adds no specificity, so an override written
  before the base rule silently did nothing.

## [1.4.0] — 2026-09-30

### Changed

- **Tournament Organizer is now completely free and always will be.** There is no Pro
  edition, no licence key, no activation, no subscription and no payment anywhere in the
  app. Version 1.3.0 introduced a paid edition; this release removes it. Nothing that
  worked behind a paywall in 1.2.0 is behind one now.
  - Kiosk display and LAN sync — which 1.3.0 put behind the paywall — are free again.
  - Removed: the Pro feature registry, the Pro gates in the UI, the licence screen and
    its Settings entry, the licence check at startup, the checkout and payment wiring,
    the licence-signing server and its scripts.
  - Existing Pro licences simply stop mattering. Nothing is checked, so there is nothing
    to enter and nothing to reclaim.
- **Support instead of a paywall.** If you would like to support development, there is an
  optional one-line note on the Home screen and in Settings → About. It links to a
  support page, it is never a modal, never blocks anything, has one dismiss button and
  reappears only after 90 days. It is written out of the box: no support link appears
  until you configure one in `src/support.ts`.

### Fixed

- `display.kiosk` and `sync.lan` are advertised as available again, matching what the
  build actually does — 1.3.0 claimed them as paid features that were never shipped.

## [1.3.0] — 2026-09-28

### Added

- **The same app on Android.** One codebase, two builds: the Electron app for the desktop and
  an APK for the phone, carrying the same engine, screens, documents, four languages and
  version number. The Android project (`android/`, Capacitor) wraps the shared web bundle in a
  small native shell; `npm run android:apk` produces a signed
  `release/Tournament-Organizer-1.3.0-android-release.apk`.
  - Printing and PDF use Android's print dialog (*Save as PDF*), backups and CSV use the
    system file picker — the same documents as on the desktop.
  - The hardware back button walks out of a screen; at Home it closes the app.
  - Phone layout: scrollable navigation row, thumb-sized buttons, action bar pinned to the
    bottom, safe-area aware.
  - `version:check` now also verifies `android/app/build.gradle`, so the two builds can never
    be published as different versions.
- **The bracket as a drawing.** A single-elimination bracket is now spread out as a
  bracket “spider” — rounds as columns, matches as boxes, connector lines between
  them, the winner marked and the champion called out. The same drawing appears on
  the Bracket screen and in the printed document (on its own landscape page), so
  the picture you see is the picture you print.
- **Final result for knockout events.** A bracket is won by being the last one
  standing, so a points table would be noise. Where points decide something — a
  league, a round robin, Swiss, a group stage — the table is still there; in a
  knockout you get the champion, the runner-up and third place instead, on the
  Standings screen, on the Overview card, on the hall display and in the document
  (*Final result* replaces the standings table).
- **Four languages — English, Polish, German, Spanish.** The whole interface, every
  message the engine produces (validation, import, LAN sharing, deep links) and
  every printed document now speak the selected language.
- **Language switch** in Settings → Appearance, with “System” plus the four
  languages by endonym. The choice is saved with the project preferences, applies
  immediately (no restart, no internet) and is used for documents and exports
  as well.
- **Localized dates** in every document: month and weekday names, date order and
  separators follow the language. English stays day-first (“14 Mar 2026”).

### Changed

- **QR codes are parked.** The check-in, match and station codes are being
  reworked; the QR screen is hidden from the navigation and shows “coming soon”
  instead. Nothing else is affected — the codes return in a later version.
- **No bracket without a knockout stage.** The Bracket screen only appears for
  single elimination, double elimination and groups + knockout. In a league every
  match is on the Results screen and the table is on Standings, which is where
  they belong.
- One dictionary (`src/i18n/`) is the single source of truth: `en` is canonical
  and the other three are typed against it, so a missing or misspelled key fails
  the build instead of leaking a raw key into the UI.
- Tables that used to hold ready-made English text (place types, document kinds,
  status words, tie-break names) now hold dictionary keys and are translated at
  render time, so they follow a language switch made in the same session.
- Round names are written in the language active when the bracket is generated —
  they are project data, stored in the file and printed on paper. The grand final
  is identified by its round number, so no engine logic depends on a name.
- The document's own language (`lang`) now follows the selected language, so screen
  readers and hyphenation match what is on screen.

### Fixed

- Stray English left in printed documents: the round-table headers (“No. / Home /
  Score / Away / Status”), the “Notes” heading, the “Generated … at …” line and the
  `lang` of the document itself. CSV headers for knockout exports are localized too.
- Privacy, README and launch-page wording now describes local-network sharing
  accurately: it is optional, off by default and stays inside your own Wi-Fi, and
  nothing ever reaches a server. The user guide documents the Output & branding
  screen and the language switch.

### Known limitations

- The project history (the audit log at the bottom of the Overview screen) keeps
  its technical entries, e.g. `result.edit Anna-Bob`; they are a log, not copy.
- Round names and group names created in an earlier version keep the language
  they were generated in until the bracket is generated again.

## [1.2.0] — 2026-09-28

Tournament paperwork: branded, print-ready documents instead of a generic summary
page. Everything is still produced on the machine — no service, no account.

### Added

- **Output & branding screen** (was "Export") — pick what to produce, see a live
  preview of the finished page, then save it as PDF, print it, or save the same
  document as CSV. The preview is the exact document that gets printed.
- **Six export variants** — standings, match list, schedule/timetable, bracket,
  group tables, and an organizer pack (event information + table + match list +
  timetable + bracket in one document).
- **Real PDF export** — the document is rendered by the app and written as an A4
  PDF with repeating table headers, a running footer and "Page X of Y". In a
  browser the same document goes to the print dialog instead.
- **Branding** — event title, competition subtitle, season/edition label, event
  logo, optional sponsor logo, header line, footer text, a notes/disclaimer
  block and an accent colour. Branding is part of the project: it is saved,
  exported, synced and used by every document.
- **Timetable export** — one table per event day, ordered by time and then by
  court/table, with the match number that the referee sheets use.
- **Group output** — a table and a match list per group, each group starting on
  its own page, plus a qualifiers list derived from the group tables.
- **Standings extras** — an optional Buchholz column, a compact table for narrow
  paper, withdrawn participants marked, and the tie-break order printed under
  every table so a disputed position can be settled from the paper.
- **Match list extras** — consecutive match numbers, walkovers naming the winner,
  unplayed matches shown as “–” and byes left out entirely.

### Changed

- The match list, standings and bracket are generated by one deterministic
  output model, so the same project always produces the same document.

## [1.1.0] — 2026-09-27

Event operations: run a venue, not just a bracket. Everything stays local — no cloud,
no account, no internet.

### Added

- **Display Mode** — a big read-only screen for a projector or TV: current match, next
  match, top five, venue and live clock. Opens in a second window (`#display`) or
  full screen, updates automatically, and never exposes organizer controls.
- **QR codes** — check-in codes per participant, a code per match and per station,
  generated on the machine with no service involved. Scanning one opens the desktop app
  directly on that participant, match or place; unknown codes explain themselves.
- **Venue scheduling** — define courts, tables, stations, boards or lanes, give each
  match a place, a start time and a duration. Double bookings and removed places are
  reported as conflicts, and a deterministic planner fills free slots without overlaps.
- **Group → knockout preview** — the next stage is planned and shown first (qualifiers,
  seeding order, resulting bracket) and only created after confirmation; cancelling
  changes nothing.
- **LAN sync** — opt-in sharing on the local network: one device shares the project over
  `http://<ip>:8971`, others pull or push. Merges are per match, last edit wins, ties keep
  the local copy, brackets are recomputed after every merge, and each merge is undoable.
  A UDP beacon helps devices find each other; typing the address also works.
- Result edits are now timestamped, which is what makes conflict-aware LAN merges possible.

### Changed

- **Interface refresh — one design language across the app.** A shared set of UI
  primitives (page header, panel, alert, field, toolbar, table, empty state) now backs every
  screen, so headings, spacing, button styles and status colours are identical everywhere.
- One clear main action per screen; secondary actions moved into a footer bar or a
  disclosure. Match entry went from eight controls per match to a score box, one Save and an
  “Other outcomes” section (draw, extra time, walkover, not finished, interrupted, reset).
- Match states are now written in plain language (“Played”, “Not finished”, “After extra
  time”) instead of raw engine values, and a correction announces that later rounds were
  recomputed.
- Home got a single dominant action and a scannable project table (format, players, last
  change); the wizard shows its three steps, groups the inputs and previews the result before
  creating; Export separates backup, spreadsheet files and printing.
- Tables are aligned and readable: right-aligned numbers, tabular figures, row hover, clear
  selected rows, always-visible row actions, visible keyboard focus.
- Display Mode reads better from a distance and hides organizer controls entirely in the
  projector window.
- Project files may contain an optional `resources` list; older files without it open
  unchanged.
- `Standings` no longer seeds the knockout in one click — it now shows a preview first.

## [1.0.0] — 2026-09-27

First public release.

### Added

- Release packaging with electron-builder: NSIS installer (Windows), DMG (macOS), AppImage (Linux);
  artifacts named `Tournament-Organizer-<version>-<os>-<arch>.*`.
- App version displayed in-app (Home footer, Settings → About) and injected at build time
  from `package.json`.
- First-run "Get started in 3 steps" guidance on Home.
- Helpful empty states on Overview, Players, Results, Bracket and Export screens.
- Crash safety: React error boundary with recovery actions instead of a white screen.
- Save-failure banner: local autosave errors are surfaced, never silent.
- Startup robustness: single-instance lock, remembered window size/position,
  friendly fallback page if the interface cannot load.
- Settings → About (name, version, edition, data/privacy statement, license).
- Dark theme now actually applies (previously stored but unused).
- Free/Pro feature-boundary module (`src/engine/features.ts`) with tests — all
  current features are free; Pro ids reserved for future use, no payments/accounts.
- Documentation: user guide (`docs/USER_GUIDE.md`), release checklist (`docs/RELEASE.md`),
  changelog, MIT license.
- App icon (generated deterministically by `build/make-icon.ps1`) and HTML favicon.

### Changed

- File open/save errors from the desktop shell return plain-language messages instead of
  raw IPC failures.
- Recent-projects list refreshes immediately after delete.
- `npm run dist` now runs tests + build before packaging; `npm run start` runs a
  packaged-like build locally.

### Fixed

- Guard oscillation in losers-bracket recompute (occupant-only swaps were reverted by
  re-resolve, clearing results in a loop).
- Fully-resolved derived matches kept placeholder `bye` status and auto-advanced with a
  null winner; now converted to `scheduled`.

## [0.1.0] — 2026-09-26

Internal pre-release: engine, all formats, undo/redo, autosave, import/export, tests.
