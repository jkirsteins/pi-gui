## Why

Nothing showed how much disk space a task takes. On 2026-12-30 one task's scratch folder grew from 16 GB to 125 GB in an afternoon, and the disk went from 113 GB free to 43 GB before anyone saw it. The same day three tasks held about 30 GB each in Rust build folders. The user asked for the size per task, measured in a way that is not resource intensive, and only cares about macOS. No backlog task is linked.

Counting a folder is too slow to do often: one 38.7 GB task folder with 237,000 files took 169 seconds at background priority.

## What Changes

- **The file system keeps the total.** APFS can keep a running total of everything under a folder, if the folder is marked while it is empty (`apfs.util -M`). A read (`apfs.util -S`) then takes about 8 ms. pi-gui marks each new worktree, and its scratch folder, at creation. It now makes the scratch folder itself, empty, with the worktree.
- **pi-gui reads each open task's size in its 60-second progress pass.** One call per folder, only for folders it marked. It never asks for a folder it did not mark, because the tool then walks the whole tree.
- **A task of 5 GB or more shows its size on its sidebar row,** first on the task progress line, so a narrow row does not cut it. A heavy task without progress (in discuss, done, or Freeform) shows the size alone.
- **Settings > General lists the disk space of open tasks,** largest first, with the total and the number of tasks that are not measured.

## Spike findings (macOS 27.0.1)

- The total was exact against a full count (81,920,000 bytes; 20,400 items), also after deletes and after a folder was moved in from outside.
- `git worktree add` into a marked empty folder works. A marked folder is deleted as any other.
- Writing 20,000 files took 2.6 s in a marked folder and 3.5 s in a plain one: no cost that could be measured.
- The library call `dirstat_np` in its fast-only mode answers "not supported" even for a marked folder, so pi-gui runs the tool.
- Cloned files count in full, as in every size tool.

## Limits

- **Only tasks started after this change.** A folder cannot be marked once it has content. Older open tasks count as "not measured" until they are archived.
- **macOS on APFS only.** Elsewhere nothing is marked or shown.
- **The phone does not show the size.** Its thread row has no task progress line; that needs a new field in the remote protocol and a new app build.

## Capabilities

### New Capabilities

- `task-disk-space`: marking, reading and showing the disk space of open tasks.

### Modified Capabilities

- `sidebar-task-progress`: a heavy task's size leads the progress line, and a heavy task without progress shows the size.

## Impact

- New: `apps/desktop/electron/platform/worktrees/folder-totals.ts`, `task-storage-owner.ts`; `apps/desktop/contracts/disk-size.ts`, `task-storage.ts`.
- Changed: `worktree-manager.ts`, `worktree-tracking.ts` (one new field per record), `task-progress-owner.ts`, `app-store.ts`, `desktop-state.ts`, the General settings section and its texts.
- Cost: two process starts of about 8 ms per measured task per minute.
