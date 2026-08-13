# Winnow

Winnow is a private, on-device browser extension for making fast live chat easier to read. It filters spam and toxic messages on sites you choose, without sending chat content anywhere.

Supports **Chrome** (and other Chromium browsers), **Firefox**, and **Safari** on macOS.

## Install in Chrome

1. Install dependencies with `npm install` (Node 20.19+ or Node 22.12+).
2. Build the Chrome extension with `npm run build:chrome`.
3. Open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked**.
4. Select the generated `dist` folder.

`dist/manifest.json` is the root manifest Chrome expects for **Load unpacked**. The
browser test uses that exact generated directory—not a test-only fixture—and exercises
the service worker, popup, storage, dynamic content-script registration, filtering,
reveal controls, settings changes, and offline-only ML inference.

For a distributable archive, run `npm run package:chrome`. It creates
`chrome-artifacts/winnow-<version>-chrome.zip` with `manifest.json` at the archive root,
ready to upload to the Chrome Web Store or unzip and load via **Load unpacked**.
Run `npm run test:chrome` for the complete release smoke: it packages and verifies the
ZIP, extracts it into a disposable directory, and loads that extracted directory via
the same browser mechanism as Chrome's **Load unpacked** flow.

Winnow starts dormant on every site. Use its toolbar popup to enable filtering for the current site. The content script is injected only for origins you enable (including nested chat iframes such as YouTube Live).

## Install in Firefox

1. `npm install`
2. `npm run build:firefox`
3. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…**, and select `dist-firefox/manifest.json`

Or run `npm run firefox` to launch a Firefox profile with the pinned web-ext release.

Use `npm run lint:firefox` to validate the packaged extension, or `npm run package:firefox` to create a Firefox extension archive in `web-ext-artifacts/`.

More detail: [`firefox/README.md`](firefox/README.md).

## Install in Safari (macOS)

1. `npm install`
2. `npm run build:safari` — builds the web extension and copies it into the Safari app extension bundle
3. Open `safari/Winnow.xcodeproj` in Xcode, then build and run the **Winnow** app
4. In Safari → Settings → Extensions, enable **Winnow** and allow access for the sites you use

More detail: [`safari/README.md`](safari/README.md).

For quick unsigned testing you can also load the `dist` folder directly via Safari’s Develop / developer settings (Safari 17+).

## Development

Use Node 20.19+ or 22.12+ and install exact locked dependencies with `npm ci` in CI or a clean checkout.

- `npm test` runs the fast unit and DOM/extension integration suite.
- `npm run test:coverage` applies the repository coverage thresholds.
- `npm run test:e2e:install` installs the pinned extension-capable Chromium binary once; `npm run test:e2e` loads the exact `dist` directory accepted by Chrome's **Load unpacked** flow against a loopback-only synthetic chat.
- `npm run test:chrome` builds the unpacked Chrome directory, creates and verifies the distributable ZIP byte-for-byte, extracts it, then loads the extracted release in the browser smoke.
- `npm run check` mirrors the non-browser CI gates: typecheck, coverage, all browser builds, artifact parity, and privacy verification.
- `npm run package:firefox && npm run verify:package` additionally verifies the ZIP excludes maps and build stamps.
- `npm run lint:firefox` runs the pinned Firefox validator.
- `npm run clean` removes generated browser builds, Chrome/Firefox archives, coverage, and browser reports.

See [`docs/verification.md`](docs/verification.md) for architecture, test boundaries, browser matrix, fixture policy, and troubleshooting.

The repository's synthetic site fixtures contain only the minimal adapter hierarchy and selectors. When a supported site changes markup, update its fixture and contract test together; never commit a full captured chat page or real messages.

The extension is completely client-side, makes no network requests, and stores its settings in the browser’s extension storage.

## Optional learned toxicity model

Winnow includes a small English-only classifier that runs in the extension's packaged background context and never uploads chat. It is off until you enable “On-device toxicity model.” Only conservative harassment and high-confidence threat filtering are enabled by default inside that opt-in feature; identity hate, sexual harassment, self-harm, and general toxicity remain experimental and off because held-out evidence is limited or source-sensitive.

### Classifier performance

Model `1.0.1-hash32k-20260812` was frozen before its final/source-held-out evaluation. The pooled set combines sources with different label definitions, so these results are best read per category rather than as one overall score.

| Category | Held-out N / positives | Precision | Recall | F1 | False-positive rate | Product status |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Targeted harassment | 45,028 / 13,867 | 0.796 | 0.160 | 0.266 | 0.0183 | Conservative; on inside ML opt-in |
| Threat | 25,021 / 222 | 0.941 | 0.072 | 0.134 | 0.00004 | High-confidence; on inside ML opt-in |
| Identity hate | 45,059 / 7,554 | 0.390 | 0.004 | 0.008 | 0.0013 | Experimental; off |
| Sexual harassment | 698 / 9 | 0.000 | 0.000 | 0.000 | 0.0000 | Insufficient evidence; off |
| Self-harm risk signal | 720 / 31 | 0.650 | 0.419 | 0.510 | 0.0102 | Broader-source mismatch; off |
| General toxicity | 45,177 / 14,914 | 0.679 | 0.272 | 0.389 | 0.0634 | Source-sensitive; off |

Micro precision/recall/F1 were `0.735 / 0.127 / 0.217`; macro precision/recall/F1 were `0.576 / 0.155 / 0.218`. This is deliberately a precision-first model: its enabled categories avoid many false positives but miss most true positives. An external HateXplain evaluation also produced a `0.234` general-toxicity false-positive rate, demonstrating substantial source shift.

The 60-case challenge set scored `0.750` precision, `0.522` recall, and `0.615` F1 with 4/37 hard-negative false positives. Because that set influenced candidate selection, it is a stress diagnostic—not independent evaluation evidence. On the development Apple Silicon host, the bundled JavaScript initialized in `42.6 ms` and warm single-message scoring measured `0.050 ms` median / `0.140 ms` p95 over 1,000 iterations. The model artifact is 263,662 bytes; these are local benchmarks, not production telemetry.

See [`docs/ml/MODEL_CARD.md`](docs/ml/MODEL_CARD.md) for category-specific results and limitations, and [`ml/README.md`](ml/README.md) for reproducible data/training commands.
