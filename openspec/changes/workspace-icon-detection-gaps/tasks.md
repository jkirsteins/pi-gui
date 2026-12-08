# Tasks

## 1. Done in earlier rounds and still valid

- [x] 1.1 Scan without a time limit (`SCAN_MAX_MILLISECONDS` removed), `openDirectory` scan option
- [x] 1.2 Favicon name variants (`/^favicon([-_].+)?$/`) with "named favicon variants are found" and "icons of other projects are not taken"
- [x] 1.3 index.html link reader (multi-line tags, comments, script/style, quoted attributes, cut-off tags), inline candidates with `#icon`/`#icon-<n>` naming and document order, linked files, rank order, de-duplication by path
- [x] 1.4 One raster decoder: header pixel cap in `normalize.ts`, required `decodeRaster` (production `decodeWithElectron`), hand-written decoder and encoder removed, ICO and ICNS through the same path
- [x] 1.5 1 MiB limits for SVG and `index.html`

## 2. Delete the checkers (the scan only finds candidates)

- [ ] 2.1 Delete `svg.ts`. In `png.ts` delete `isPngStructureValid` and the `zlib` import, keeping `isPng` and `pngSize`. In `scan.ts` accept an SVG data URI when its decoded text contains `<svg` (at most 1 MiB) and a base64 PNG data URI when it decodes to 1 byte to 5 MiB. In `normalize.ts` accept an SVG when it contains `<svg` and is at most 1 MiB
- [ ] 2.2 Write "inline data is not judged by the scan" in `apps/desktop/tests/unit/workspace-icon-scan.spec.ts`; change "every inline declaration is listed in order" to the new fixture (gif data URI, two valid SVGs, apple-touch PNG -> `#apple-touch-icon`, `#icon-2`, `#icon-3`); verify both pass and the spec's grep "No image checker or decompression remains" exits 0
- [ ] 2.3 Delete the tests that required the scan or normalization to judge structure: "svg content is checked whole and must be well formed", "an interlaced png favicon is a candidate and a damaged one is not", "png data without image data or an end chunk is not a candidate", "an svg element with a repeated attribute is rejected", "inline png data with a broken structure is not a candidate", "a compression bomb in index.html is listed without inflating it"; verify the full `workspace-icon-scan.spec.ts` passes

## 3. Refuse symlinks

- [ ] 3.1 Replace `readPinnedFile` in `contained-file.ts` with `readProjectFile(projectReal, relativePath, maxBytes)` as in design.md (realpath equality, `lstat` regular file, `open` with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, `fstat` regular file within the limit). Use it for `index.html`, AppIcon `Contents.json`, linked files and every candidate file at normalization; candidate stat in the scan applies the same realpath rule. Remove the `beforeOpen`, `containedIn` and `onError` options and the scan's `statFile`, `readFile` and `beforeOpen` options
- [ ] 3.2 Write "symlinked icons, linked files and index.html are refused" in `workspace-icon-scan.spec.ts`; verify it, "symlinked AppIcon images and Contents.json pointing outside the project are not candidates", "an index.html reached through a symlinked folder is not read" and "remote and outside icon links are ignored" pass
- [ ] 3.3 Delete "a linked icon swapped for an outside symlink is not read" and "a file swapped between the containment check and the open is not read" (race tests that need the removed hooks; the race is TASK-220)

## 4. Only icon and hidden are final

- [ ] 4.1 In `scan.ts` delete the `incomplete` flag, `WorkspaceIconScanResult`, `isStableReadError`, `isTransientFilesystemError` and `noteError`; return the candidate array; update every caller and test from `.candidates` back to the array
- [ ] 4.2 In `owner.ts` delete `lastIncomplete`, `retryDelayMs`, `DEFAULT_RETRY_DELAY_MS` and the transient-error handling; add the in-memory set of projects scanned since start; treat a "none" entry as no entry; when nothing usable is found, remove the project's entry (and its old icon file) instead of writing "none"
- [ ] 4.3 In `store.ts` return to version 1 only: delete the version 2 format and the migration; delete `setNone`; add `remove(workspaceId)`; the decoder keeps accepting "none" entries in version 1 files
- [ ] 4.4 In `apps/desktop/tests/unit/workspace-icon-owner.spec.ts` delete "an icon found by an incomplete scan is kept", "an incomplete scan stores nothing and is retried after the delay", "old none found outcomes are detected once more", "an unreadable favicon stores nothing and is retried", "detect icon again ignores the retry delay" and "a corrupt icns is not usable and none is stored once"; write "projects without an icon are scanned once per start", "an unreadable candidate is skipped" and "detecting again with no icon left shows no icon"; verify all three pass
- [ ] 4.5 In `apps/desktop/tests/unit/workspace-icon-scan.spec.ts` delete "a busy app still finds the icon", "an unreadable project folder makes the scan incomplete", "a failing subfolder read makes the scan incomplete", "a failing file lookup makes the scan incomplete" and "a failing index.html or Contents.json read makes the scan incomplete"
- [ ] 4.6 In `apps/desktop/tests/core/workspace-icon.spec.ts` replace "a project without icons is not scanned again on restart" with "a project without icons is scanned again at the next start"; verify it passes with the build prefix command
- [ ] 4.7 Update `workspace-icon-store.spec.ts` "a corrupt icon file is rejected and not overwritten" so a `version: 2` file is rejected; verify the store spec passes

## 5. No timing tests

- [ ] 5.1 Delete `probe.ts` and the `normalizeWorkspaceIconProbe` hook in `main.ts`; delete the core tests "a 1024 pixel icon normalizes without blocking the app", "an oversized image is rejected before decoding" and "a compression bomb is not inflated"
- [ ] 5.2 Rewrite "a huge folder does not stall the scan" to count entries through an injected `openDirectory` (at most 5,000) with no duration; remove the 5 second check from "a FIFO named like an icon or index.html does not block the scan"; verify both pass and the spec's grep "The scan has no clock" exits 0
- [ ] 5.3 In `apps/desktop/tests/core/workspace-icon.spec.ts`, replace explicit time-limit assertions (such as shared 10 second deadlines) with waiting for detection to finish through the existing `workspaceIconsSettled` hook, then asserting outcomes; verify "a detected icon appears before the name", "detecting again picks up a new icon", "an inline svg icon is shown inertly" and "a broken first inline icon does not hide a later one" pass
- [ ] 5.4 Write "large images are rejected before decoding" in `workspace-icon-store.spec.ts` with a recording stub decoder; extend the core "a raster icon is stored as a small PNG" to a 1024x1024 JPEG and a `favicon.ico` with a 1024x1024 PNG entry; verify both pass

- [ ] 5.5 In `apps/desktop/src/features/threads/workspace-project-icon.tsx` and the sidebar folder row, expose the icon load state on the row as `data-project-icon` (`"shown"` after load, `"failed"` after an error; absent without an icon URL); the component already renders nothing after `onError`. Write "a broken svg is stored and the row falls back" in `apps/desktop/tests/core/workspace-icon.spec.ts`, waiting on `workspaceIconsSettled` and then on `data-project-icon="failed"`; verify it passes with the build prefix command

## 6. Integration

- [ ] 6.1 Run the full `workspace-icon-scan.spec.ts`, `workspace-icon-store.spec.ts`, `workspace-icon-owner.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts`, `pnpm --dir apps/desktop typecheck`, `openspec validate workspace-icon-detection-gaps --strict` and the baseline checks in `docs/ci-baseline.md`; verify all pass
- [ ] 6.2 Bundle the new `scan.ts` with esbuild outside the worktree and scan `~/Projects/pi-gui`, `ragetetris`, `moo2-redo`, `kirsteins.me`, `GymApp`, `murdle`, `workbridge` and `webometer`; verify pi-gui, ragetetris and moo2-redo have candidates, kirsteins.me has none, and the other four return the same candidates as before this change
- [ ] 6.3 Verify on the real Electron surface with the verify-pi-gui skill that pi-gui, ragetetris and moo2-redo rows show their icons, and that a project without an icon is scanned again after a restart; capture a screenshot
- [ ] 6.4 Update the "Workspace icons" note in `docs/architecture.md` (scan finds, normalization judges; symlinks refused; icon and hidden final, others rescanned per start; store version 1; one raster decoder with a 1024x1024 cap) and verify the links resolve
