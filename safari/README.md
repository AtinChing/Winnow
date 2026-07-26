# Winnow for Safari

macOS Safari wrapper around the shared Web Extension in `dist/`.

## Build

From the repo root:

```bash
npm run build:safari
open safari/Winnow.xcodeproj
```

In Xcode, select the **Winnow** scheme, build and run (`⌘R`). Then enable **Winnow** in Safari → Settings → Extensions and grant site access for chats you want filtered.

## Unsigned / temporary testing

Safari can also load the built web extension folder directly while developing:

1. `npm run build`
2. Safari → Develop → Developer settings → allow unsigned extensions (wording varies by macOS version)
3. Load the `dist` folder as a web extension

Prefer the Xcode app wrapper for a normal installable extension.

## Notes

- Bundle IDs: `com.winnow.app` (host app) and `com.winnow.app.extension` (extension)
- Requires macOS 13+ / Safari with Web Extension MV3 support (Safari 17+ recommended for dynamic content scripts)
- Re-run `npm run build:safari` after web extension changes so `Winnow Extension/Resources` stays current
