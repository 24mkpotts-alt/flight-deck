# Flight deck

A personal planner for school, work and money. It has a page for each class, assignments with Canvas import, exams with a study plan, a semester and cumulative GPA with what-if grades and a goal, a schedule of classes, work shifts and study time, a 3D map of the University of Cincinnati's Uptown campus with walk times, a focus timer, bills, and a paycheck calculator, all with a heads-up-display look.

Open it at https://24mkpotts-alt.github.io/flight-deck/

To use it as a phone app, open that page on your phone and look under Settings, Phone app. It also opens without internet.

The planner is all in `index.html`; `sw.js`, `app.webmanifest` and the icons are for the phone app, and `campus.js`, `campus-data.js` and `tools` are for the campus map. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License. Ground heights are from the US Geological Survey's 3D Elevation Program. Data stays in your browser unless you sign in to sync it between devices, and you can export a backup from Settings. See `CLAUDE.md` for how it's built.
