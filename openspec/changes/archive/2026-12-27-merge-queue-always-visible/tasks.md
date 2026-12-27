# The merge queue is always visible - implementation plan (desktop)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One always-visible, collapsed "Merge queue" row in the desktop sidebar with a summary, details with the last 10 merges, and a queue mark on each queued thread's row.

**Architecture:** The queue owner in main records each merge and saves the list in `merge-queue.json`. The list is published in the app state next to the lanes. The summary text is a pure function in the contracts, so the window computes it with its own clock. The sidebar section becomes a disclosure.

**Tech Stack:** TypeScript, React, Electron main, Playwright unit and Electron core tests, OpenSpec.

**Spec:** `openspec/changes/merge-queue-always-visible/design.md`

## Global Constraints

- Work on the branch `jk` in the primary checkout. Do not create a branch.
- Do not edit `crates/` or `apps/ios/`: the phone follows in a later change.
- `MERGE_QUEUE_FILE_VERSION` stays 1. `merged` is an optional key.
- Run tools directly, as listed in `openspec/changes/one-questions-decision/tasks.md`, Global Constraints.
- Commit after each task. End commit messages with the session's attribution lines. Do not push.

## Review Focus

1. An old queue file (no `merged` key) must load with an empty list and must not turn the queue off. Test in Task 2.
2. A malformed `merged` list must fail to decode like any other malformed part, and the file must stay unchanged. Test in Task 2.
3. A merged task whose thread was archived: its "Recently merged" row must show and must not open a thread that is gone. Test in Task 3.
4. A pull request merged by hand while it waits (not at the head) must be listed too. Test in Task 2.
5. The collapsed row with a paused lane must say so, so the user is not left waiting on a lane that picks no head. Test in Task 1 and Task 3.

---

### Task 1: The summary and the merged record

**Files:**
- Modify: `apps/desktop/contracts/merge-queue.ts`
- Test: `apps/desktop/tests/unit/merge-queue-summary.spec.ts` (new)

**Interfaces:**
- Produces, all exported from `contracts/merge-queue.ts`:
  - `interface MergeQueueMergedRecord { readonly id: string; readonly workspaceId: string; readonly sessionId: string; readonly title: string; readonly repository: string; readonly base: string; readonly pr: number; readonly url: string; readonly joinedAt: string; readonly mergedAt: string }`
  - `const MERGED_HISTORY_MAX = 10`
  - `interface MergeQueueSummary { readonly text: string; readonly attention: boolean; readonly count: number }`
  - `function mergeQueueSummary(lanes: readonly MergeQueueLaneView[], merged: readonly MergeQueueMergedRecord[], nowMs: number): MergeQueueSummary`
  - `function agoText(iso: string, nowMs: number): string`
  - `function queuedForText(joinedAt: string, mergedAt: string): string`
  - `function mergeQueueMark(entry: MergeQueueEntryView): { readonly text: string; readonly attention: boolean }`

- [x] **Step 1: Write the failing tests** with these cases (design decisions 4, 5 and 7):
  - no lane, no record: `{ text: "Empty", attention: false, count: 0 }`;
  - no lane, a record merged 4 hours before `nowMs`: text "Empty - last merge 4 h ago";
  - one lane with a head at checks and two waiting: "1 merging, 2 waiting", attention false, count 3;
  - one paused lane with two waiting and one fixing: "Lane paused, 2 waiting, 1 fixing", attention true, count 3;
  - two paused lanes: text starts with "2 lanes paused";
  - one lane with only a fixing task: "1 fixing", attention true;
  - `agoText`: 30 s "just now", 5 min "5 min ago", 60 min "1 h ago", 26 h "1 d ago";
  - `queuedForText`: 23 s "23 s", 6 min 10 s "6 min", 2 h 5 min "2 h";
  - `mergeQueueMark`: waiting at position 2 `{ text: "2", attention: false }`; head at checks `{ text: "Head", attention: false }`; fixing `{ text: "Fixing", attention: true }`.
  - titles (design decision 8), in `apps/desktop/tests/unit/merge-queue.spec.ts`: `mergeQueueViews` over an entry whose thread title is "[Ready] TASK-437.4: Auto-archive finished sub threads" gives the entry `title` "Auto-archive finished sub threads" and `backlogTask` "TASK-437.4"; a title "Fix the header" gives `title` "Fix the header" and no `backlogTask`. In `apps/desktop/tests/unit/phone-merge-queue.spec.ts`: the projected entry's `title` is "Auto-archive finished sub threads".
- [x] **Step 2: Run the file and see it fail.**
- [x] **Step 3: Implement the functions** as the design states them. `MergeQueueEntryView` gains `readonly backlogTask?: string`; `mergeQueueViews` splits the title with `splitStageTitle`. The merged record of Task 2 stores the cleaned title and gains `readonly backlogTask?: string`.
- [x] **Step 4: Run the file. Expected: all pass. Lint, typecheck, commit** ("Merge queue summary and merged record").

### Task 2: The owner records merges and the file keeps them

**Files:**
- Modify: `apps/desktop/electron/merge-queue/merge-queue-store.ts` (`MergeQueueFile`, `decode`, `writeMergeQueueFile`)
- Modify: `apps/desktop/electron/merge-queue/merge-queue-owner.ts` (`MergeQueueHost.publish`, the MERGED branch about line 446, `commit`, `initialize`)
- Modify: `apps/desktop/contracts/desktop-state.ts` (`mergeQueueMerged`, default `[]`), `apps/desktop/electron/application/app-store.ts` (the `publish` host function, about line 1324)
- Test: `apps/desktop/tests/unit/merge-queue.spec.ts`

**Interfaces:**
- Consumes: `MergeQueueMergedRecord`, `MERGED_HISTORY_MAX` from Task 1.
- Produces: `MergeQueueFile.merged: readonly MergeQueueMergedRecord[]`; `MergeQueueHost.publish(lanes: readonly MergeQueueLaneView[], merged: readonly MergeQueueMergedRecord[]): void`; `DesktopAppState.mergeQueueMerged`.

- [x] **Step 1: Write the failing tests** in `merge-queue.spec.ts`, with the file's fake host and fake `gh`:
  - "a merged task joins the recently merged list": A (PR #21) joined at T0 is the head; the fake reports it MERGED and a pass runs at T0 + 23 s. The last publish has no lane and one merged record with `pr` 21, the fake title of A, `joinedAt` T0 and `mergedAt` T0 + 23 s. The saved file holds the same record.
  - "a task merged by hand while it waits is listed": B waits behind a head; the fake reports B MERGED; after the pass the list holds B.
  - "the list keeps the newest 10": 11 merges in a row leave 10 records, newest first, without the first.
  - "the list survives a restart, and an old file loads": a new owner over the saved file publishes the same list at `initialize`; a file with `version`, `entries` and `lanes` only loads with an empty list and the queue stays on.
  - "a malformed merged list turns the queue off": a file whose `merged` holds an object without `pr` makes `readMergeQueueFile` throw, and the file's bytes are unchanged.
- [x] **Step 2: Run them and see them fail.**
- [x] **Step 3: Implement.** In the store: decode `merged` (absent is `[]`; each record checked field by field like `decodeEntry`) and write it. In the owner: a `merged` list loaded at `initialize`; in the MERGED branch prepend the record and cut to `MERGED_HISTORY_MAX`; pass the list to `host.save` and `host.publish`. In the app store: put it in `state.mergeQueueMerged`.
- [x] **Step 4: Update the file's existing fake host** for the new `publish` and `save` shapes. Run `merge-queue.spec.ts` and `merge-queue-status.spec.ts` whole. Expected: all pass.
- [x] **Step 5: Lint, typecheck, commit** ("The merge queue keeps its last 10 merges").

### Task 3: The sidebar row and its details

**Files:**
- Modify: `apps/desktop/src/features/merge-queue/merge-queue-section.tsx`, `apps/desktop/src/styles/merge-queue.css`
- Modify: `apps/desktop/src/features/threads/sidebar.tsx` (the `MergeQueueSection` props, about line 988), `apps/desktop/src/app/App.tsx` (pass `snapshot.mergeQueueMerged`, about line 999)
- Test: `apps/desktop/tests/core/merge-queue.spec.ts`

**Interfaces:**
- Consumes: `mergeQueueSummary`, `queuedForText`, `MergeQueueMergedRecord` from Task 1; `state.mergeQueueMerged` from Task 2.
- Produces: `MergeQueueSection` props gain `readonly merged: readonly MergeQueueMergedRecord[]` and `readonly threadExists: (ref: { workspaceId: string; sessionId: string }) => boolean`. Test ids: `merge-queue`, `merge-queue-toggle`, `merge-queue-summary` (with `data-attention="true|false"`), `merge-queue-merged`, `merge-queue-merged-row`.

- [x] **Step 1: Write the failing Electron tests** in `tests/core/merge-queue.spec.ts`, with the file's existing setup:
  - "the merge queue row is always there and opens the details": with an empty queue the sidebar shows `merge-queue-summary` "Empty" and `merge-queue-toggle` with `aria-expanded` "false", and no `merge-lane`. After two tasks join one lane, the summary reads "1 merging, 1 waiting" and still no `merge-lane` shows. A click on the toggle shows the lane with both rows; a second click hides it.
  - "a paused lane shows on the collapsed row": after 3 ejects in a row the summary starts with "Lane paused" and has `data-attention` "true" while the row is collapsed.
  - "a merged task shows under Recently merged": after the head's pull request is reported MERGED, the summary reads "Empty - last merge just now"; the open details show one `merge-queue-merged-row` with the task's title, "#<pr>" and "in queue". After the thread is archived the row still shows and a click on it changes no selection.
- [x] **Step 2: Run them and see them fail.**
- [x] **Step 3: Implement** design decision 6. A queue row and a merged row show the title, then the backlog id when there is one (add this to the first test: the row of a task titled "[Ready] TASK-7: Fix it" reads "Fix it" and "TASK-7", and does not contain "[Ready]"). The summary uses a clock that ticks every minute, like `merge-queue-status.tsx`. Errors of a lane's resume and an entry's leave render outside the collapsible part.
- [x] **Step 4: Change the file's existing tests** that expect lanes without a click: open the details first.
- [x] **Step 5: Run `merge-queue.spec.ts` (core) whole. Expected: all pass. Lint, typecheck, commit** ("The sidebar always shows a collapsed Merge queue row").

### Task 4: The queue mark on a thread's row

**Files:**
- Modify: `apps/desktop/contracts/merge-queue.ts` (`mergeStatusByThread` also returns the mark), `apps/desktop/contracts/thread-groups.ts` (the row model, about lines 55, 322, 406 and 548)
- Modify: `apps/desktop/src/features/threads/sidebar.tsx` (about line 2353), `apps/desktop/src/ui/icons.tsx` (new `MergeQueueIcon`), `apps/desktop/src/styles/merge-queue.css`
- Test: `apps/desktop/tests/unit/thread-groups.spec.ts`, `apps/desktop/tests/core/merge-queue.spec.ts`

**Interfaces:**
- Consumes: `mergeQueueMark` from Task 1.
- Produces: the sidebar thread model's `mergeMark?: { readonly text: string; readonly attention: boolean }` next to `mergeStatus`; both take part in the model's row equality check.

- [x] **Step 1: Write the failing tests.**
  - Unit: a queued lead waiting at place 2 of 3 has `mergeStatus` "Approved for merge - 2 of 3 in queue" and `mergeMark` `{ text: "2", attention: false }`; a task member of that lead has neither; a thread outside the queue has neither.
  - Electron: the queued lead's row has an element `merge-status` whose text is "2", whose `aria-label` is "Approved for merge - 2 of 3 in queue" and that contains an `svg`; no row shows the text "Approved for merge".
- [x] **Step 2: Run them and see them fail.**
- [x] **Step 3: Implement** design decision 7. Keep the test id `merge-status` on the mark.
- [x] **Step 3a: The stage pill (design decision 9).** Tests first: in `apps/desktop/tests/unit/stage-title.spec.ts` (create it if absent), `shownStage("Ready", [], true)` and `shownStage("Merge", [], true)` are "Queued", `shownStage("Ready", [], false)` is "Ready", `shownStage("Merged", [], true)` is "Merged", and a merged pull request with `queued` true gives "Merged"; in `thread-groups.spec.ts` the queued lead's indicator is not "ready"; in `phone-projection.spec.ts` the queued lead's `stage` is "queued"; in the Electron test the queued lead's row shows the pill "Queued". Then change `shownStage(stage, pullRequests, queued = false)` and pass `queued` at its two callers (`sidebar.tsx` about line 2118, `phone-projection.ts` about line 404) from the queue's lanes, and add the pill's style.
- [x] **Step 4: Change the existing tests** that read the row's line text to read the `aria-label`.
- [x] **Step 5: Run** `thread-groups.spec.ts`, `merge-queue.spec.ts` (unit and core) and `phone-projection.spec.ts`. Expected: all pass; the phone still gets the full line.
- [x] **Step 6: Lint, typecheck, commit** ("A queued thread's row shows a queue mark").

### Task 5: Specs

**Files:**
- Create: `openspec/changes/merge-queue-always-visible/specs/merge-queue/spec.md`

- [x] **Step 1: Write the delta file.** `## MODIFIED Requirements`: "The sidebar has one Merge queue section for all projects" (always shown, collapsed, summary texts, details), "An approved task's row and thread say it is approved for merge and what it does" (the row shows the mark, its accessible name is the line), "The queue survives a restart" (the merged list is saved; an old file loads). `## ADDED Requirements`: "The queue keeps its last 10 merges". Each scenario names the test of Tasks 1 to 4 that proves it, with its `Verified by` command.
- [x] **Step 2: Run** `npx -y @fission-ai/openspec@2.3.0 validate --all --no-interactive`. Expected: no error for this change.
- [x] **Step 3: Archive** with `npx -y @fission-ai/openspec@2.3.0 archive merge-queue-always-visible --yes`, validate again, and check `git diff --stat openspec/specs` names only `merge-queue/spec.md`.
- [x] **Step 4: Commit** ("Specs: the merge queue is always visible").

### Task 6: Final checks

- [x] **Step 1: Run the whole unit suite.** Expected: all pass.
- [x] **Step 2: Look at the row in the running Electron app** (the core test's window or a dev build): empty, with tasks, paused, and the open details. Take a screenshot of each for the report.
- [x] **Step 3: Review the diff** for leftovers and report what changed, each check and its result.
