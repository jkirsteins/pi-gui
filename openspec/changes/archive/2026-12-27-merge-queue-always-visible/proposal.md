## Why

The merge queue shows only while it holds a task, and a ready task passes through in seconds. The user never saw the queue and concluded that merges bypass it. The user asked for a row that is always visible, shows how much is queued and opens the details on a tap, and for a mark on each queued thread.

No backlog task is linked; the user asked for this change directly.

## What Changes

- The sidebar always shows one "Merge queue" row with a summary: what is merging, waiting and being fixed, whether a lane is paused, or "Empty" with the time of the last merge.
- The row opens the details: the lanes as today, and a new "Recently merged" list of the last 10 merges that went through the queue.
- A queued thread's sidebar row shows a queue mark with its place, in place of the text line "Approved for merge - ...". The full text stays as the mark's tooltip and in the thread.
- `merge-queue.json` keeps the merged list. The file version does not change.
- The phone is not part of this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `merge-queue`: the sidebar section is always shown and collapsed, the queue keeps its last 10 merges, and a queued thread's row shows a mark.
