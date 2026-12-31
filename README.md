# 逐公里 PaceBand

![preview](assets/preview.svg)
*Program-rendered illustration with fictional data, not a screenshot.*

**Live:** https://jk1186439-dotcom.github.io/paceband-studio/

Enter a goal time and get a per-kilometre split table, a fuelling timeline, cutoff margins and a printable pace wristband (A goal + B fallback). Negative/positive splits, start-line congestion and aid-station stops are all counted inside the goal time, so the moving pace adjusts automatically. Local-first offline PWA, no sign-up, zero dependencies.

## Features
- Distances 5K / 10K / half / marathon / 50K / custom; chip time + start delay → gun time
- Even / negative / positive split strategies with adjustable half-to-half pace delta
- Congestion reserve in km 1 and aid-station stops deducted from moving time
- Per-km splits, 5 km checkpoints, pace chart, CSV export, copyable summary
- Gel schedule from carb-per-hour target, gel carb grams and first-gel timing; optional caffeine gel; carry count includes a spare
- Mid-race check: behind/ahead, required pace for the remainder, projected finish, plain-language verdict
- Cutoff margins at up to 3 points; heat slowdown estimate range (labelled estimate)
- Printable A/B wristbands with 5 cm calibration line; JSON backup import/export; light/dark themes

## Run locally
Open `index.html`, or serve the folder with any static server. Tests: `node test.js`.

## Privacy
All data stays in your browser (localStorage). Nothing is uploaded.

## Disclaimer
Fuelling and heat adjustments are experience-based estimates, not medical advice. Follow official race rules and cutoff times.

## License
MIT
