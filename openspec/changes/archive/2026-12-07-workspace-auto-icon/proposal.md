# Proposal

## Why

In folder grouping every project header looks the same (a chevron and a name), so telling "pi-gui" from "Wordlike" at a glance depends on reading the label. Most projects already ship a canonical icon (an iOS/macOS AppIcon set, an Electron build icon, a web favicon or logo), and showing it in front of the project name makes the sidebar scannable the way a dock or app switcher is.

## What Changes

- Detect a project icon for each top-level workspace (not per worktree; a worktree uses its root workspace's icon) by scanning the project folder for known icon locations: Xcode `AppIcon.appiconset`, Electron/Tauri build icons, Android launcher icons, web favicons, apple-touch icons and logo files.
- When the scan finds more than one plausible candidate, ask the same small model already used for thread titles to pick the canonical one from the list of candidate paths (text only, no image upload). With no usable model, the highest-scoring heuristic candidate wins.
- Normalize the chosen file to a small PNG, at most 128x128 (an SVG is copied unchanged and only ever shown as an image, so its scripts never run) in the app's user data, and remember the result per workspace, including "no icon found", so detection runs once per workspace, not on every launch.
- Show the icon in the folder row directly before the project name ("<icon> Wordlike") in both expanded and collapsed states; a project with no icon looks exactly as it does today.
- Show the same icon larger (48x48) above the project name on the project's empty page.
- Add two workspace menu actions: "Detect icon again" (re-runs detection) and "Hide icon" (keeps the current folder look for that workspace until detected again).

## Capabilities

### New Capabilities

- `workspace-icon`: how a project's icon is found, chosen, stored, shown in its sidebar folder row and on its empty page, refreshed and hidden.

### Modified Capabilities

- `sidebar-thread-hierarchy`: the "Section headers share one column" requirement defines a folder row's label start as the left edge of its project icon when the row shows one, so folder rows with and without icons still line up with Pinned and Archived.

## Impact

- `apps/desktop/electron`: new workspace-icon owner (scan, model pick, normalize, persist `workspace-icons.json` plus icon files under userData), a privileged protocol to serve icon files to the renderer, and IPC for re-detect/hide.
- `packages/pi-sdk-driver`: a `pickWorkspaceIcon` call that reuses the thread-title model resolution and fallback list, with its prompt in one file.
- `apps/desktop/contracts`: `WorkspaceRecord` gains an optional icon URL.
- `apps/desktop/src/features/threads/sidebar.tsx`, `styles/sidebar.css` and the empty workspace page in `apps/desktop/src/app/App.tsx`: render the icon and the two menu items.
- No new dependencies; image resizing uses Electron `nativeImage`.
