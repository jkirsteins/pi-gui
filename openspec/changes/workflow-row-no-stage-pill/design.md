# Design

## Context

The stage of a row comes from the tag in the thread's title, for example `[Discuss]`. `shownStage` in `apps/desktop/contracts/stage-title.ts` turns it into the stage that the row shows. The desktop sidebar and the phone projection both call it. Neither tells it that the row is a workflow row.

The lifecycle plugin drops the tag from a workflow thread, but only when the task has a name. Four open epics on the user's computer have no task name and carry `[Discuss]` (read from the app's data on 2027-01-01).

## Decisions

### 1. The rule lives in `shownStage`

`shownStage` gets a fourth parameter, `isWorkflow = false`. Directly after the line that returns a missing or finished stage, it returns `undefined` when `isWorkflow` is true. Both callers pass the `isWorkflow` field of their row. One function decides for both, so they cannot differ.

Not chosen: clean the stored titles (the titles of running epics change only at their next run), and hide the pill in the iOS app (it leaves the desktop wrong and needs a new phone build).

### 2. A merged pull request does not count on a workflow row

The new line comes before the check for merged pull requests. A running epic that lists a merged pull request does not show "Merged". Only the finished stage in its own title shows.

### 3. A workflow row does not show "Queued"

The new line also comes before "Queued". The queue mark is drawn inside the stage badge, so it goes away too, on both devices.

This takes nothing visible away in practice. A task needs a name to leave discuss, and a named workflow thread already has no tag. With no tag, `shownStage` already returns nothing for a queued task. The Merge queue section of the sidebar and the queue status in the thread still show the place in the queue.

### 4. The ready mark and archiving stay correct

- Ready mark: the desktop reads it from the title, the phone from `stage`. They could differ only for a workflow thread whose title says `[Ready]`. The lifecycle plugin names no workflow thread so, and none of the 11 saved workflows has such a title. No code is added for it.
- Archive without a question: both ask unless the thread is finished. A finished title stage still reaches the phone, so an ended epic archives without a question on both. A running epic with a merged pull request now asks on both. Before, the phone did not ask and the desktop did.

## Spike

Run on 2027-01-01 in a clone of `7d6ca5bf8` in the scratch folder, with the two tests of this change.

| Question | Result |
| --- | --- |
| Does the desktop draw both pills? | Yes. Before the fix, the real Electron row of "[Discuss] Running epic" shows "Workflow" and "Discuss". |
| Does the phone get the stage? | Yes. Before the fix, the summary has the stage "discuss". |
| Does decision 1 fix both for stored titles? | Yes. Both tests pass after it, with no rename and no run. |
| Do existing tests still pass? | Yes: all of `phone-projection.spec.ts` and `stage-title.spec.ts` (38 passed), and "a merged pull request shows the merged badge" in the real app. |

## Review bar

The checks prove which pills a workflow row, an ended workflow row and a normal row have in the real desktop sidebar, and which `stage` the phone gets for them and for a subtask lead. The phone check also proves that a merged pull request does not count.

They leave out:

- The iOS app itself. Its code does not change, and it draws no stage pill when it gets no `stage`.
- A workflow thread in the merge queue (decision 3). It follows from the same line of code.
- The look of the pills. It does not change.
