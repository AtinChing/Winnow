# Winnow

Winnow is a private, on-device browser extension for making fast live chat easier to read. It filters spam and toxic messages on sites you choose, without sending chat content anywhere.

Supports **Chrome** (and other Chromium browsers), **Firefox**, and **Safari** on macOS.

## Install in Chrome

1. Install dependencies with `npm install`.
2. Build the extension with `npm run build`.
3. Open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked**.
4. Select the generated `dist` folder.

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

Run `npm test` for unit tests or `npm run build` to create a loadable Chromium/Firefox web extension. Use `npm run build:firefox` or `npm run build:safari` when packaging for those browsers.

The extension is completely client-side, makes no network requests, and stores its settings in the browser’s extension storage.
