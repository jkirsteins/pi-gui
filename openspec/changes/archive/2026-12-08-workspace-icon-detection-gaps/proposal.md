# Proposal

## Why

Automatic project icons (the `workspace-icon` capability) miss icons that real projects ship:

- pi-gui has `apps/desktop/resources/icon.png`, and the scan finds it when run alone, but the app saved pi-gui as "no icon found". The scan had a 2 second wall-clock deadline. At startup the main process is busy, the deadline passed before the scan reached the icon, and "none" was saved for good.
- ragetetris declares its only icon inline in `index.html` (`<link rel="icon" href="data:image/svg+xml,...">`). No icon file exists, so the file scan cannot find it.
- moo2-redo ships `docs/itch/favicon-blackhole-512.png` and `docs/itch/favicon-monogram-512.png`. Only a file named exactly `favicon` counted as a favicon.
- Icon normalization ran on Electron's main process with a hand-written PNG codec. An 8000x8000 PNG of 249 KB blocked the app for about 1.9 s, and its inflate had no output bound (backlog TASK-198, folded into this change).

A first version of this change added its own PNG and SVG validators, transient-error sorting and a retry timer. Review kept finding edge cases in each of them. This version removes them: the scan only finds candidates, the one image decoder judges them, symlinks are refused outright, and "no icon found" is simply tried again at the next start.

## What Changes

- The scan has no time limit. It stays bounded by the entry count (5,000), depth (6) and file size (5 MiB) limits.
- Only a found icon or a hidden icon is final. A project without one is scanned again once per app start, in the background, one project at a time. "No icon found" is no longer stored. A read error just means no icon this time. "Detect icon again" stays.
- The scan reads `<link rel="icon">`, `rel="shortcut icon"` and `rel="apple-touch-icon"` tags in the root `index.html` and `public/index.html`. A `data:image/svg+xml` href (URL-encoded or base64) containing `<svg`, a non-empty `data:image/png;base64` href, or a path to an image file inside the project becomes a candidate. Every inline declaration is its own candidate (`index.html#icon`, `index.html#icon-2`, ...). Remote URLs are never fetched.
- The scan does not judge image data. A candidate is usable only if normalization succeeds; otherwise the owner tries the next one. The hand-written PNG structure checker and SVG well-formedness checker are removed. A broken SVG shows no image, and SVG icons stay inert (shown only as an image from an app-owned URL).
- Symlinks are refused: an icon file, a linked file or an `index.html` counts only if no part of its path inside the project is a symlink.
- SVG icons and `index.html` files over 1 MiB are skipped.
- Raster images (PNG, JPEG, PNG inside ICO, ICNS converted by `sips`) are decoded only by Electron's `nativeImage`, and only when the header gives at most 1024x1024 pixels; larger images are rejected before decoding. The hand-written PNG decoder and encoder are removed.
- File names `favicon-*` and `favicon_*` count as favicons.
- Scenarios state outcomes only. This change has no tests that assert a duration or event-loop delay. Speed is bounded by design: the decoder is never called above the pixel cap, the scan never decompresses, and the scan's limits are counted.

Out of scope: rejecting non-square logos, reading web manifests, a manual icon picker, moving the scan to another process, and removing timing tests outside this change (TASK-240). Kept in the backlog: the check-to-open race (TASK-220) and the FIFO test needing `mkfifo` on Windows (TASK-225). TASK-224 (SVG attributes repeated through namespace prefixes) no longer applies, because the SVG checker is gone.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workspace-icon`: the scan is bounded by counts, with no clock; only icon and hidden outcomes are final and other projects are rescanned once per start; `index.html` icons (every inline declaration) and `favicon-*` files are candidates; the scan does not judge image data and refuses symlinks; large SVG and HTML files are skipped; one raster decoder with a header pixel cap; UI scenarios no longer state time limits.

## Impact

Net change against the base branch `jk`:

- `apps/desktop/electron/workspace/workspace-icons/`: `contained-file.ts` is added (symlink-refusing project file reads). `scan.ts`, `normalize.ts`, `owner.ts`, `store.ts` and `png.ts` are modified; `png.ts` loses the hand-written PNG decoder and encoder. No file is deleted.
- `apps/desktop/electron/application/app-store.ts`: passes the required `decodeRaster` to the icon owner.
- `apps/desktop/src/features/threads/sidebar.tsx` and `workspace-project-icon.tsx`: the folder row reports its icon load state as `data-project-icon`.
- Tests: `apps/desktop/tests/helpers/png-fixture.ts` and `apps/desktop/tests/unit/workspace-icon-owner.spec.ts` are added; `apps/desktop/tests/unit/workspace-icon-scan.spec.ts`, `workspace-icon-store.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts` are modified.
- `docs/architecture.md`: the "Workspace icons" note is updated.
- `.pi/task/review-log.md`: this change's review record (the reviewer's findings for PR #45). It is not product code.
- `workspace-icons.json` stays at version 1. Old "none" entries are treated as no entry and rescanned.
- Raster icons above 1024x1024 pixels are no longer used.
