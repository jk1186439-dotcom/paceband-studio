# Test Report — 逐公里 PaceBand 1.0.0 (2026-12-31)

## Automated (actually run)
- `node test.js`: ALL 39059 ASSERTIONS PASSED — parse/format (incl. fullwidth colon, invalid rejection), even/negative/positive splits, crowd+aid-stop accounting inside goal, checkpoints, gel spacing/count/carry, caffeine timing, km-at-time inverse, live-check verdicts, cutoff margins, heat ranges, plan B, CSV rows, summary, 400-round fuzz (total preserved, monotonic cumulative, positive splits, fuel sorted/in-range), extreme-input clamping.
- `node --check app.js && node --check core.js`: pass.
- DOM contract: every `$('id')` in app.js exists in index.html (script-checked, none missing).
- Local HTTP: index/styles/app/core/manifest/sw/icon/preview all 200.
- Secret scan (api key/secret/password patterns in js/html): no hits. Only external link is the GitHub footer.
- Three review rounds: (1) formula audit vs hand calc (4h marathon pace 5'41", half at 2:00:00 even, gel 40/65/…/215min = 8 gels); (2) boundary/edge (5K no gels, invalid cutoffs filtered, clamped extremes, corrupt-backup guard in restore); (3) privacy/license (localStorage only, MIT, fictional sample labelled, heat/fuel labelled estimates with disclaimer).

## Not verified (deducted in score)
- No headless browser in this environment: no multi-width real screenshots, no real-device touch/print/PWA-install/Lighthouse test. Print layout (wristband + 5cm calibration) is CSS-only verified, not paper-verified.
- Preview image is a program-rendered illustration with fictional data, not a screenshot.
