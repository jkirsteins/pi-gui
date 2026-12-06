# Proposal

## Why

The sidebar's thread list does not show its hierarchy. A folder header ("pi-gui") starts in the same column as the threads under it, so it reads as one more thread. Threads at the same level start their titles in different columns: a thread with children is pushed right by its expand chevron, and a lead thread by its stage badge ("Build", "Review"). Child threads start left of their parent's title, so they look shallower than their parent. "Show more", "Pinned" and "Archived" each use yet another column.

Measured on the current build (workspace grouping): the folder name starts at x=40 and a plain thread's title at x=39. A "[Build]" parent's title starts at 107 and a "[Review]" parent's at 118, while their children's titles start at 73. "Show more" starts at 38. The folder chevron is at 17, the Pinned header at 16, and the Archived chevron at 44 with its label at 64. Archived row titles start at 63.

## What Changes

- Every section header (folder, Pinned, Archived, and the time sections such as "Today") draws its icon or chevron in one shared column and its label in one shared column.
- Every top-level thread row starts its title in one shared column, indented under the header label column, whatever chevron, status dot or stage badge the row has. This covers folder threads, time-section threads, pinned rows and archived rows.
- Each nesting level indents child titles by one fixed step from their parent's title.
- "Show more" lines up with the top-level titles of the list it expands, not with any child level.
- A lead thread's stage badge moves from in front of the title to the right of it, next to the time. A long title truncates before the badge, and the badge stays fully visible.

- Worker threads (nested children) read as secondary: their titles use a fainter, still legible color, so the main thread is the one that draws the eye. A selected worker is drawn at full strength.
- Every parent starts collapsed at launch. A parent the user expands stays expanded while the app runs. Selecting a hidden child from elsewhere still reveals it.
- A collapsed parent shows how many workers it hides, and a running indicator when any hidden worker is running.

Not changing: the grouping modes, the subtitle text, the badge colors, folder collapse behavior, drag-and-drop, and which threads nest under which parent.

## Capabilities

### New Capabilities

- `sidebar-thread-hierarchy`: how the sidebar thread list shows its levels (section headers, top-level threads, nested child threads, "Show more") where a lead thread's stage badge sits in its row, how worker threads are styled, and how parents collapse and summarize their workers.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/src/features/threads/sidebar.tsx` (thread row, folder row, pinned, archived and time-section headers, stage badge placement).
- `apps/desktop/src/styles/sidebar.css` (row slots, indentation, header columns). The in-flight `fix-stage-badge-contrast` change only edits the badge's colors in `.session-row__stage`; this change keeps that class and its modifiers, so the two do not conflict.
- `apps/desktop/src/features/threads/thread-groups.ts` (`visibleThreadShortcutOrder` and `flattenThreadTrees` take the expanded set instead of the collapsed set, so Cmd-number shortcuts skip hidden workers).
- `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` assumes children are listed at launch; it is updated to expand the parent first. Its other assertions stay.
- New test `apps/desktop/tests/core/sidebar-hierarchy.spec.ts` and script `test:core:sidebar-hierarchy` in `apps/desktop/package.json`.
