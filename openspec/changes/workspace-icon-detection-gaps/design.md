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

## Decisions

### No time limit; incomplete scans are flagged

Remove `SCAN_MAX_MILLISECONDS` and the `maxMilliseconds` option. The entry (5,000), depth (6) and size (5 MiB) limits stay; they depend only on the folder contents. The existing 20,000 file scenario still holds because the entry budget ends the scan.

A scan is incomplete when the project folder itself cannot be opened, or when opening or iterating a folder, or reading an AppIcon `Contents.json` or an index.html, fails with a code other than `ENOENT`, `ENOTDIR`, `EACCES`, `EPERM` or `ELOOP`. Those five describe the folder itself and give the same answer each time; anything else (for example `EMFILE`, `EIO`, `EBUSY`) may go away. For tests, the scan options gain `openDirectory` (default `fs.promises.opendir`), so a test can make one subfolder fail with a chosen error code. `WorkspaceIconOwnerOptions` gains `scanOptions` passed through to the scan, so owner tests can inject the same reader. `scanWorkspaceIcons` returns `{ candidates, incomplete }`: on such an error it skips that folder or file, keeps walking within the limits, and sets `incomplete: true`. An unreadable project root gives `{ candidates: [], incomplete: true }`.

- A flag, not a thrown error: the candidates found before or after the failing folder are kept. Per the user's rule, an incomplete scan that found an icon must not be thrown away and rescanned. The existing scan tests change from reading an array to reading `.candidates`.
- Alternative: keep a much longer deadline. Rejected: any wall-clock limit can still fire under load and save a wrong "none".

### Retry delay in the owner

`ensureDetected` runs on every state sync, so a project whose folder is missing would be rescanned on every sync. The owner decides per result:

- Complete: store the icon, or "none" when no candidate normalizes (as today).
- Incomplete with a candidate that normalizes: store the icon. This is final, like any stored outcome, so `ensureDetected` never queues it again.
- Incomplete with no candidate that normalizes: store nothing and record the time.

The owner keeps an in-memory map `workspaceId -> time of the last incomplete scan` and skips automatic detection for that project until `retryDelayMs` (new option, default 60,000) has passed. "Detect icon again" ignores the delay. The map is not persisted, so a restart retries at once.

### Store version 2 drops old "none" outcomes once

`workspace-icons.json` moves to `version: 2` with the same entry shape. The decoder accepts versions 1 and 2. When a version 1 file is loaded, its "none" entries are left out of memory; icon and hidden entries are kept. Every write uses version 2, so the drop happens once. Projects without an entry are queued by the next `ensureDetected` as usual.

- Alternative: a `rescanned` flag per entry or at file level. Same downgrade effect (the version 1 decoder rejects unknown keys) with more format surface.
- Alternative: ignore "none" entries older than a cutoff date. Rejected: hidden time-based rule in the decoder.
- Downgrade: an older build sees version 2 as unsupported, logs it, shows no icons and leaves the file as is. The feature shipped on the same day, so this is accepted.

### index.html links

After the directory walk, `scan.ts` reads `index.html` and `public/index.html` (regular files only, not symlinks, at most 5 MiB, not counted toward the entry budget). It finds `<link\b[^>]*>` tags case-insensitively across lines, parses `rel` and `href` (double, single or unquoted values), and keeps tags whose space-separated `rel` tokens include `icon` or `apple-touch-icon`.

- `data:` hrefs: accept media type `image/svg+xml` (optional parameters, optional `;base64`) and `image/png` with `;base64`. URL-encoded payloads go through `decodeURIComponent` (a malformed payload yields nothing). The decoded bytes must be at most 5 MiB and pass the same check as files: the SVG test in `normalize.ts`, or the PNG signature. The candidate carries the bytes (`inline: { extension, bytes }`) and path `<html path>#icon` or `#apple-touch-icon`, first usable link per kind per file.
- Path hrefs: strip `?` and `#` parts and percent-decode. Reject anything with a scheme or starting with `//`. A leading `/` resolves against the project folder, then `public/`; otherwise against the html file's folder. The result must have an image extension the scan accepts, be a regular file (`lstat`, not a symlink) of at most 5 MiB, and its `realpath` must be inside the project folder's `realpath`. The candidate is that file.
- No network code is added; nothing in the scan can fetch.

`normalize.ts` gains `normalizeIconBytes(bytes, extension, options)`; `normalizeIcon(path)` reads the file and calls it. The owner calls `normalizeIconBytes` for inline candidates. An inline SVG is stored as an `.svg` file and served through the existing `pi-workspace-icon:` protocol with the same CSP, so the "Icon content cannot run code" requirement applies unchanged.

### Ranking

New order (lower is better): AppIcon set 1, build icon 2, apple-touch 3, Android launcher 4, declared `icon` link 5, favicon by name 6, logo 7. A linked `apple-touch-icon` file has kind apple-touch. A declared link is the icon the project actually serves, so it beats an unreferenced favicon file but not a native app icon. Candidates are de-duplicated by path, keeping the best rank, before sorting.

### Favicon name variants

`classify` treats stems matching `/^favicon([-_].+)?$/` as favicons. Spike 2 shows this only adds the intended moo2-redo files across the user's projects.

## Risks / Trade-offs

- [A project on a very slow disk or network mount scans longer, and the serial queue holds other projects until it ends] -> The entry and depth limits still bound the work; the scan is async and does not block the UI.
- [An incomplete scan that found a lesser icon (say a logo) keeps it, even if the unread folder held a better one] -> Accepted by the user's rule; "Detect icon again" replaces it.
- [A transient error with nothing found means no outcome and a retry each minute while it persists] -> One cheap scan per minute per such project; it stops once a scan completes.
- [A `rel="icon"` link in a demo or docs `index.html` at the root may not be the project's own icon] -> Only the root and `public/` index.html are read, and the model still chooses among several candidates.
