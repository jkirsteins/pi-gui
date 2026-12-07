# Tasks

## 1. Scan without a time limit

- [x] 1.1 Write "a busy app still finds the icon" and "an unreadable project folder makes the scan incomplete" and "a failing subfolder read makes the scan incomplete" in `apps/desktop/tests/unit/workspace-icon-scan.spec.ts` and confirm they fail; then remove `SCAN_MAX_MILLISECONDS`/`maxMilliseconds` from `scan.ts` and add the `openDirectory` option and make `scanWorkspaceIcons` return `{ candidates, incomplete }` with `incomplete` set for the error codes listed in design.md, updating every existing test in `workspace-icon-scan.spec.ts` and the owner to read `.candidates`; verify all three pass and "a huge folder does not stall the scan" still passes

## 2. Owner and store

- [x] 2.1 Write new `apps/desktop/tests/unit/workspace-icon-owner.spec.ts` with "an icon found by an incomplete scan is kept", "an incomplete scan stores nothing and is retried after the delay" and "old none found outcomes are detected once more" (fixture PNGs as in `workspace-icon-store.spec.ts`, `pick` returning null, `onScan` recording paths) and confirm they fail; then add `scanOptions` and `retryDelayMs` (default 60,000) to `WorkspaceIconOwner`, store an icon from an incomplete scan, store nothing and record the time when an incomplete scan yields no icon, and move `store.ts` to version 2, dropping version 1 "none" entries on load; verify all three pass and every test in `workspace-icon-store.spec.ts` still passes

## 3. Favicon name variants

- [x] 3.1 Write "named favicon variants are found" and "icons of other projects are not taken" in `workspace-icon-scan.spec.ts` (moo2-redo layout plus a `favicon_*` file, and kirsteins.me layout) and confirm the first fails; then match `/^favicon([-_].+)?$/` in `classify`; verify both pass

## 4. index.html links

- [x] 4.1 Write "an inline svg favicon is found", "a base64 png favicon is found", "a base64 svg favicon is found", "a linked icon file is found once", "remote and outside icon links are ignored" and "a declared icon ranks between apple-touch icons and favicon files" in `workspace-icon-scan.spec.ts` and confirm they fail; then add the html link reader, the `inline` candidate field, de-duplication by path and the new rank order to `scan.ts`, and `normalizeIconBytes` to `normalize.ts`; verify all six pass and the existing "tauri, android, apple-touch and logo icons are found" ranking still passes
- [x] 4.2 Make the owner normalize inline candidates through `normalizeIconBytes`; write "an inline svg icon is shown inertly" in `apps/desktop/tests/core/workspace-icon.spec.ts` and verify it passes with the build prefix command from the spec

## 5. Integration (first pass)

- [x] 5.1 Run the full `workspace-icon-scan.spec.ts`, `workspace-icon-store.spec.ts`, `workspace-icon-owner.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts`, `pnpm --dir apps/desktop typecheck`, `openspec validate workspace-icon-detection-gaps --strict` and the baseline checks in `docs/ci-baseline.md`; verify all pass
- [x] 5.2 Bundle the new `scan.ts` with esbuild outside the worktree and scan `~/Projects/pi-gui` (event loop blocked 2.5 s), `ragetetris`, `moo2-redo`, `kirsteins.me`, `GymApp`, `murdle`, `workbridge` and `webometer`; verify pi-gui, ragetetris and moo2-redo now have candidates, kirsteins.me has none, and the other four return the same candidates as before
- [x] 5.3 Verify on the real Electron surface with the verify-pi-gui skill against a copy of the user data whose `workspace-icons.json` is version 1 with pi-gui stored as "none": after start, pi-gui's folder row shows its icon and the saved file is version 2; capture a screenshot
- [x] 5.4 Update the "Workspace icons" note in `docs/architecture.md` (store version 2, no time limit) and verify the links resolve

## 6. Inline checks without decoding (review round 4)

- [x] 6.1 Write "a compression bomb in index.html is listed without inflating it", "every inline declaration is listed in order" and "svg and index.html files over 1 MiB are skipped" in `apps/desktop/tests/unit/workspace-icon-scan.spec.ts`, and change "a base64 png favicon is found" to compare the candidate bytes; confirm the new ones fail; then remove `imageDataFits` and the inflate from `isPngStructureValid` (CRC via `zlib.crc32`), make every passing inline link its own candidate with the `#icon`/`#icon-<n>` naming and document order from design.md, and add the 1 MiB SVG and index.html limits; verify all four pass
- [x] 6.2 Remove the review-round tests that required the scan to reject structurally valid but undecodable PNGs (wrong inflated size, empty or invalid image data after a valid one); keep the structure cases (bad CRC, missing IEND, empty IDAT); verify the full `workspace-icon-scan.spec.ts` passes

- [ ] 6.3 Write "inline png data with a broken structure is not a candidate" in `workspace-icon-scan.spec.ts` (bad IDAT CRC, no IEND, empty IDAT, a chunk before IHDR, then a valid PNG -> only `index.html#icon-5`; each broken one alone -> no candidates); fold the existing "png data without image data or an end chunk is not a candidate" cases into it or keep both; verify it passes

## 7. One raster decoder that never blocks the app (TASK-198)

- [x] 7.1 Write "no hand-written PNG decoder remains" (its grep command) and confirm it fails; then rewrite `normalize.ts` to the header pixel cap (PNG IHDR, JPEG SOF, ICO PNG entry) and a required `decodeRaster` (production `decodeWithElectron`), delete `decodePng`, `fitWithin`, `encodePng` and the CRC table from `png.ts`, and pass `decodeRaster` through `WorkspaceIconOwner`; give owner and scan unit tests a stub decoder; remove the decoder-only tests from `workspace-icon-store.spec.ts`; verify the grep check passes and `workspace-icon-owner.spec.ts` and `workspace-icon-store.spec.ts` pass
- [x] 7.2 Add the test-mode hook `normalizeWorkspaceIconProbe` in `main.ts` as described in design.md; write "a 1024 pixel icon normalizes without blocking the app", "an oversized image is rejected before decoding", "a compression bomb is not inflated", "a raster icon is stored as a small PNG" and "a broken first inline icon does not hide a later one" in `apps/desktop/tests/core/workspace-icon.spec.ts`; verify each passes with the build prefix command from the spec, and that "an oversized image is rejected before decoding" fails when the pixel cap is removed

## 8. Integration (second pass)

- [x] 8.1 Run the full `workspace-icon-scan.spec.ts`, `workspace-icon-store.spec.ts`, `workspace-icon-owner.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts`, `pnpm --dir apps/desktop typecheck`, `openspec validate workspace-icon-detection-gaps --strict` and the baseline checks in `docs/ci-baseline.md`; verify all pass
- [x] 8.2 Repeat 5.2 with the new code and verify the same results, with ragetetris still `index.html#icon`
- [x] 8.3 Verify on the real Electron surface with the verify-pi-gui skill that pi-gui, ragetetris and moo2-redo rows show their icons; capture a screenshot
- [x] 8.4 Update the "Workspace icons" note in `docs/architecture.md` (one raster decoder, 1024x1024 pixel cap, scan checks without decoding) and verify the links resolve

## 9. Scenarios added by the coverage audit

Existing tests now named by scenarios (no work, keep them passing): "a failing file lookup makes the scan incomplete", "an unreadable favicon stores nothing and is retried", "same rank inline candidates keep document order", "an index.html reached through a symlinked folder is not read", "a FIFO named like an icon or index.html does not block the scan", and the parser tests matched by `-g "commented ones are not|link text inside script or style|cut off by the end of the file"`.

- [ ] 9.1 Write "the depth and file size limits still hold" and "relative and root-relative links resolve" in `workspace-icon-scan.spec.ts`; verify both pass
- [ ] 9.2 Add the `readFile` scan option (used for `index.html` and AppIcon `Contents.json`) and write "a failing index.html or Contents.json read makes the scan incomplete" in `workspace-icon-scan.spec.ts`; verify it passes
- [ ] 9.3 Extend "remote and outside icon links are ignored" with the malformed URL-encoded SVG and the URL-encoded (not base64) PNG; extend "svg and index.html files over 1 MiB are skipped" with the linked `brand.svg` case; extend "inline png data with a broken structure is not a candidate" with the IHDR width 0, interlace 2 and valid Adam7 cases (expected `index.html#icon-7`, `index.html#icon-8`); verify all three pass
- [ ] 9.4 Write "detect icon again ignores the retry delay" in `workspace-icon-owner.spec.ts`; verify it passes
- [ ] 9.5 Write "ico entries are decoded only within the pixel cap" and "an icns icon is converted by sips and then decoded" (skipped off macOS) in `workspace-icon-store.spec.ts` with a recording stub decoder; reject a decoder result larger than 128x128 in `normalize.ts` if not done yet; verify both pass on macOS
- [ ] 9.6 Extend the core "a 1024 pixel icon normalizes without blocking the app" with a `favicon.ico` whose only entry is the 1024 noisy PNG; verify it passes with the build prefix command

