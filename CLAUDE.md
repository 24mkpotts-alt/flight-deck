# Flight deck

A personal dashboard for one student: school, work schedule, focus timer and money. The whole planner is one self-contained file, `index.html`, with no build step. Edit it directly. The only companions are the phone app files (see Phone app), the campus map files (see Campus map) and `bible-data.js` for the Soul page (see Soul page and the Bible readings), and the page works without them.

This project started in a claude.ai chat. This file carries over what was decided there.

## Where it runs

There are two copies of the same `index.html`:

1. **GitHub Pages** at https://24mkpotts-alt.github.io/flight-deck/ from this repository's `main` branch. Pushing to `main` updates it within a minute or two.
2. **A private page on claude.ai** (an artifact). It runs the same file, but there the page also gets `window.claude.use(...)` services, which turn on cross-device sync and file saving. Claude Code cannot update that copy. Only a claude.ai chat can, so tell the user when a change is worth copying over there.

Opened anywhere other than claude.ai, `window.claude` is absent. There the page saves to `localStorage`, and also syncs through Firebase if the user signs in with Google (see Firebase sync). The code has to keep working in all three modes: claude.ai, Firebase, and neither. The claude.ai page and the Firebase planner are separate and don't sync with each other.

## What the user asked for, in order

1. A personal dashboard: a calendar with colored dots for assignments and bills, an assignment tracker, a GPA calculator, a daily task list with priority tags, a Pomodoro timer (25 and 5 minutes) with Start, Pause and Reset and a gentle chime, and a monthly bill tracker with Paid toggles and the unpaid total. It should save to localStorage, export and import a JSON backup, work on a phone and a laptop, and have dark mode.
2. An aerospace look, Canvas integration, study reminders and a place for a work schedule.
3. A private link that syncs between phone and laptop. That became the claude.ai page.
4. A free-hosting URL. That became this GitHub Pages site.
5. Animations with an "almost Marvel/JARVIS" heads-up-display feel. Use generic HUD motifs (rings, scan lines, corner brackets, glow) and never Marvel names, logos or recognizable designs such as an arc reactor.
6. A paycheck calculator with taxes, tab-switch animations, and a cumulative GPA entered as current GPA plus credit hours rather than every past class.
7. An End semester button that rolls graded classes into the cumulative GPA, what-if grades, and an app for their phone.
8. Class times on the schedule, exams with a study plan, a GPA goal, a page for each class, and correct two-week pay periods.
9. A 3D campus map of the University of Cincinnati's Uptown campus, with walk times between classes and back to their garage.
10. Real hills on the campus map, counted in the walk times.
11. Walks that start from their apartment instead of the garage.
12. A Bible study and self care page for wide windows, with notes beside the verses.

The user's computer runs Windows, and their time zone is America/Indianapolis. They are in a university rocketry club, so engineering vocabulary is fine.

## Tabs (`VIEWS`)

- `home`, labeled Overview: a typed summary, a T-minus countdown to the next deadline, an SVG "flight path" of the next 8 days, a month calendar, a list of what's coming up, and today's tasks.
- `school`: classes, exams, assignments (with a Canvas `.ics` import), a semester GPA dial with what-if grades, a cumulative GPA, a GPA goal, and past semesters. Opening a class shows its page in place of the rest of the tab (`openClass`, in memory only).
- `schedule`: weekly strips of classes, work shifts and study time ("blocks"), reminder settings, and an `.ics` export for phone calendars.
- `map`, labeled Campus map: the 3D map, the day's walks, and a walk between any two places. On a laptop it's in the side menu. On a phone it's an icon at the top right, next to Settings.
- `focus`: the task list and the Pomodoro dial.
- `bills`, labeled **Money**: the bill tracker and the paycheck calculator. The internal key stays `bills` so old saved data still loads.
- `soul`, labeled Soul: a short Bible reading a day with notes beside its verses, care for today (sleep, water, time outside, a call home), a verse to learn, and prayers. Wide windows only (see Soul page and the Bible readings).
- `settings`: account and sync, theme and motion, privacy, a pointer to reminders, the phone app, backup, and erasing the device. On a laptop it's in the side menu. On a phone it's the icon at the top right, because a sixth button doesn't fit the bottom bar at 320 pixels.

## Data

- Saved under the `localStorage` key `my-planner-v1`. Never rename this key or any item ids, because saved data and synced documents depend on them.
- `clean(raw)` is the only way data enters `state`, whether from old saves, imports or sync. When adding a field, give it a default and a validation there, and older data must still load.
- Fields that belong to the device or the sign-in are listed in `DEVICE`. They stay out of sync and backups, and `keepDevice()` carries them across an import. Add any new per-device setting there.
- The lists are `assignments`, `courses`, `semesters`, `tasks`, `bills` and `blocks`. The single values are `remind`, `prior` (the cumulative GPA inputs), `pay` (the paycheck inputs), `goal` (the GPA goal) and `campus` (the garage, apartment, pace and stairs setting for the campus map). The Soul page has its own (see Soul page and the Bible readings).
- A new optional field must be left `undefined` when it's empty, in `clean()` and wherever it's set. Otherwise every older synced item gets a different hash after an update and looks like a local edit.
- Dates are local `YYYY-MM-DD` strings, never `toISOString()`.
- A monthly bill is one record with per-month `paid` and `amounts`. A weekly block is one record with `skip` dates and an `until` date.
- Sync stores one document per list item, `<list>.<id>`, plus one `settings` document, in a collection private to the user: `data/users/<id>` on claude.ai, `users/<uid>/planner` in Firestore. `state.base` holds a hash of what was last in step, so `merge()` can tell local edits, remote edits and deletions apart. If you add a new single value, add it to `settingsOf()`.

## Classes, exams and the study plan

- A class is an item in `courses`, with optional `prof`, `email`, `office`, `link`, `notes` and `aka`. The email is shown as text because the page only links to `https://` addresses.
- Assignments belong to a class by name (`classOf()`), matched against the class's `name` or its `aka`, which is the name Canvas uses. Show `className(a)` rather than `a.course`. `renamed()` carries a new class name over to its assignments and class times.
- Class times are blocks with `kind: 'class'`, the class's id in `course`, and a `room`. There is one weekly block for each day the class meets. `meetings()` groups days that share a time, room and end date, and `classTimeForm()` edits the group. Classes are left off the month calendar's dots because they would mark nearly every day.
- An exam is an assignment with `exam: true`, and optional `room` and `study` (hours wanted). It has no checkbox: `examOver()` is true once its start time passes. Use `isOpen(a)` rather than `!a.done`. A Canvas import never changes an exam's name, date or time.
- `suggestStudy()` picks the sessions and `planForm()` previews them. Sessions go between 8 AM and 10 PM, 15 minutes clear of anything else, at most 4 hours a day, and not on exam day unless it's the only day left. They're ordinary study blocks whose `for` is the exam's id.
- Deleting a class removes its class times, and deleting an exam removes its study sessions still ahead (`dropWith()`). Ending a semester ends its class times that day. Reopening a semester brings back class details but not class times.

## Campus map

- `campus.js` finds routes and draws the map with plain WebGL, with no library. `campus-data.js` holds the buildings and footpaths. `loadCampus()` adds both the first time the map is opened. Neither holds nor sends planner data. The map is hidden on claude.ai (`hasMap`), because those files aren't there.
- `tools/build-campus.js` makes `campus-data.js` from OpenStreetMap and US Geological Survey ground heights (3DEP, public domain), and its first lines say how to run it. OpenStreetMap's license requires the "OpenStreetMap contributors" credit to stay on the page. Never change a place's id, because saved classes and garages use them.
- After changing either file, raise its `?v=` number in both `CAMPUS_FILES` (`index.html`) and `OWN` (`sw.js`), and raise `CACHE`.
- A class time's building is worked out from its room by `guess()`. If the user picks one it's saved as `place` on the block, where `off` means it isn't on this map. Changing the room clears `place`.
- Times are door to door at 1.35 meters a second on the flat, with extra for outdoor stairs, street crossings and buildings with no mapped door, and are rounded up to a minute. Traffic lights and the walk inside a building aren't counted, and the page says so.
- Slopes change the speed by Tobler's hiking function (`onSlope()` in the build script), so a walk and its return can take different times. Never assume they match. Grades are held to 15%, because steeper ones are usually a wall beside the path.
- The survey measured bare ground, so bridges and tunnels get their heights from where they meet the ground (`deckHeight`).
- `ground(x, y)` in `campus.js` is the height everything is drawn at, 1.6 times as tall as it really is (`HILL`), and the page says hills are drawn taller. Anything lying on the ground goes through `drape()`. Contour lines are every 10 feet. Climbs on the page are real feet, not drawn ones.
- The apartment is `campus.home`, a spot in whole meters from the middle of campus, and `campus.from` is `'home'` when the day's walks start there (`base()`). The user sets it by tapping the map or from the device's location. Never ask for the address, send the spot to a map service, or put it in this repository, which is public.
- `setHome()` in `campus.js` joins that spot to the nearest streets and adds it to `byId` as the place `home`. `renderMap()` calls it before anything is timed. It refuses a spot off the map or far from a street.
- `paths` in `campus-data.js` connect campus buildings and are drawn. `streets` cover the neighborhood, about 0.7 miles from the middle of campus, and are only for walks to and from the apartment. `AREA` in the build script and `onMap()` in `campus.js` have to match.
- The other buildings (`town`) are built once and share one color, because there are over 3,000.
- `fit()` is given the height of the walk's card, so the card never covers the end of a route.
- `renderMap()` does nothing unless the map is open. It redraws the 3D picture only when the stops or routes change (`mapShown`), and the animation stops when the map is off screen. In light mode, shadows are blue rather than grey.

## Soul page and the Bible readings

- `soul`, labeled Soul, only exists in wide windows (1024 pixels and up). In a narrow window `NARROW` shows Overview instead, and phones never load any of it. It's left out on claude.ai (`hasSoul`), because `bible-data.js` isn't there.
- `bible-data.js` holds 58 short readings, 848 verses, from the Christian Standard Bible. `loadBible()` adds it the first time the page opens. **It isn't under any open license.** The publisher allows it without asking only below 1,000 verses in all, never a whole book of the Bible, and never more than half of the work it appears in, with the credit line shown. The rules are at https://csbible.com/permissions/. Don't add, fetch or retype verses without checking all of that again. John 5:4 is missing on purpose, because the CSB leaves it out.
- After changing the file, raise its `?v=` number in both `BIBLE_FILE` (`index.html`) and `OWN` (`sw.js`), and raise `CACHE`. Never change a reading's or plan's id, because saved notes use them.
- The lists are `soulReads` (a reading's id and the day it was read), `soulNotes` (reading, verse, `kind` `see`, `mean` or `do`, text and day), `care` (one item for each day, whose id is the date) and `prayers`. The single value is `soul`: the plan and the care goals. Ids and kinds this version doesn't know are kept, not dropped, because a newer copy may have made them.
- Copies of the page from before this page existed drop these lists when they save. So they're also kept under `my-planner-v1-soul`, and `withSoul()` puts them back. Their sync hashes are in `base3`, not `base` or `base2`, because an old copy would read a missing note as a deletion. Don't merge the three. `keepSoul()` keeps the plan and goals when an old copy's settings arrive without them, so there is no way to unset them.
- A backup from before this page leaves the notes, readings, care and prayers in place when it's imported.
- **NOVA gets nothing from this page:** no reading, plan, note, prayer or care detail, not even a count. The page promises that. The one exception is a to-do the user makes from a note, and the page says so.
- A note being written lives in `soulDrafts`, in memory. `render()` must never rebuild the box it's typed in, because another device can cause a redraw at any moment. Look items up by id in `state` each time, and expect the note being edited to be gone.
- Today's reading is the first one in the plan that wasn't read before today. Saturday is a free day, and there are no streaks on purpose.
- `drawLines()` draws the lines from verses to notes after each redraw, scroll and resize.

## Semesters and what-if grades

- "End semester" (`semesterForm()`) moves classes that have credits and a grade, or a Pass, into a `semesters` record and rolls them into `prior`. Classes without a grade stay on the list. What-if grades are never used here.
- `prior.gpa` is kept to six decimals after a semester ends, and shown to two. Rounding it sooner makes the displayed GPA drift.
- Each record holds `prior` from `before` and `after`. Only the latest semester can be reopened, and only while `prior` still equals its `after`. Deleting a record doesn't change the cumulative GPA.
- A what-if grade is `whatIf` on the class. It stays `undefined` when unset, so it isn't in the synced document or its hash. `whatIfOn` is in memory only. Overview always shows real grades.
- The GPA goal (`goalText()`) works out the average needed over the credits left. With no credit total it aims for the end of this semester, using classes without a grade. It follows what-if grades when they're on.

## Phone app

- `app.webmanifest`, `sw.js` and the `icon-*.png` files make the GitHub Pages site installable. `setUpApp()` adds them with JavaScript, and only over http(s) outside claude.ai, so the claude.ai copy and a plain file never ask for them.
- `sw.js` loads the page from the network first and falls back to its saved copy when offline, on a server error, or after 4 seconds. Pushing a new `index.html` therefore needs no change there.
- The pinned addresses are listed in `sw.js` too. When a font, Tailwind or `FIREBASE_SDK` version changes in `index.html`, change it there and raise the number in `CACHE`. Do the same when an icon changes.
- `sw.js` must never handle Firestore or sign-in requests, and only deletes caches starting with `flight-deck-`, because other sites on the same github.io address share that storage.
- On an iPhone the home screen app has its own storage, separate from Safari, so the user signs in again inside it. Google sign-in there uses a popup and hasn't been tested on a real phone. If it fails, Firebase's redirect sign-in needs the sign-in helper on the same domain as the page. If the Google window closes or gets lost there, the sign-in screen says to try again.
- The first script adds `.app` to `<html>` only in the iPhone or iPad home screen app (`navigator.standalone`). Touch rules such as no bounce and no double-tap zoom hang off it, so browsers, Android and claude.ai stay as they were.
- There's no `apple-mobile-web-app-status-bar-style` on purpose. Apple advises leaving it out, and `black-translucent` keeps breaking the layout in iOS 26 and 27.
- `splash/` holds the picture an iPhone shows while the app opens, one for each screen size in `SPLASH`. For a new iPhone size, add it there and run `node tools/build-splash.js`.

## Firebase sync

- The user chose Firebase as the main copy for the GitHub Pages site. A custom domain and a nightly backup to a family Unraid server were discussed and put off.
- `FIREBASE` in `index.html` holds the web config. While it is `null`, the sign-in button is hidden and nothing from Firebase loads. The config is not a secret. A service account key is, and must never go in this repository.
- `firestore.rules` is what keeps the data private. The file is a copy: changing it does nothing until it is pasted into the Firebase console and published.
- The compat SDK is pinned in `FIREBASE_SDK` and loads only when the user is signed in or the sign-in screen is up. Its calls match claude.ai's `db`, so `follow()`, `merge()` and `push()` serve both.
- `state.account` is `<projectId>/<uid>` and says whose planner `state.base` describes. `base` must never be used against a different account, or missing documents would look like deletions. `connect()` checks this, and signing in with a different account means erasing the device's copy first.
- If the remote `settings` document is missing, the store was emptied, so `merge()` uploads everything again rather than deleting it locally.
- The sign-in screen (`#wall`, decided by `walled()`) covers the planner whenever nobody is signed in. A device that has never been signed in can skip it (`guest`). One that holds somebody's planner can't. While it's up, toasts and reminders are held back because they name things in the planner. It hides the saved copy but doesn't encrypt it, so don't describe it as more than that.
- "Ask me to sign in each time" (`askSignIn`) uses Firebase's session persistence, so closing the tab signs the user out.
- "Sign out" keeps a copy on the device behind the sign-in screen. "Sign out and erase" waits for sync, warns about anything not uploaded, then clears `localStorage`. `erased` stops anything writing it back, and other open tabs reload.
- Signing out reloads the page. A new web address, such as a custom domain, has to be added in Firebase under Authentication, Settings, Authorized domains.

## Paycheck math (`paycheck()`)

- Federal income tax follows the IRS 2027 percentage method (Publication 15-T, Worksheet 1A). It assumes a Form W-4 from 2020 or later, with Step 2 unchecked and nothing in Steps 3 or 4. The yearly deduction is $12,900 for married filing jointly and $8,600 otherwise. The `FED` tables are copied from the 2027 Publication 15-T.
- Social Security is 6.2% up to the 2027 wage base of $192,300. Medicare is 1.45%, plus 0.9% on pay over $200,000 a year.
- Indiana is 2.90% for 2027, after a $1,000 personal exemption, and the county rate the user enters is applied to the same base. Ohio is 2.75% on yearly income over $26,050, which is an approximation of Ohio's withholding tables. For any other state, the user enters a flat rate.
- `payPeriod()` counts weekly and two-week periods from `pay.start`, the first day of any pay period. Without it, two-week hours aren't filled in, because there's no way to tell which two weeks are meant. Overtime is hours over 40 in each 7 days of the pay period.
- Holiday pay (`pay.holiday`, off unless ticked, hourly pay only) pays 1.5× for hours between midnight and midnight on the 11 federal holidays (`holidaysIn()`). It uses the holiday itself, not the Friday or Monday observed when it falls on a weekend. An hour that's also overtime is paid 1.5× once. `pay.hol` is the holiday hours in the calculator, kept apart from `pay.hours`. Both fields are `undefined` when unused, so older settings keep their hash. Copies of the page from before this drop them when they save settings.
- **Update these figures every January.** They are near the top of the paycheck section.
- These were checked against hand-worked cases. For example, $15 an hour for 30 hours every 2 weeks, single, in Indiana with a 1.77% county rate, nets $396.36.

## Design system

- Fonts: B612 for body text (a cockpit display typeface) and Oxanium Variable for headings and large numbers. Both load from jsDelivr, along with Tailwind v4 (`@tailwindcss/browser@4.3.5`). These are pinned, so keep them pinned.
- Colors are CSS variables at the top. Dark is the default: a near-black panel with a cyan `--hud` color. Each section has its own color: home is white or ink, school is cyan, shifts are magenta, study and focus are green, bills or money are amber, and Soul is a calm blue (`--soul`). Light mode is the same display in daylight: an icy blue background, white panels with blue shadows, navy instead of black, and a softer version of the glow. The user found an earlier grey-blue version off-putting, so keep greys and near-black out of it. Shifts are violet rather than magenta there, and the Schedule buttons are tinted (`.tone`) instead of solid, because the user found solid purple and green blocks jarring. Text has to reach 4.5:1 contrast in both themes, including on the pale tints (`--tint`, `--tint-alert`).
- Panels use `.du` (a display unit), with corner brackets drawn by `::before` and an animatable `--l` custom property.
- Motion follows these rules. One start-up sequence (`boot()`) plays per browser session. Tab switches call `goTo()`: the old section gets `.leave`, a scan line sweeps across `main`, and then `enterSection()` adds `.enter` so the panels unfold. Dials use `drawGauge()`, which updates the needle in place rather than redrawing. Numbers use `countUp()`. Checking something off calls `burst()`.
- Everything respects `prefers-reduced-motion`. `calm` skips the JavaScript animations, and a CSS rule removes the rest. Turning off Animations in Settings does the same through the `calm` class.
- Copy is in sentence case with plain verbs and no ALL-CAPS labels. Errors say what happened and how to fix it.

## Safety rules the code follows

- Anything from saved data, Canvas files or sync is text. Escape it with `esc()` before it goes into HTML or SVG strings, and only link to `https://` URLs.
- Don't store passwords or account numbers. The user was told the page holds nothing like that.

## Testing

There is no test suite in the repository. Features were checked with Playwright in headless Chromium, by opening `index.html` with a fixed clock (`page.clock.install`) and sample data in localStorage. If you add tests:

- Use `reduced_motion='reduce'` for functional tests, so animations and count-ups don't get in the way.
- Set `sessionStorage['my-planner-v1-booted'] = '1'` to skip the start-up sequence.
- Check that `document.documentElement.scrollWidth` equals the viewport width at 320 and 390 pixels, so nothing scrolls sideways on a phone.
- Look at screenshots in both themes.

## Deploying

Commit and push to `main`. GitHub Pages serves the repository root, and `.nojekyll` is present. A `CNAME` file was added once and then removed, so the site uses the default github.io address.
