# Design

## Context

The stage of a row comes from the tag in the thread's title, for example `[Discuss]`. `shownStage` in `apps/desktop/contracts/stage-title.ts` turns it into the stage that the row shows. The desktop sidebar and the phone projection both call it. Neither tells it that the row is a workflow row.

The lifecycle plugin drops the tag from a workflow thread, but only when the task has a name. Four open epics on the user's computer have no task name and carry `[Discuss]` (read from the app's data on 2027-01-01).

## Decisions

### 1. The rule lives in the shared core

`crates/pi-client-core/src/thread_marks.rs` gets `shown_stage(stage, merged, queued, workflow)`, next to `is_finished_stage`. It holds the whole rule, in this order:

1. A finished stage is returned as it is.
2. A workflow row gets nothing.
3. A merged pull request gives "Merged".
4. A task in the merge queue gives "Queued".
5. Otherwise the stage is returned.

`crates/pi-client-wasm/src/thread_list.rs` exports it as `shownStage`, and `contracts/client-core.ts` passes it on. `shownStage` in `stage-title.ts` stays the one function that both callers use. It gets the parameter `isWorkflow = false`, returns nothing when there is no stage, and otherwise only calls the core. It gives the core one fact about the pull requests: whether one of them is merged. Both callers pass the `isWorkflow` field of their row, so they cannot differ.

The rule is in Rust because `apps/desktop/AGENTS.md` puts client logic in the core. A new branch in `stage-title.ts` raises its count in `scripts/client-core-ratchet.json`, and the ownership check refuses that. With the move the count goes down from 21 to 18. `shownStage` joins `isFinishedStage` in the `stage-title` list of `scripts/check-client-core-owner.mjs`, so the rule cannot move back.

No cache: a call takes about 1 to 2 microseconds, and a row makes one for each render. The cache of `isFinishedStage` stays as it is.

Not chosen: clean the stored titles (the titles of running epics change only at their next run), and hide the pill in the iOS app (it leaves the desktop wrong and needs a new phone build).

### 2. A merged pull request does not count on a workflow row

The workflow step comes before the check for merged pull requests. A running epic that lists a merged pull request does not show "Merged". Only the finished stage in its own title shows.

### 3. A workflow row does not show "Queued"

The workflow step also comes before "Queued". The queue mark is drawn inside the stage badge, so it goes away too, on both devices.

This takes nothing visible away in practice. A task needs a name to leave discuss, and a named workflow thread already has no tag. With no tag, `shownStage` already returns nothing for a queued task. The Merge queue section of the sidebar and the queue status in the thread still show the place in the queue.

### 4. The ready mark and archiving stay correct

- Ready mark: the desktop reads it from the title, the phone from `stage`. They could differ only for a workflow thread whose title says `[Ready]`. The lifecycle plugin names no workflow thread so, and none of the 11 saved workflows has such a title. No code is added for it.
- Archive without a question: both ask unless the thread is finished. A finished title stage still reaches the phone, so an ended epic archives without a question on both. A running epic with a merged pull request now asks on both. Before, the phone did not ask and the desktop did.

## Spike

Run on 2027-01-01 in a clone of `7d6ca5bf8` in the scratch folder, with the two tests of this change. The rows from "Does the rule work from the core?" on are from a second run on `70a70ac61`, with the rule in the core.

| Question | Result |
| --- | --- |
| Does the desktop draw both pills? | Yes. Before the fix, the real Electron row of "[Discuss] Running epic" shows "Workflow" and "Discuss". |
| Does the phone get the stage? | Yes. Before the fix, the summary has the stage "discuss". |
| Does decision 1 fix both for stored titles? | Yes. Both tests pass after it, with no rename and no run. |
| Do existing tests still pass? | Yes: all of `phone-projection.spec.ts` and `stage-title.spec.ts` (38 passed), and "a merged pull request shows the merged badge" in the real app. |
| Does the rule work from the core? | Yes. `phone-projection.spec.ts`, `stage-title.spec.ts` and `thread-list-parity.spec.ts` pass (39). In the real app, "a workflow row shows no working stage" and "a merged pull request shows the merged badge" pass. |
| Does all of `sidebar-stage-badge.spec.ts` pass? | Not proven. 10 of 16 passed, on a computer with a load average of 250 to 850. The other 6 failed on slow start, slow save or an app that did not quit in 120 s, not on a wrong stage. In a second run 2 of the 6 passed and 1 failed; the run was stopped before the other 3. Task 2.1 runs the file again. |
| Does the ownership check accept it? | Yes, and its own 24 tests pass. The count is 18. |
| Do the Rust tests, clippy, the format check and the type check pass? | Yes, for the two crates and the desktop app. |
| What does a call cost? | 0.7 to 2.4 microseconds in Node. |
| Can a test use an old build of the core? | Yes. The unit tests load `crates/pi-client-wasm/pkg`, which git ignores, and do not build it. With a build from before the change, the phone check fails on correct code. With a build from before a later edit, it passes on a broken rule. So build the core first (`pnpm build:client-core`). The sidebar check builds it itself. |

## Review bar

The checks prove which pills a workflow row, an ended workflow row and a normal row have in the real desktop sidebar, and which `stage` the phone gets for them and for a subtask lead. The phone check also proves that a merged pull request does not count.

They leave out:

- The iOS app itself. Its code does not change, and it draws no stage pill when it gets no `stage`.
- A workflow thread in the merge queue (decision 3). The Rust test of `shown_stage` covers the rule.
- The look of the pills. It does not change.
