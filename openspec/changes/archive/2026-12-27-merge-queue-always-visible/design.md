# The merge queue is always visible

## Intent

The merge queue shows only while it holds a task. A task that is already up to date and green passes through in seconds (pull request #270: 23 seconds), so the user never sees the queue and cannot tell whether merges go through it. The user wants one row that is always there, says how much is queued, opens the details on a tap, and a mark on each queued thread.

## Goals

- The sidebar always has one "Merge queue" row with a one-line summary. It is collapsed by default, so a long queue adds no rows.
- A problem shows on the collapsed row: a paused lane or a task that is being fixed changes the summary and its colour.
- The details list the lanes as today and add "Recently merged": the last 10 merges that went through the queue, with the time and how long each was queued.
- A queued thread's row shows a queue mark with its place, in place of the text line "Approved for merge - ...".

## Non-goals

- The phone. Its row, details sheet and thread mark come in a follow-up change after pull request #260 (phone glass UI) is merged. That change adds the summary and the merged list to the phone protocol.
- How the queue works: order, updates, checks, time limits and messages do not change.
- The queue doing clean updates or the merge itself.

## Anti-goals

- A queue file written by this build must still load in the previous build, and the other way round. A file that fails to decode turns the queue off, so a format mistake would stop every merge.
- The always-present row must not hide "Resume" or a failed leave: an error or a pause must be visible without opening the details.

## Approaches

1. One always-visible row that expands in place (picked). No new surface, and a paused lane can colour the row.
2. Keep the section as it is and add an empty state. Still many rows when the queue is long, which the user called spam.
3. A separate Merge queue page or tab. More to build, and the user loses the at-a-glance count.

## Decisions

1. Merged list. `MergeQueueMergedRecord { id, workspaceId, sessionId, title, repository, base, pr, url, joinedAt, mergedAt }` in `apps/desktop/contracts/merge-queue.ts`. The queue owner adds one record, newest first, whenever it drops an entry because its pull request is MERGED, and keeps at most `MERGED_HISTORY_MAX = 10`. The title is the lead's thread title at that moment.
2. File. `merge-queue.json` gets the optional key `merged`. An absent key reads as an empty list. The file version stays 1: the previous build ignores keys it does not know and writes the file without `merged`, which only loses the history.
3. State. `DesktopAppState.mergeQueueMerged: readonly MergeQueueMergedRecord[]`, published together with the lanes.
4. Summary, one shared function `mergeQueueSummary(lanes, merged, nowMs): { text, attention, count }`:
   - no lane: "Empty - last merge <ago>" when there is a merged record, else "Empty";
   - else the parts that are not zero, joined with ", ", in this order: "Lane paused" (or "<n> lanes paused"), "<n> merging" (tasks at the head: updating, checks or merging), "<n> waiting", "<n> fixing";
   - `attention` is true when a lane is paused or a task is fixing; `count` is the number of tasks.
   - `<ago>` is "just now" under 1 minute, then "<n> min ago", "<n> h ago" from 60 minutes, "<n> d ago" from 24 hours.
5. Queued time of a merged record, `queuedForText(joinedAt, mergedAt)`: "<n> s" under 1 minute, "<n> min" under 1 hour, else "<n> h".
6. Sidebar. `MergeQueueSection` always renders: a toggle button (`data-testid="merge-queue-toggle"`, `aria-expanded`) with the heading "Merge queue" and the summary (`data-testid="merge-queue-summary"`, `data-attention`). Collapsed by default; the open state is the component's own and is not saved. Open, it shows the lanes as today, then "Recently merged" (`data-testid="merge-queue-merged"`), one row per record: title, "#<pr>", the merge time as HH:MM and "<queued> in queue". A row click opens the thread when it still exists. A lane's resume error and an entry's leave error show under the collapsed row too.
7. Thread mark. A queued lead's row shows a queue icon and a short text in place of the line: the place ("2") while waiting, "Head" at the head, "Fixing" (attention colour) while fixing. Its `title` and `aria-label` are the full line "Approved for merge - ...". The thread's own status above the composer keeps the full text.

8. Titles. A queue row and a "Recently merged" row show the task the way its thread row does: the title without the stage tag and the backlog id (`splitStageTitle(title).title` from `apps/desktop/contracts/stage-title.ts`), then the backlog id when there is one. Today the queue shows the raw thread title, "[Ready] TASK-437.4: Auto-archive finished sub threads", while the thread row shows "Auto-archive finished sub threads" with "Ready" and "TASK-437.4" beside it, so the two do not look like the same task. `MergeQueueEntryView` gets `title` (the cleaned title) and `backlogTask?`. The phone gets the cleaned title through the existing projection with no phone change; the backlog id on the phone follows in the phone change.

9. Stage pill. A lead whose task is in the queue shows the stage "Queued" in place of "Ready" or "Merge", on the desktop row and on the phone row. The thread's title tag is not changed; `shownStage` in `apps/desktop/contracts/stage-title.ts` gets a third parameter `queued: boolean` and returns "Queued" for a stage that is not finished. `ThreadStage` gains "Queued". The phone shows any stage text it gets, so it needs no change. A queued row no longer shows the "ready" indicator (the check mark), because nothing waits for the user.

## Left to the builder

- The icon's drawing and the row's exact spacing and colours, within the sidebar's existing tokens.
- Where in the thread row the mark sits, next to the row's existing badges.
