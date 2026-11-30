# Migraine

A migraine tracker that runs as a Home Screen web app. **Logged data never touches this repo or any server.** It lives on each phone (in the browser's local storage) and only leaves through backup files or the widget hand-off you trigger yourself.

**App:** https://r6mjz5hk4v-glitch.github.io/migraine/

## Features
- Multiple people per phone; export/import backups to move between phones (merges, no duplicates)
- Log start/end, severity 1–10, location, symptoms, triggers, medications + relief, notes
- Calendar heatmap (6-month strip + month view)
- Patterns: triggers, symptoms, medication relief rate, day-of-week, time of day
- Doctor report PDF
- Works offline after first load

## Install on iPhone
Open the app link in Safari → Share → **Add to Home Screen**. (Safari can clear data for sites you don't visit; Home Screen apps keep theirs.)

## Scriptable widget
1. In Scriptable, create a script named exactly **Migraine Widget** and paste in `scriptable/Migraine Widget.js`.
2. In the app: Settings → **Update widget now**.
3. Add a Scriptable widget → Edit Widget → Script: *Migraine Widget*, When Interacting: *Run Script*. Small size: put a person's name in Parameter.

## Repo layout
- Root: the built app GitHub Pages serves (from the `gh-pages` branch, so push updates to both `main` and `gh-pages`) (`index.html`, `sw.js`, manifest, icons)
- `source/`: editable React source. Rebuild with `npm i react@18 react-dom@18 jspdf esbuild && node build.mjs`, then copy `dist/*` to the root.
- `scriptable/`: the widget script
