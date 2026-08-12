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

Coverage includes reachable authored TypeScript. Four entrypoint files are excluded because they only bind browser globals and immediately invoke covered controllers. Generated bundles, native wrapper code, fixtures, and test harnesses are not product TypeScript and are not in the coverage denominator. New logic should be placed outside bootstraps and tested directly; thresholds are a floor, not a target.
