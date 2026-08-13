# Verification design

Winnow's verification pyramid keeps the default feedback loop deterministic and fast:

1. **Unit tests** exercise pure filters, normalization, settings migration, origins, counters, and small state machines in Node.
2. **DOM and extension integration tests** run exported controllers in `happy-dom` with typed extension API mocks. They cover observer lifecycles, service-worker events, adapters, and the popup/options UI without importing side-effect bootstraps.
3. **Browser smoke tests** load the actual built Manifest V3 extension in a pinned Chromium release and operate a local synthetic chat page. They are separate because installing and starting a browser is substantially slower.
4. **Package/privacy checks** inspect every browser build and authored/bundled runtime paths. Firefox's own validator remains a separate deterministic gate.

The unit and integration suites never depend on Twitch, YouTube, Kick, or another live service. Site markup and availability change independently of Winnow, live content is not reproducible, and accessing it would undermine the extension's network-free verification story. Instead, small synthetic fixtures retain only structural selectors and semantics needed by each adapter. Refresh a fixture when a supported site's adapter selector changes: capture only the minimal relevant hierarchy, remove user content and generated identifiers, document the observed selector in the fixture comment, then update the contract test and adapter together.

## Boundaries and state

- `ContentController` owns one page/frame's observer, timer, pending batch, DOM actions, and filter pipeline. Settings refresh creates a new pipeline; replacing a chat container retains the existing pipeline so moving/re-rendering the host DOM cannot reset flood/duplicate history. Disabling destroys every Winnow DOM artifact.
- `ServiceWorkerController` owns event listeners, dynamic registration/injection, notifications, and serialized cumulative writes. Its dependencies are explicit so rejected APIs and Safari storage fallbacks can be tested.
- Popup and options modules export initialization functions. Their bootstraps do nothing except call those functions with browser globals.
- Browser API mocks implement promise-returning Chrome-style methods and listener dispatch. Tests may inject per-call failures without leaking listeners or storage into another test.

## Browser matrix

CI builds the shared Chromium output, validates and archives the Firefox derivative, synchronizes the Safari wrapper resources, and runs Chromium E2E. Firefox and Safari native automation are outside the deterministic CI smoke scope: Firefox MV3 background behavior is covered by controller integration tests plus `web-ext lint`, while Safari native wrapper launch requires macOS/Xcode signing. Package parity checks ensure both derivatives contain the same web-extension resources.

The Chrome release path has two outputs with one source of truth:

- `dist/` is the unpacked MV3 extension selected in `chrome://extensions` via **Load unpacked**.
- `chrome-artifacts/winnow-<version>-chrome.zip` is the distributable archive with the contents of `dist/` at the ZIP root.

`npm run verify:chrome` rejects missing MV3/service-worker/popup/icon resources, unsafe
archive paths, source maps, unexpected entry drift, or any byte difference between the
ZIP and `dist`. `npm run test:chrome` then extracts that verified ZIP into a disposable
directory, launches the extracted release as an extension in a clean persistent browser
profile, and removes the temporary extraction. CI uploads the ZIP as a reviewable
workflow artifact.

Coverage includes reachable authored TypeScript. Four entrypoint files are excluded because they only bind browser globals and immediately invoke covered controllers. Generated bundles, native wrapper code, fixtures, and test harnesses are not product TypeScript and are not in the coverage denominator. New logic should be placed outside bootstraps and tested directly; thresholds are a floor, not a target.

## Troubleshooting

- If E2E reports a missing browser, run `npm run test:e2e:install`. Linux CI uses `playwright install --with-deps chromium`; the downloaded browser and profiles are generated data and must not be committed.
- Browser extension E2E may require permission to launch Chromium and bind a loopback port in a sandboxed local environment. It never contacts Twitch, YouTube, Kick, or a remote fixture server.
- `web-ext lint` currently reports compatibility warnings for the dual Chromium/Firefox MV3 background declaration and the newest Firefox-only data-collection key. These are expected when there are zero validator errors; new errors or warnings require investigation.
- Safari resource verification checks byte-for-byte parity with `dist`. A failure usually means `npm run build:safari` has not been run after the web build.
- Privacy verification parses authored TypeScript and inspects built JavaScript. Adding an intentional runtime network API or remote URL should be treated as a product/privacy design change, not bypassed in the check.

The E2E smoke specifically guards browser-native behavior that DOM emulation cannot reproduce. It caught an illegal native `queueMicrotask` invocation when the function was passed unbound from the content bootstrap; keep browser bindings wrapped at their call site.
