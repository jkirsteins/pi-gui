# Design

## Context

- Folder rows are drawn by the workspace row in `apps/desktop/src/features/threads/sidebar.tsx`. Its leading slot (`.workspace-row__icon`) is absolutely positioned and swaps between a folder icon and a chevron, so in the expanded state no folder icon is visible. The project name (`.workspace-row__name`) sits at the shared label column required by `sidebar-thread-hierarchy`.
- `WorkspaceRecord` (`apps/desktop/contracts/desktop-state.ts`) is projected from catalog entries in `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`). The catalog belongs to `packages/catalogs`; it should not learn about icons.
- Thread titles come from `generateThreadTitle` in `packages/pi-sdk-driver/src/thread-title-generator.ts`, which resolves the thread model or a fixed fallback list (`resolveTitleModel`) and runs a tool-less in-memory agent session. Its prompt lives in `thread-title-prompt.ts`.
- The renderer already loads app-owned binary content through the privileged `TOOL_IMAGE_SCHEME` protocol registered in `apps/desktop/electron/main.ts`; that is the precedent for serving icons without exposing file paths or Node to the renderer.
- Persistence owners write with the atomic writer and decode their own format (see `docs/architecture.md`, Persistent data). UI state is strictly versioned; adding icon state there would force a version bump for unrelated data.

## Goals / Non-Goals

**Goals:**

- Detection that is cheap, bounded, runs off the UI path and works with no model credentials.
- Icon state owned by one desktop owner with its own file, so it can be dropped without touching catalogs or UI state.

**Non-Goals:**

- Choosing an icon by hand (file picker) - "Hide icon" and "Detect icon again" cover wrong picks for now.
- Watching the project for icon changes; re-detection is explicit.
- Icons for time grouping rows, thread rows or the window title.

The empty workspace page (`App.tsx`, `.empty-panel`) shows the same `iconUrl` at 48x48 above the heading; stored raster icons are at most 128x128 so they stay sharp at 48px on 2x displays.

- Vision models or sending image bytes to any provider.

## Decisions

### Heuristic scan first, model only as a tie-breaker

The scan walks the project with a fixed allowlist of locations and name patterns and gives each candidate a rank (AppIcon set > Electron/Tauri build icon > apple-touch-icon > Android `mipmap-*/ic_launcher*` > favicon > `logo*`/`icon*` in `assets`, `public`, `static`, `resources`, `src/assets`). Only when there are two or more candidates does it ask the model.

- Alternative: let the model explore the repo with tools. Rejected: slow, costly, non-deterministic, and needs file-read tools in a background session.
- Alternative: pure heuristic. Viable, but a monorepo often has several apps and a docs logo; the model resolves "which one is this project" from the folder name and paths for almost no cost.

### Model call reuses the title model path

Add `pickWorkspaceIcon(workspace, { projectName, candidates, signal })` to the driver next to `generateThreadTitle`, sharing `resolveTitleModel` (no selected model, so the fallback list applies) and the in-memory, tool-less session setup. The prompt lives in a new `workspace-icon-prompt.ts`. The answer is accepted only if, trimmed, it equals one of the candidate paths. Desktop tests inject a fake through the existing override pattern (`generateThreadTitleOverride` style) so core tests never need a provider.

### A desktop `WorkspaceIconOwner` in Electron main

New module `apps/desktop/electron/workspace/workspace-icons/` with:

- `scan.ts`: pure, bounded filesystem scan returning ranked candidates (unit tested with fixture folders). Uses `fs.opendir` breadth-first with an entry and time budget, skips a fixed ignore list plus dot-folders.
- `normalize.ts`: PNG/JPEG -> `nativeImage` resized to 128x128 max, written as PNG; SVG -> copied as-is (it is only ever shown via `<img>`, see security); ICO -> largest embedded PNG entry, else skipped; ICNS -> converted with `sips` on macOS only, otherwise not a candidate. AppIcon sets read `Contents.json` and yield only the largest image.
- `store.ts`: `workspace-icons.json` (`{ version: 1, entries: { [workspaceId]: { status: "icon" | "none" | "hidden", file?, sourcePath?, detectedAt } } }`) and icon files at `userData/workspace-icons/<workspaceId>-<hash>.<png|svg>`, written with the shared atomic writer and decoded strictly like other owners.
- The owner runs detection in a single serial background queue: once per primary workspace without an entry after startup sync and after a workspace is added, and on explicit re-detect. When an entry changes it triggers the normal state refresh.

Keyed by workspace id, so a renamed project keeps its icon and a removed and re-added project is detected again only if its id changed.

### Serving icons and projecting them into state

Register a privileged `pi-workspace-icon:` scheme (same privileges as the tool-image scheme). `pi-workspace-icon://icon/<workspaceId>?v=<hash>` returns the stored file with the right content type, or 404. `buildWorkspaceRecords` receives an `iconUrlFor(workspaceId)` lookup and adds optional `iconUrl` to primary records; worktree records resolve through `rootWorkspaceId` in the renderer rather than carrying a copy. The `v` hash busts the image cache after re-detection.

### Rendering

The icon is a 16x16 `<img class="workspace-row__project-icon">` inside the select button, placed at the label column, with the name after it and a 6px gap. The leading chevron/folder slot is untouched, so the shared icon column holds. Because the label start is now the icon's left edge (spec delta), the existing name column and thread-title offset still hold. `object-fit: contain`, `border-radius: 4px`, `draggable={false}`, empty `alt` (decorative; the name is the label). On `onError` the row falls back to no image.

Menu items "Hide icon" and "Detect icon again" go into the existing workspace menu and call two new IPC methods (`hideWorkspaceIcon`, `detectWorkspaceIcon`) routed to the owner through the workspace IPC group. Hidden entries are not auto-detected again.

### Security

- SVG is only displayed through `<img>`, where browsers do not run scripts or fetch external resources; the renderer never inlines icon markup.
- The protocol resolves only ids present in the owner's store to files inside `userData/workspace-icons/`; request paths are never joined onto the filesystem.
- The scan does not follow symlinks and only reads files under the project path.

## Risks / Trade-offs

- [Monorepo with many apps picks the "wrong" app icon] -> Model tie-break plus "Hide icon"/"Detect icon again"; a manual picker can follow.
- [Large repos make the scan slow] -> Entry, depth and time budgets; scan is serial and off the UI path; results are cached so it runs once.
- [Model call costs tokens per project] -> Only with 2+ candidates, once per project, paths only (a few hundred tokens).
- [ICO with only BMP entries or ICNS off macOS] -> Treated as not a candidate rather than shown broken.
- [Stale icon after the project changes its logo] -> Explicit "Detect icon again"; no file watching.

## Migration Plan

Additive. On first launch with the feature, every primary workspace without an entry is queued for detection. Rollback is removing the feature; `workspace-icons.json` and `userData/workspace-icons/` become unused and are harmless.
