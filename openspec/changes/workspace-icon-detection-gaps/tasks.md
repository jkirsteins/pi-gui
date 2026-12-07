# Tasks

## 1. Scan without a time limit

- [ ] 1.1 Write "a busy app still finds the icon" and "an unreadable project folder makes the scan incomplete" and "a failing subfolder read makes the scan incomplete" in `apps/desktop/tests/unit/workspace-icon-scan.spec.ts` and confirm they fail; then remove `SCAN_MAX_MILLISECONDS`/`maxMilliseconds` from `scan.ts` and add the `openDirectory` option and make `scanWorkspaceIcons` return `{ candidates, incomplete }` with `incomplete` set for the error codes listed in design.md, updating every existing test in `workspace-icon-scan.spec.ts` and the owner to read `.candidates`; verify all three pass and "a huge folder does not stall the scan" still passes

## 2. Owner and store

- [ ] 2.1 Write new `apps/desktop/tests/unit/workspace-icon-owner.spec.ts` with "an icon found by an incomplete scan is kept", "an incomplete scan stores nothing and is retried after the delay" and "old none found outcomes are detected once more" (fixture PNGs as in `workspace-icon-store.spec.ts`, `pick` returning null, `onScan` recording paths) and confirm they fail; then add `scanOptions` and `retryDelayMs` (default 60,000) to `WorkspaceIconOwner`, store an icon from an incomplete scan, store nothing and record the time when an incomplete scan yields no icon, and move `store.ts` to version 2, dropping version 1 "none" entries on load; verify all three pass and every test in `workspace-icon-store.spec.ts` still passes

## 3. Favicon name variants

- [ ] 3.1 Write "named favicon variants are found" and "icons of other projects are not taken" in `workspace-icon-scan.spec.ts` (moo2-redo layout plus a `favicon_*` file, and kirsteins.me layout) and confirm the first fails; then match `/^favicon([-_].+)?$/` in `classify`; verify both pass

## 4. index.html links

- [ ] 4.1 Write "an inline svg favicon is found", "a base64 png favicon is found", "a base64 svg favicon is found", "a linked icon file is found once", "remote and outside icon links are ignored" and "a declared icon ranks between apple-touch icons and favicon files" in `workspace-icon-scan.spec.ts` and confirm they fail; then add the html link reader, the `inline` candidate field, de-duplication by path and the new rank order to `scan.ts`, and `normalizeIconBytes` to `normalize.ts`; verify all six pass and the existing "tauri, android, apple-touch and logo icons are found" ranking still passes
- [ ] 4.2 Make the owner normalize inline candidates through `normalizeIconBytes`; write "an inline svg icon is shown inertly" in `apps/desktop/tests/core/workspace-icon.spec.ts` and verify it passes with the build prefix command from the spec

## 5. Integration

- [ ] 5.1 Run the full `workspace-icon-scan.spec.ts`, `workspace-icon-store.spec.ts`, `workspace-icon-owner.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts`, `pnpm --dir apps/desktop typecheck`, `openspec validate workspace-icon-detection-gaps --strict` and the baseline checks in `docs/ci-baseline.md`; verify all pass
- [ ] 5.2 Bundle the new `scan.ts` with esbuild outside the worktree and scan `~/Projects/pi-gui` (event loop blocked 2.5 s), `ragetetris`, `moo2-redo`, `kirsteins.me`, `GymApp`, `murdle`, `workbridge` and `webometer`; verify pi-gui, ragetetris and moo2-redo now have candidates, kirsteins.me has none, and the other four return the same candidates as before
- [ ] 5.3 Verify on the real Electron surface with the verify-pi-gui skill against a copy of the user data whose `workspace-icons.json` is version 1 with pi-gui stored as "none": after start, pi-gui's folder row shows its icon and the saved file is version 2; capture a screenshot
- [ ] 5.4 Update the "Workspace icons" note in `docs/architecture.md` (store version 2, no time limit) and verify the links resolve
