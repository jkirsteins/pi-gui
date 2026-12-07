# Proposal

## Why

Automatic project icons (the `workspace-icon` capability) miss icons that real projects ship:

- pi-gui has `apps/desktop/resources/icon.png`, and the scan finds it when run alone, but the app saved pi-gui as "no icon found". The scan has a 2 second wall-clock deadline. At startup the main process is busy, the deadline passes before the scan reaches the icon, the scan returns nothing, and "none" is saved for good. Reproduced: blocking the event loop for 2.5 seconds right after the scan starts makes the pi-gui scan return no candidates.
- ragetetris declares its only icon inline in `index.html` (`<link rel="icon" href="data:image/svg+xml,...">`). No icon file exists, so the file scan cannot find it.
- Icon normalization runs on Electron's main process with a hand-written PNG codec. An 8000x8000 PNG of 249 KB blocked the app for about 1.9 s (backlog TASK-198, folded into this change), and its inflate had no output bound. In review, a scan-time PNG check added here inflated untrusted inline data the same way: a 2 MB crafted PNG in `index.html` blocked the app for 2.3 s and used 4.3 GB of memory.
- moo2-redo ships `docs/itch/favicon-blackhole-512.png` and `docs/itch/favicon-monogram-512.png`. Only a file named exactly `favicon` counts as a favicon today.

## What Changes

- The scan no longer stops on elapsed time. It stays bounded by the entry count (5,000), depth (6) and file size (5 MiB) limits, which do not depend on how busy the app is.
- A scan that cannot finish for a reason that may go away (the project folder cannot be read, or a read error other than a missing or forbidden entry) marks the scan incomplete. An incomplete scan still returns what it found. If it found an icon, that icon is stored as usual and the project is not scanned again. If it found nothing usable, no outcome is saved and detection is tried again automatically after a retry delay. Only a complete scan saves "none".
- "No icon found" outcomes saved by the earlier version came from the deadline bug. They are dropped once (store format version 2), so those projects are detected again. Found and hidden outcomes are kept.
- The scan reads `<link rel="icon">`, `rel="shortcut icon"` and `rel="apple-touch-icon"` tags in the project's root `index.html` and `public/index.html`. A `data:image/svg+xml` (URL-encoded or base64) or `data:image/png;base64` href, or an href pointing to an image file inside the project, becomes a candidate. Remote URLs are never fetched, nothing outside the project folder is read, and an SVG from a data URI is stored and shown exactly like an SVG file (inert, app-owned URL).
- Inline data is only checked, never decoded, during the scan: a PNG must have a correct chunk structure (signature, IHDR first, CRCs, non-empty IDAT, IEND), and an SVG must be well formed. Every passing inline declaration is its own candidate (`index.html#icon`, `index.html#icon-2`, ...), so one that later fails to decode does not hide a valid later one.
- SVG icons and `index.html` files over 1 MiB are skipped, so the text checks stay short.
- Normalizing an icon never blocks the main process for more than 100 ms. Raster images (PNG, JPEG, PNG inside ICO, ICNS converted by `sips`) are decoded only by Electron's `nativeImage`, and only when the header gives at most 1024x1024 pixels; larger images are rejected before decoding. The hand-written PNG decoder and encoder are removed.
- File names `favicon-*` and `favicon_*` (for example `favicon-blackhole-512.png`) count as favicons.

Out of scope: rejecting non-square logos, reading web manifests, a manual icon picker, moving the scan to another process. Also out of scope, kept in the backlog: SVG attributes repeated through different prefixes bound to the same namespace, the containment check-to-open race (TASK-220), and the FIFO test needing `mkfifo` on Windows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workspace-icon`: the scan is bounded without a time limit and can be incomplete; incomplete scans keep an icon they found, and save nothing and retry when they found none; old "none" outcomes are re-detected once; icons declared in `index.html` (every inline declaration) and `favicon-*` files are candidates; inline data is checked without decoding; large SVG and HTML files are skipped; normalization uses one raster decoder with a pixel cap and never blocks the app for more than 100 ms.

## Impact

- `apps/desktop/electron/workspace/workspace-icons/`: `scan.ts` (no deadline, `incomplete` flag on the result, injectable directory reader, html link candidates, favicon name pattern, new rank order), `normalize.ts` (normalize from bytes for data URIs, header pixel cap, nativeImage as the only raster decoder), `png.ts` (structure check without inflate; decoder and encoder removed), `electron-raster.ts` (unchanged: its `decodeWithElectron` is now the only raster decoder and already returns a PNG fitted within 128x128), `main.ts` (test-mode normalization probe hook), `owner.ts` (store an icon from an incomplete scan, no "none" on incomplete scans, retry delay), `store.ts` (format version 2, v1 "none" entries dropped on load).
- Tests: `apps/desktop/tests/unit/workspace-icon-scan.spec.ts`, new `apps/desktop/tests/unit/workspace-icon-owner.spec.ts`, `apps/desktop/tests/unit/workspace-icon-store.spec.ts` (decoder tests removed, raster storage moves to core), `apps/desktop/tests/core/workspace-icon.spec.ts`.
- Raster icons above 1024x1024 pixels are no longer used.
- `workspace-icons.json` moves to version 2. Note on downgrades, not a behaviour of this change: app builds from before this change read a version 2 file as unsupported and show no icons, and keep the file unchanged.
