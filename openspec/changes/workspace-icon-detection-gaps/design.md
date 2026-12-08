# Design

## Context

- Detection lives in `apps/desktop/electron/workspace/workspace-icons/`. `scan.ts` walks the project breadth first with `fs.opendir` and returns ranked candidates. `owner.ts` runs one detection at a time in a serial queue, normalizes candidates best first (`normalize.ts`) and saves the outcome in `store.ts` (`workspace-icons.json`, strict decoder).
- `app-store.ts` calls `owner.ensureDetected(primaryWorkspaces)` on every state sync.
- The archived first version had a 2 second wall-clock deadline in the scan and saved "none" when it fired.
- The first version of this change (PR #45, review rounds 1 to 5) added a PNG structure checker, an SVG well-formedness checker, transient-error sorting with an `incomplete` flag and a retry timer, a store version bump with a migration, and main-thread delay probes. Each review round found new edge cases in them: PNG data after IEND, a symlinked `brand.svg` to `brand.txt` passing the SVG size cap, a delay probe that missed the end of the scan, a test not checking for orphan files. The user asked to cut these mechanisms instead of patching them.

## Spikes (background only; no requirement or test depends on these timings)

Run in `/tmp/icon-spike` and `/tmp/icon-spike2` on an Apple silicon Mac, Node 26 and Electron 37.10.3 (Node 22.21.1).

1. **Deadline (pi-gui).** Blocking the event loop for 2.5 s right after the old scan started made it return `[]`; unblocked it returned `apps/desktop/resources/icon.icns`, `icon.png` and `apps/website/public/icon.svg`.
2. **Favicon name pattern.** `/^favicon([-_].+)?$/` over the 44 folders in `~/Projects` added only moo2-redo's two `favicon-*-512.png` files (and their worktree copies).
3. **index.html links.** ragetetris's tag spans four lines; its URL-encoded data URI decodes to a 338 byte SVG. Other projects use root-relative hrefs into `public/`. Real `index.html` files are at most 3,244 bytes; real SVG icons at most 4,298 bytes.
4. **Scan-time inflate.** A 2.0 MB PNG claiming 16384x16384 16-bit RGBA with IDAT inflating to 2 GiB, inline in `index.html`: the old inflating checker blocked 2.3 s and added 4.3 GB RSS. Without inflate: 38 ms.
5. **Hand-written codec on main.** 512 px real icon 40 ms, 1024 px 62 ms, 4096 px 1,228 ms, 8000 px flat 4,813 ms.
6. **nativeImage on main.** Decode + resize to 128 + `toPNG`: 1024 px noisy PNG 17 ms, 1024 px JPEG q100 29 ms, 8000 px flat 158 ms (+238 MB), the 16384 bomb 785 ms. Bombs whose header is within the cap but whose IDAT holds 1 GiB extra: 13 to 19 ms, +9 to +17 MB, so Chromium decodes only what the header implies.
7. **nativeImage off main.** `undefined` in a `utilityProcess`; worker threads cannot load Electron modules.
8. **Broken PNGs.** nativeImage returns an empty image for PNGs with row filter 5 and with missing rows, so normalization rejects them.
9. **ICNS.** `sips -s format icns` makes an ICNS from a 512 px PNG and `sips -s format png -Z 256` converts it back.

## Decisions

### The scan only finds candidates

The scan lists candidates by location, name and declared links, applying only the entry, depth and size limits. It never decodes, decompresses or validates image bytes. `png.ts` keeps `isPng` and `pngSize` (header reads used by normalization) and loses `isPngStructureValid` and its `zlib` import. `svg.ts` is deleted.

- Inline data: `data:image/svg+xml` (URL-encoded or base64) whose decoded text contains `<svg` and is at most 1 MiB, and `data:image/png;base64` that decodes to at least one byte and at most 5 MiB. A malformed URL encoding yields nothing. Other media types yield nothing.
- Normalization alone judges: SVG must contain `<svg` and be at most 1 MiB (checked again, since a file can change after the scan); raster images go through the pixel cap and the decoder. The owner tries candidates best first and moves on when one fails.
- A broken SVG that contains `<svg` is stored and shows no image; the row already hides the image on load error. It stays inert: shown only through `<img>` from the `pi-workspace-icon:` URL with its CSP, as the existing "Icon content cannot run code" requirement says.
- TASK-224 (SVG attributes repeated through prefixes bound to one namespace) is moot: nothing checks SVG well-formedness any more.

Alternative: keep the checkers and fix each finding. Rejected by the user: every fix exposed the next edge case, and the decoder already gives the final answer.

### Symlinks are refused

A file counts only when `realpath(file) === join(realpath(projectPath), relativePath)`. Comparing against the project's real path keeps projects that are themselves opened through a symlink (for example `/tmp` on macOS) working. The folder walk already skips symlink entries. Linked hrefs are resolved lexically first; a path that leaves the project is rejected before any filesystem call.

`contained-file.ts` becomes one helper, `readProjectFile(projectReal, relativePath, maxBytes)`: realpath equality check, `lstat` is a regular file, `open` with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, `fstat` is a regular file within `maxBytes`, read. The inode re-check, the containment re-check after open and the `beforeOpen` test hooks are removed. It is used for `index.html`, AppIcon `Contents.json`, and every candidate file at normalization.

This removes the reviewer's `brand.svg -> brand.txt` case: the symlink is refused, so the SVG size cap by extension always sees the real name.

Residual race (TASK-220, now smaller): an intermediate folder inside the project can be swapped for a symlink between the realpath check and the open. `O_NOFOLLOW` covers the last path part only. Exploiting this needs write access to the project folder at the moment of detection.

### Only icon and hidden are final; others are rescanned once per start

- The store stays at version 1 and its entry shape is unchanged. The owner no longer writes "none". An existing "none" entry (from older builds) is treated as no entry.
- When a detection finds no usable icon, the owner removes the project's entry if it has one (so a "none" entry goes away, and "Detect icon again" on a project whose icon is gone shows no icon).
- The owner keeps an in-memory set of project ids scanned since this app start. `ensureDetected` queues a project only when it has no icon or hidden entry and is not in the set. The set is not persisted, so the next start scans those projects again. "Detect icon again" always scans.
- A read error at any step just makes that candidate unusable. There is no `incomplete` flag, no error-code sorting, no retry delay and no timer. The user's earlier rule still holds: a found icon is stored even if other parts of the scan failed.
- `scanWorkspaceIcons` returns the candidate array again (no result object).

Alternative: keep storing "none" with a timestamp and rescan after some time. Rejected: it brings back a timer, and the scan is cheap enough to run once per start.

### index.html links

`scan.ts` reads `index.html` and `public/index.html` through `readProjectFile`, at most 1 MiB, not counted toward the entry budget. The existing single-pass parser stays as it is: tags across lines, comments, `script` and `style` text, quoted attributes and tags cut off at the end of the file. It keeps tags whose `rel` tokens include `icon` or `apple-touch-icon`.

- Every inline candidate is its own candidate, named per html file and per kind by counting every `data:` href of that kind in document order: `#icon` for the first, `#icon-<n>` otherwise; `#apple-touch-icon` likewise. Equal ranks from one file keep document order.
- Path hrefs: strip `?` and `#` parts and percent-decode; reject schemes and `//`. A leading `/` resolves against the project folder, then `public/`; otherwise against the html file's folder. The file must have an accepted image extension, pass the symlink rule, be a regular file and be within the size limit (1 MiB for SVG). No network code exists in the scan.

### One raster decoder with a header pixel cap (TASK-198)

`normalize.ts`:

1. Read the size from the header only: PNG IHDR; the first JPEG SOF0 to SOF15 frame header (not DHT, JPG or DAC); for an ICO, the IHDR of its largest PNG entry (BMP-only ICO files are rejected). No size, or more than 1,048,576 pixels: reject without decoding.
2. Call the injected `decodeRaster(bytes, 128)`; production passes `decodeWithElectron` (nativeImage).
3. Accept the result only when its IHDR says at most 128x128.

ICNS goes through `sips -Z 256` in a child process, then steps 1 to 3. nativeImage only exists on main (spike 7), so decoding stays on main; the cap keeps each decode small (spike 6). The cap also bounds decompressed output, since Chromium decodes only what the header implies.

### Proving limits without timing

The user's rule: no test asserts a duration, an event-loop delay or "within N seconds". A harness wait for detection to finish is plumbing, not a behaviour.

- Decoder never called above the cap: unit tests with a recording stub decoder ("large images are rejected before decoding", "ico entries are decoded only within the pixel cap").
- The scan never decompresses or decodes: a grep for `zlib`, `inflate`, the deleted checkers, and decoder names in `scan.ts`.
- The scan is bounded: an injected `openDirectory` counts entries (at most 5,000); depth and size limits are fixtures; a grep proves `scan.ts` uses no clock or timer.
- The main-process probe hook (`probe.ts`, `normalizeWorkspaceIconProbe`) and the three core delay scenarios are removed. Real nativeImage decoding is still covered by the core scenario "a raster icon is stored as a small PNG" (PNG, JPEG and ICO).

Unit tests that need decoding inject a stub `decodeRaster` that accepts bytes with a readable PNG header and returns a fixed 16x16 PNG.

### Ranking and favicon names

Ranks (lower is better): AppIcon set 1, build icon 2, apple-touch 3, Android launcher 4, declared `icon` link 5, favicon by name 6, logo 7. Candidates are de-duplicated by path, keeping the best rank. `classify` treats stems matching `/^favicon([-_].+)?$/` as favicons (spike 2).

## Risks / Trade-offs

- [A project without an icon is scanned at every start] -> One bounded, async scan per such project, serial, in the background.
- [A broken SVG that contains `<svg` can be stored and shows no image] -> The row hides a failed image; "Detect icon again" or "Hide icon" handle it.
- [A raster icon above 1024x1024 pixels is skipped] -> Real app icons are at most 1024 px; the next candidate is tried.
- [Symlinked icons in a project are never used] -> Accepted for simplicity; such layouts are rare.
- [A `workspace-icons.json` written as version 2 by a development build of this change's first version] -> The version 1 decoder rejects it, icons stay off and the file is kept; deleting the file restores detection. Version 2 was never released.
- [The folder-swap race in TASK-220] -> Needs write access to the project during detection; tracked in the backlog.

## Out of scope (backlog)

- The check-to-open race (TASK-220).
- The FIFO test calling `mkfifo` unconditionally on Windows (TASK-225).
- Removing timing tests elsewhere in the project (TASK-240).
