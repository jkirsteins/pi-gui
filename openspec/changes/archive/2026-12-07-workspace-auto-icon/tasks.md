# Tasks

## 1. Candidate scan

- [x] 1.1 Add `apps/desktop/electron/workspace/workspace-icons/scan.ts`: bounded breadth-first scan (5,000 entries, 2s, depth 6, 5 MiB, no symlinks, ignore list) returning ranked candidates per the design's location table, with AppIcon `Contents.json` resolved to its largest image; verify with new `apps/desktop/tests/unit/workspace-icon-scan.spec.ts` covering "an iOS AppIcon set is found", "electron and web icons are found", "tauri, android, apple-touch and logo icons are found", "dependency folders are skipped" and "a huge folder does not stall the scan"
- [x] 1.2 Add the choice step (single candidate -> no model; several -> injected picker; invalid answer or no model -> top rank) and verify the four "One candidate is chosen" scenarios in `workspace-icon-scan.spec.ts` pass with a fake picker that records its request

## 2. Model pick in the driver

- [x] 2.1 Add `packages/pi-sdk-driver/src/workspace-icon-prompt.ts` and `pickWorkspaceIcon` reusing `resolveTitleModel` and the tool-less session setup from `thread-title-generator.ts` (extract the shared setup rather than duplicating it), exposed on `PiSdkDriver` with an override hook like `generateThreadTitleOverride`; verify with `packages/pi-sdk-driver/test/workspace-icon-picker.test.mts` that the request holds the candidate paths and project name only, an exact candidate answer is returned, and no usable model returns null without a request
- [x] 2.2 Run `pnpm --filter "@pi-gui/pi-sdk-driver..." run build` and the existing `thread-title-generator.test.mts` to confirm title generation is unchanged

## 3. Normalize, store and serve

- [x] 3.1 Add `normalize.ts` (PNG/JPEG via `nativeImage` to max 128x128 PNG, SVG copied as-is, ICO largest PNG entry, ICNS via `sips` on macOS only) and `store.ts` (`workspace-icons.json` v1 with strict decode and the shared atomic writer, files under `userData/workspace-icons/`); verify with `apps/desktop/tests/unit/workspace-icon-store.spec.ts` covering "a raster icon is stored as a small PNG", round-trip, corrupt-file rejection without overwrite, and that no file is written inside the project folder
- [x] 3.2 Add `WorkspaceIconOwner` with a serial detection queue, wire it in `app-store.ts` (detect after startup sync and after workspace add for primary workspaces with no entry; never for worktrees) and register the `pi-workspace-icon:` privileged protocol in `main.ts` resolving only stored ids; verify `pnpm --dir apps/desktop typecheck` passes and `node scripts/check-host-boundary.mjs` plus `scripts/state-owner-boundary.test.mjs` stay green
- [x] 3.3 Add optional `iconUrl` to `WorkspaceRecord` and set it in `buildWorkspaceRecords` from the owner lookup; add a test-mode icon-picker override in `main.ts` next to `generateThreadTitleOverride`; verify `apps/desktop/tests/unit/desktop-app-state.spec.ts` still passes

## 4. Sidebar and menu

- [x] 4.1 Render `<img class="workspace-row__project-icon">` before the name in `sidebar.tsx` (worktree rows resolve via `rootWorkspaceId`, hide on load error) and style it in `styles/sidebar.css` at 16x16 with a 6px gap; add new `apps/desktop/tests/core/workspace-icon.spec.ts` with "a detected icon appears before the name", "a project without icons is unchanged" and "a worktree thread sits under its project's icon", and verify they pass
- [x] 4.2 Add "a folder with a project icon lines up with one without" to `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`, and verify it and the existing sidebar-hierarchy tests pass via `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy`
- [x] 4.3 Add "Hide icon" and "Detect icon again" to the workspace menu with `hideWorkspaceIcon`/`detectWorkspaceIcon` through contracts, preload and workspace IPC; verify "hiding the icon persists" and "detecting again picks up a new icon" in `workspace-icon.spec.ts`, and that `test:core:workspace-menu` still passes
- [x] 4.4 Verify persistence and safety scenarios in `workspace-icon.spec.ts`: "the icon survives a restart without a new scan", "a project without icons is not scanned again on restart", "deleting the source file keeps the stored icon" and "a scripted SVG is shown inertly"

- [x] 4.5 Show the stored icon at 48x48 above the project name on the empty workspace page in `apps/desktop/src/app/App.tsx` (worktree selections resolve via `rootWorkspaceId`, hide on load error); verify "the empty page shows the icon above the name" and "the empty page of a project without an icon is unchanged" in `workspace-icon.spec.ts`

## 5. Integration

- [x] 5.1 Run `openspec validate workspace-auto-icon --strict` and the baseline checks in `docs/ci-baseline.md`, and verify they pass
- [x] 5.2 Verify on the real Electron surface with the verify-pi-gui skill: add this repo and a Wordlike-like iOS project, confirm both folder rows show their icons in expanded and collapsed states, and capture a screenshot
- [x] 5.3 Add a short "Workspace icons" note to `docs/architecture.md` Persistent data (owner, file, protocol) and verify the links resolve

## Workflow follow-up

- Archive the change after review with the openspec-archive-change skill.
