# Winnow for Firefox

Firefox uses the same Web Extension sources as Chrome. The shared build lists the background script under both `service_worker` (Chromium/Safari) and `scripts` (Firefox MV3 event page), and includes `browser_specific_settings.gecko`.

## Build

```bash
npm run build:firefox
```

This produces `dist-firefox/` (a copy of `dist/` with a Firefox stamp file).

## Temporary install (development)

1. `npm run build:firefox`
2. Open `about:debugging#/runtime/this-firefox`
3. **Load Temporary Add-on…**
4. Choose `dist-firefox/manifest.json`

Or run Firefox with web-ext:

```bash
npm run firefox
```

Validate the package or build a Firefox extension archive with the pinned web-ext release:

```bash
npm run lint:firefox
npm run package:firefox
```

## Notes

- Extension ID: `winnow@winnow.app`
- Minimum Firefox: 121 (MV3 background `scripts` + `service_worker` coexistence)
- Declares `data_collection_permissions.required: ["none"]` for AMO compatibility
- Filtering stays on-device; no network requests
