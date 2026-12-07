# Design

## Context

- Detection lives in `apps/desktop/electron/workspace/workspace-icons/`. `scan.ts` walks the project breadth first with `fs.opendir` and returns ranked candidates. `owner.ts` runs one detection at a time in a serial queue, normalizes the chosen candidate (`normalize.ts`) and saves the outcome in `store.ts` (`workspace-icons.json`, version 1, strict decoder).
- `app-store.ts` calls `owner.ensureDetected(primaryWorkspaces)` on every state sync. A project with no stored outcome is queued. An exception inside `detectNow` is caught by `enqueue` and logged, and nothing is stored.
- The scan stops when `Date.now()` passes a 2 second deadline (`SCAN_MAX_MILLISECONDS`). If that happens before any candidate is seen it returns `[]`, and `detectNow` stores "none", which is never retried automatically.

## Spikes

All run outside the worktree in `/tmp/icon-spike`, with the current `scan.ts` bundled by esbuild (`~/Projects/pi-gui/node_modules/.bin/esbuild`).

1. **Deadline hypothesis (pi-gui).** Started `scanWorkspaceIcons(~/Projects/pi-gui)`, then busy-waited 2.5 seconds on the main thread before awaiting it. Result: `[]`. The same scan without blocking returned `apps/desktop/resources/icon.icns`, `apps/desktop/resources/icon.png`, `apps/website/public/icon.svg`. This confirms that a busy event loop alone makes the scan return nothing, which is then saved as "none".
2. **Favicon name pattern.** Patched `stem === "favicon"` to `/^favicon([-_].+)?$/` and compared old vs new scans of every folder in `~/Projects` (44 folders, no deadline). The only added candidates were `docs/itch/favicon-blackhole-512.png` and `docs/itch/favicon-monogram-512.png` in moo2-redo (and the same files in its worktree copies under `moo2-wt`). Both are reached within the 5,000 entry budget. kirsteins.me, GymApp, murdle, workbridge, webometer and pi-gui results did not change.
3. **index.html links.** Scanned root `index.html` and `public/index.html` in `~/Projects`. ragetetris's tag spans four lines (`<link`, `rel="icon"`, `href="data:image/svg+xml,%3Csvg ...%3E"`, `/>`), so the parser must accept multi-line tags. A regex over `<link\b[^>]*>` with attribute matching, then `decodeURIComponent` on the payload, gives a 338 byte SVG that passes the existing `/<svg[\s>]/` check. idlerpoc (`/logo.png`), murdle (`/favicon.svg`, `/apple-touch-icon.png`), songgame (`/favicon.svg`) and wordlike-web (`/favicon.ico`, `/apple-touch-icon.png`) use root-relative hrefs to files in `public/` (Vite's public folder); kirsteins.me has no root or `public/` index.html.

### Review round 4 spikes (scan checks and TASK-198)

Run in `/tmp/icon-spike2` on this Mac (Apple silicon), Node 26 for plain Node code and Electron 37.10.3 (Node 22.21.1) main process for `nativeImage`. Event-loop blocking was measured with `perf_hooks.monitorEventLoopDelay({ resolution: 5 })`, memory with `process.memoryUsage().rss`.

4. **Scan-time PNG check on a bomb (reviewer finding).** A 2.0 MB PNG whose IHDR says 16384x16384 16-bit RGBA and whose IDAT inflates to 2 GiB of zeros, inlined as base64 in `index.html`. Current scan: 2,317 ms, longest event-loop delay 2,280 ms, RSS +4,338 MB (`isPngStructureValid` alone: 3,097 ms). Same scan with the inflate removed and the CRC computed with `zlib.crc32`: 38 ms, longest delay 6 ms, RSS +3 MB, candidate `index.html#icon`. A 16384x16384 bomb needs at least 2.09 MB of deflate (2.78 MB as base64), which is over the 1 MiB `index.html` limit, so the scan unit scenario uses an 8192x8192 16-bit RGBA bomb instead: IDAT inflating to 536,879,104 bytes from 521,842 bytes of deflate (695,792 bytes of base64). The 16384 bomb stays covered by the core scenario "a compression bomb is not inflated", which normalizes the data directly.
5. **CRC cost.** The hand-written CRC loop over 5 MiB: 59 ms. `zlib.crc32` (Node 22.2+, present in Electron 37): 0.2 ms.
6. **Hand-written codec on main (TASK-198).** `decodePng` + `fitWithin` + `encodePng`: pi-gui's real 512x512 icon 40 ms, 1024x1024 noisy RGBA 62 ms, 2048x2048 161 ms, 4096x4096 1,228 ms, 8000x8000 flat (265 KB) 4,813 ms.
7. **nativeImage on main.** `createFromBuffer` + `resize` to 128 + `toPNG`: real 512 icon 5 ms, 1024 noisy RGBA 17 ms, 1024 JPEG q100 (2.2 MB) longest delay 29 ms, 2048 flat 11 ms, 2048 RGBA with 30% noise (8.2 MB, over the file limit) 81 ms, 4096 flat 44 ms, 4096 sparse noise 82 ms, 8000x8000 flat 158 ms (longest delay 167 ms, RSS +238 MB), the 16384 bomb 785 ms. Header-capped bombs, where the IDAT inflates to the image size plus 1 GiB of zeros: 2048x2048 16-bit 19 ms and RSS +17 MB; 1024x1024 16-bit 13 ms and RSS +9 MB. So Chromium stops at the size the header implies; the cost follows the header's pixel count.
8. **Off-main options for nativeImage.** In an Electron `utilityProcess`, `require("electron").nativeImage` is `undefined`. Worker threads cannot load Electron modules either. nativeImage can only run on main.
9. **Broken PNGs in nativeImage.** A structurally valid PNG with row filter 5 (1x1, and 32x32 with the bad filter on the first or the last row) and a 32x32 PNG with only half its rows: `isEmpty()` is true for all four. So they fail at normalization and the owner moves on to the next candidate.
10. **Text checks.** `isWellFormedSvg`: about 16-17 ms per MiB when warm, 21 ms for 1 MiB on a cold first call, 82 to 380 ms for a 5 MiB SVG. The index.html scan with its link parser: 1 MiB file longest delay 28 ms, 4.8 MiB file 120 ms. Real files in `~/Projects`: the 8 SVG icons are at most 4,298 bytes (median 949); root and `public/` index.html files are at most 3,244 bytes.

## Decisions

### No time limit; incomplete scans are flagged

Remove `SCAN_MAX_MILLISECONDS` and the `maxMilliseconds` option. The entry (5,000), depth (6) and size (5 MiB) limits stay; they depend only on the folder contents. The existing 20,000 file scenario still holds because the entry budget ends the scan.

A scan is incomplete when the project folder itself cannot be opened, or when opening or iterating a folder, or reading an AppIcon `Contents.json` or an index.html, fails with a code other than `ENOENT`, `ENOTDIR`, `EACCES`, `EPERM` or `ELOOP`. Those five describe the folder itself and give the same answer each time; anything else (for example `EMFILE`, `EIO`, `EBUSY`) may go away. For tests, the scan options gain `openDirectory` (default `fs.promises.opendir`), so a test can make one subfolder fail with a chosen error code. Likewise `statFile` replaces the file lookup, and a new `readFile` option replaces the reads of `index.html` and AppIcon `Contents.json`. `WorkspaceIconOwnerOptions` gains `scanOptions` passed through to the scan, so owner tests can inject the same reader. `scanWorkspaceIcons` returns `{ candidates, incomplete }`: on such an error it skips that folder or file, keeps walking within the limits, and sets `incomplete: true`. An unreadable project root gives `{ candidates: [], incomplete: true }`.

- A flag, not a thrown error: the candidates found before or after the failing folder are kept. Per the user's rule, an incomplete scan that found an icon must not be thrown away and rescanned. The existing scan tests change from reading an array to reading `.candidates`.
- Alternative: keep a much longer deadline. Rejected: any wall-clock limit can still fire under load and save a wrong "none".

### Retry delay in the owner

`ensureDetected` runs on every state sync, so a project whose folder is missing would be rescanned on every sync. The owner decides per result:

- Complete: store the icon, or "none" when no candidate normalizes (as today).
- Incomplete with a candidate that normalizes: store the icon. This is final, like any stored outcome, so `ensureDetected` never queues it again.
- Incomplete with no candidate that normalizes: store nothing and record the time.

The owner keeps an in-memory map `workspaceId -> time of the last incomplete scan` and skips automatic detection for that project until `retryDelayMs` (new option, default 60,000) has passed. "Detect icon again" ignores the delay. The map is kept in memory only.

### Store version 2 drops old "none" outcomes once

`workspace-icons.json` moves to `version: 2` with the same entry shape. The decoder accepts versions 1 and 2. When a version 1 file is loaded, its "none" entries are left out of memory; icon and hidden entries are kept. Every write uses version 2, so the drop happens once. Projects without an entry are queued by the next `ensureDetected` as usual.

- Alternative: a `rescanned` flag per entry or at file level. Same downgrade effect (the version 1 decoder rejects unknown keys) with more format surface.
- Alternative: ignore "none" entries older than a cutoff date. Rejected: hidden time-based rule in the decoder.
- Downgrade: an older build sees version 2 as unsupported, logs it, shows no icons and leaves the file as is. The feature shipped on the same day, so this is accepted.

### index.html links

After the directory walk, `scan.ts` reads `index.html` and `public/index.html`: regular files only, contained in the project, at most 1 MiB (spike 10), not counted toward the entry budget. A single-pass parser finds `<link>` tags across lines, skipping comments and script/style text, and keeps tags whose space-separated `rel` tokens include `icon` or `apple-touch-icon`.

- `data:` hrefs: accept `image/svg+xml` (optional parameters, optional `;base64`) and `image/png` with `;base64`. URL-encoded payloads go through `decodeURIComponent` (a malformed payload yields nothing). The decoded bytes must pass the inline data check below. The candidate carries the bytes (`inline: { extension, bytes }`).
- Every passing inline link is its own candidate. Naming: per html file and per kind, count every `data:` href of that kind in document order, whether it passes or not; the n-th is `<html path>#icon` for n = 1 and `<html path>#icon-<n>` otherwise (`#apple-touch-icon`, `#apple-touch-icon-<n>` for apple-touch links). The name is stable for an unchanged file and points at the declaration it came from. The first declaration keeps the name `index.html#icon` used so far.
- Path hrefs: strip `?` and `#` parts and percent-decode. Reject anything with a scheme or starting with `//`. A leading `/` resolves against the project folder, then `public/`; otherwise against the html file's folder. The result must have an accepted image extension and be a regular file of at most 5 MiB (1 MiB for SVG) inside the project folder after resolving symlinks. The candidate is that file.
- No network code is added; nothing in the scan can fetch.

### Inline data is checked, not decoded

The scan never decompresses or decodes an image (spike 4). The inline data check:

- PNG: signature, IHDR first with length 13 and valid header values (size 1 to 16,384 per side, known depth and color type, interlace 0 or 1), every chunk complete with a correct CRC computed by `zlib.crc32` (spike 5), at least one non-empty IDAT, IEND last with length 0. `imageDataFits` and its `inflateSync` are removed.
- SVG: the existing `isWellFormedSvg` text scan, at most 1 MiB.

A PNG that passes but cannot be decoded (bad row filter, short data) is rejected later by nativeImage (spike 9). Because every declaration is its own candidate and the owner tries candidates best first, moving on when one does not normalize, such a declaration no longer hides a later valid one. This replaces the stricter validators added during review; the reviewer kept finding cases where a stricter scan check was still incomplete.

### One raster decoder: nativeImage with a pixel cap (TASK-198)

`normalize.ts` keeps one raster path:

1. Read the size from the header only: PNG IHDR (for an ICO, the IHDR of its largest PNG entry; an ICO with only BMP entries has no usable entry and is rejected) or the first JPEG SOF0-SOF15 frame header (except DHT, JPG and DAC markers). No size, or more than 1,048,576 pixels: reject, no decode.
2. Call the injected `decodeRaster(bytes, 128)`. Production passes `decodeWithElectron` (nativeImage `createFromBuffer`, empty -> undefined, `resize` to fit 128 with `quality: "best"`, `toPNG`).
3. Accept the output only when its IHDR says at most 128x128.

ICNS still goes through `sips -Z 256` in a child process, then step 1-3. `decodePng`, `fitWithin`, `encodePng` and the CRC table are deleted from `png.ts`; it keeps `isPng`, `pngSize` and `isPngStructureValid`. `rasterFallback` becomes a required `decodeRaster` in `NormalizeIconOptions` and `WorkspaceIconOwnerOptions`.

Why a cap and not off-main decoding: nativeImage only exists on main (spike 8). Decoding off main would need a JS or WASM decoder in a worker, which is the second decode path TASK-198 asks to remove, and JPEG would still need Chromium. With the cap the worst measured block is 29 ms (spike 7), well under 100 ms, and Chromium decodes only what the header implies, so the cap also bounds decompressed output: at most 1024 x (1 + 1024 x 8) bytes, about 8.4 MB, for 16-bit RGBA. Real icons are at most 1024 px per side (AppIcon, Electron and Tauri build icons); a raster image above the cap is skipped and the next candidate is tried.

- Alternative: cap at 2048x2048. Rejected: 81 ms measured for a noisy 2048 image on this fast machine (spike 7) leaves no margin on slower hardware.
- Alternative: keep the JS codec in a worker thread. Rejected: two decoders, a separately bundled worker, and the codec stays code to maintain.

### Testing the 100 ms rule

Unit tests run in plain Node and have no nativeImage. Owner and scan unit tests inject a stub `decodeRaster` that accepts bytes with a readable PNG header and returns a fixed small PNG; they test outcomes, not decoding.

Real decoding is checked in the core lane. Test mode adds a main-process hook `normalizeWorkspaceIconProbe(base64, extension)`. It starts `monitorEventLoopDelay({ resolution: 5 })`, waits 20 ms, runs the production `normalizeIconBytes` with `decodeWithElectron`, waits 30 ms, and returns `{ maxDelayMs, rssGrowthMb, icon: { extension, width, height } | null }`. Spike 7 shows this probe reports 167 ms for an 8000x8000 decode, so a missing cap fails the check. "A raster icon is stored as a small PNG" moves to the core lane for the same reason. The scan's bomb check stays a unit test, measuring the Node process running it.

### Ranking

New order (lower is better): AppIcon set 1, build icon 2, apple-touch 3, Android launcher 4, declared `icon` link 5, favicon by name 6, logo 7. A linked `apple-touch-icon` file has kind apple-touch. A declared link is the icon the project actually serves, so it beats an unreferenced favicon file but not a native app icon. Candidates are de-duplicated by path, keeping the best rank, before sorting. Candidates from the same html file with the same rank keep document order (so `#icon-10` sorts after `#icon-2`).

### Favicon name variants

`classify` treats stems matching `/^favicon([-_].+)?$/` as favicons. Spike 2 shows this only adds the intended moo2-redo files across the user's projects.

## Risks / Trade-offs

- [A project on a very slow disk or network mount scans longer, and the serial queue holds other projects until it ends] -> The entry and depth limits still bound the work; the scan is async and does not block the UI.
- [An incomplete scan that found a lesser icon (say a logo) keeps it, even if the unread folder held a better one] -> Accepted by the user's rule; "Detect icon again" replaces it.
- [A transient error with nothing found means no outcome and a retry each minute while it persists] -> One cheap scan per minute per such project; it stops once a scan completes.
- [A raster icon above 1024x1024 pixels is skipped, so a project whose only icon is a large logo gets none] -> Real app icons are at most 1024 px; "Detect icon again" picks up a smaller file once added.
- [The 100 ms checks measure wall-clock event-loop delay, so a very slow or loaded CI machine could fail them] -> The worst measured case is 29 ms, about a third of the limit.
- [A `rel="icon"` link in a demo or docs `index.html` at the root may not be the project's own icon] -> Only the root and `public/` index.html are read, and the model still chooses among several candidates.

## Out of scope (backlog)

- SVG attributes repeated through different prefixes bound to the same namespace (review finding; backlog task created by the lead).
- The containment check-to-open race (TASK-220).
- The FIFO test calling `mkfifo` unconditionally on Windows (review note).
