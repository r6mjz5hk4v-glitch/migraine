# Migraine

A migraine tracker that runs as a Home Screen web app. **Logged data never touches this repo or any server.** It lives on each phone (in the browser's local storage) and only leaves through backup files or the widget hand-off you trigger yourself.

**App:** https://r6mjz5hk4v-glitch.github.io/migraine/

## Features
- One-screen quick log for anyone on the phone: 10-step pain scale, location, symptoms, meds, triggers, notes (logged at the current time; past entries via "Log a different time")
- Med-only entries (e.g. preventive doses with no pain level) and ER visits
- Medications marked acute or preventive; acute-med days per month; follow-up "did it help?" relief ratings
- History with edit, calendar heatmap, and cross-filtering Insights (tap a month, trigger, med, location or symptom to re-slice everything), head map, acute meds by month
- Doctor report PDF
- Backups/import between phones (merges, no duplicates); works offline after first load

## Install on iPhone
Open the app link in Safari → Share → **Add to Home Screen**. (Safari can clear data for sites you don't visit; Home Screen apps keep theirs.)

## Scriptable widget
1. In Scriptable, create a script named exactly **Migraine Widget** and paste in `scriptable/Migraine Widget.js`.
2. In the app: Settings → **Update widget now**.
3. Add a Scriptable widget (any size) → Edit Widget → Script: *Migraine Widget*, When Interacting: *Run Script*. Parameter: whose days-since to show (default Dad). It shows headaches per month for the last 6 months, stacked by person in the app's colors, plus days since the last headache and when it last synced. If something breaks, the widget prints the error instead of going blank.

## Repo layout
- Root: the built app GitHub Pages serves (from the `gh-pages` branch, so push updates to both `main` and `gh-pages`) (`index.html`, `sw.js`, manifest, icons)
- `source/`: editable React source. Rebuild with `npm i react@18 react-dom@18 jspdf esbuild && node build.mjs`, then copy `dist/*` to the root.
- `scriptable/`: the widget script
