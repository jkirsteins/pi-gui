## Context

The clicked window hides the row with its own patch until main answers. Main's `archiveSession` publishes nothing before its slow step. `archivePending` is a mark that main already projects into the state. The shared core leaves marked threads out of the list, for the windows and for the phone projection. Today only "Done and archive" sets the mark.

### Spike

The real app was built in the scratch folder and driven with two windows, a relay and a test phone. "Alpha" had an open card and a worker. The slow step was held, and each archive call was slowed by 2 s.

| Question | Unchanged code | With the mark |
| --- | --- | --- |
| Clicked window: row gone after the accepted question | 15 ms, never back | 15 ms, never back |
| Second window while the archive is held | Row stays until the archive ends | Row leaves when main starts |
| Phone while held, after a resync, after a reconnect | Alpha and its worker listed | Both removed, and absent from each snapshot |
| "Alpha" fails after its worker was archived | Alpha listed, worker archived. The second window never lost the row | Alpha back in both windows and on the phone, worker stays archived |

More results with the mark:

- An archive started on the phone while the desktop showed the thread: the row left the desktop. The open chat stayed until the archive ended, then the window moved to "Keep me". A second archive from the phone was refused with "The thread is archived".
- The phone core, unchanged, passes a test of the message order in the new `remote-client-core` scenario.
- `archive-finished-task`, `archive`, `responsive-actions` and `slow-work-outside-queue` pass. In `sidebar-quick-answers`, "merge from the sidebar joins the merge queue and closes the card" fails. It fails on unchanged code too (two runs of two). TASK-533 tracks it.

### Spike: the code before the instant archive

Commit `361b02089` (2026-12-24) made the clicked window hide the row at once. It came to `jk` with PR #236 on the same day. In its parent, `09ea098c0`, the clicked window only shows "Archiving...". Neither `09ea098c0` nor today's code marks the thread in main for a sidebar archive.

`09ea098c0` was built in its own scratch folder. The test archived a thread with an open card from the sidebar. Each archive call was slowed by 2 s, and 3 s were added after the card closes, before the thread is archived. The same test ran on today's code, with the same delays and without this change. Times are from the accepted question.

| Window | Before the card closes | Card closes, at about 2 s | Then | Row leaves |
| --- | --- | --- | --- | --- |
| Clicked, `09ea098c0` | Listed, "waiting" mark, "Archiving..." | "running" mark | "unseen" mark | 5.1 s |
| Second, `09ea098c0` | Listed, "waiting" mark | "running" mark | "unseen" mark | 5.4 s |
| Clicked, today | Gone after 11 ms | Gone | Gone | 11 ms |
| Second, today | Listed, "waiting" mark | "running" mark | "unseen" mark | 5.6 s |

The result was the same when another thread was open in the clicked window. The "running" mark showed for 0.1 to 0.3 s. The "unseen" mark stayed until the archive ended.

So when the card closes, the listed row changes from waiting to running. This fits the words "active again". Today it still happens in every window that was not clicked. The missing mark explains it, and no other cause was found.

**The user's exact case is not proven.** The version, window and device they used are not known.

## Goals / Non-Goals

**Goals:** one mark, owned by main, that covers the whole archive on every surface.

**Non-Goals:** everything the proposal lists as not in this change.

## Decisions

### 1. Main sets the existing mark before the slow step

A new host method `markArchiving(target, family)` in `app-store.ts` calls `archivePending.announce` with the target and its family, then `noteRequested`, then `emit()`. `archiveSession` calls it after it takes `viewBefore` and before `runSlowStep`. Nothing is awaited between `beginArchiving` and this call. The family is the `archiveFamilyOf` result that the archive already uses.

`noteRequested` keeps the mark when the archive stops the run. Without it, `noteStatus` drops the mark when the run ends.

### 2. The mark ends after the result is published

`clearArchivePending` moves to the outer `finally`, next to `endArchiving`. On success, `refreshState` has then already published `archivedAt`. On failure, `archiveSession` first calls `refreshState()`, which publishes the threads that were archived. Then the mark is cleared, and `withError` publishes the others without it. So there is no state in which an archived thread looks active.

### 3. An archived thread is never marked

`withArchivePending` skips threads with `archivedAt`. The final `refreshState` therefore publishes clean rows while the mark still exists. No extra publish is needed.

Without this rule, the state that main returns from the archive call has the thread archived and still marked (three runs of three). With it, the thread has no mark (three runs of three). The Archived group at the end is right in both cases, because a later publish drops the mark. So the phone scenario checks the returned state, and the first scenario checks the group.

### 4. Main's selection still moves when the archive ends

`viewBefore` and `selectionAfterHeldArchive` do not change. A refresh in the middle of the archive keeps the selected thread, also when it is marked. If the archive fails, the window is still on the thread. Moving the selection at the start would need a way back after a failure.

The cost: when the phone starts the archive, a desktop window that shows the thread keeps its chat open until the archive ends, as today.

### 5. Overlaps

- **"Done and archive" on the same lead:** both use the lead's key. `announce` widens the existing mark, and the end of the archive clears it.
- **A parent and its child archived at the same time:** each has its own mark. A thread is hidden while any mark has it.
- **A second archive from the phone:** `archiveIfLive` reads `archivingThreads`, which does not change.

### 6. No client logic in TypeScript

The mark is main's state. The rule that hides marked threads is already in `pi-client-core`.

### 7. New requirements beside the old ones

The new rules are two short added requirements. The two existing archive requirements stay true and do not change. Strict validation refuses a changed requirement with more than 500 characters, and adding the new rules there would pass that limit.

## Risks / Trade-offs

- Two windows can archive the same thread in the short time before main starts the first archive. If the first one fails, its end clears the mark while the second one runs, and the row can show for that time. This is accepted.
- The second window and the phone hide the row when main starts the archive, not at the click. Only the clicked window reacts before main does.

## Review bar

The checks prove, in the real app with a real relay and a test phone client:

- which rows each window draws, on every frame, from the click to the end of the archive;
- which threads main sends to the phone, also after a reconnect;
- that both windows list the thread in the Archived group at the end, and that main returns no archived thread with the mark;
- the state after a part-way failure, and the error under the clicked row;
- in the phone core, the row and the error when a refusal comes after a removal.

They leave out, as accepted risk: the iOS screen itself, animation, the overlap cases in Decision 5, the desktop selection for an archive started on the phone (seen in the spike only), and the exact case the user reported.

The first three scenarios fail on unchanged code. In "A thread with an open card stays gone while its archive runs", only the second-window part fails today. The first-window part is a regression check. The `remote-client-core` scenario is a regression test: it passes today, and this change makes its message order common.
