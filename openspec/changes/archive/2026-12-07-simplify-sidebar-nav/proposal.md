# Proposal

## Why

The sidebar's top navigation lists Threads, Scheduled, Skills, Extensions and Settings. Skills and Extensions are rarely used and are already reachable from Settings and the command palette, and the Threads entry is confusing because the thread list sits right below it and selecting a thread already returns to the conversation view.

## What Changes

- Remove the "Threads", "Skills" and "Extensions" buttons from the sidebar's top navigation. The navigation keeps "New thread", "Scheduled" and "Settings".
- Skills and Extensions stay reachable through Settings ("Skills and extensions" in the settings nav) and through the command palette. No behaviour of those surfaces changes.
- Leaving the Scheduled view is done by selecting a thread in the sidebar list or starting a new thread, both of which already switch to the conversation view.
- Existing desktop tests that opened Skills or Extensions through the removed sidebar buttons are changed to open them through Settings or the command palette.

## Capabilities

### New Capabilities

- `sidebar-nav`: which entries the sidebar's top navigation shows, and how the views that are not listed there stay reachable.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/src/features/threads/sidebar.tsx`: nav buttons removed. The `onOpenSkills` and `onOpenExtensions` props are used only by those buttons and are removed, as are the `SkillIcon` and `ExtensionIcon` imports (used only there). `FolderIcon` stays: it is used elsewhere in the file.
- `apps/desktop/src/app/App.tsx`: stops passing `onOpenSkills` / `onOpenExtensions` to the sidebar. Its `openSkills` and `openExtensions` functions stay, because the command palette uses them.
- Desktop e2e tests under `apps/desktop/tests/core/` that click the sidebar Skills, Extensions or Threads buttons.
- New e2e test `apps/desktop/tests/core/sidebar-nav.spec.ts` and its `test:core:sidebar-nav` script in `apps/desktop/package.json`.
