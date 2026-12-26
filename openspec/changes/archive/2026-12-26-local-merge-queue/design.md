## Context

Backlog task TASK-143, narrowed in discuss to the local merge queue.

Today:

- The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) offers the merge card in `offerMerge` when a lead's turn settles at monitor with a ready pull request (`settleMonitor`, `refreshMergeReady` in `src/merge-ready.ts`). A Merge option writes `mergeApproval` to the task state and sends a `merge-approved` message that starts a turn: "Merge it now". An epic workflow lead gets the same message without a card. `autoMergeSent` makes sure the message goes once per ready episode.
- The lead merges at once with `gh pr merge <n> --merge` after it has the babysitter merge the base in if needed.
- The plugin talks to the app through pi's event bus. `apps/desktop/electron/orchestration/orchestration-runtime.ts` forwards bus events (`pi-gui:archive-task`, `pi-gui:parent-command`, ...) to main through `OrchestrationRuntimeBridge`. Main runs extension commands in a thread with `runExtensionCommand` (no model turn).
- The epic workflow owner (`apps/desktop/electron/workflows/app-store-workflows.ts`) is the model for an orchestrator in main: plain code, a 60-second tick, `readState(path)` of a lead's worktree, messages to leads through `deliver`, and its own JSON file with the atomic writer.
- `PullRequestOwner` (`apps/desktop/electron/pull-requests/pull-request-owner.ts`) already runs `gh` from main with an injectable runner.
- `ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) decides which thread events notify, and sends each pick to the desktop and to the phone push.
- The sidebar model (`buildThreadSidebarModel` in `apps/desktop/contracts/thread-groups.ts`) already gives a row an extra line (`workflowProgress`), which the sidebar draws under the title and the phone projection sends as `workflow_progress`. The approved line follows the same path.

## Goals / Non-Goals

**Goals:** the confirmed understanding of this task, the nine research rules in the brief, the four validation points, and the user's design feedback of 2026-12-26: one change with the phone, an eject keeps the approval and the task rejoins by itself, and an "Approved for merge" line on rows and threads.

**Non-Goals:**

- Priority or jump to the front, an ETA, batching of several pull requests, and speculative merges.
- Updating waiting tasks against the base before they are the head.
- A way to merge without the queue, and a lead tool to leave the queue. The user leaves with "Leave queue".
- Settings for the time limits or the pause count. They are constants.
- Running while the desktop app is closed.
- Changing the merge card's title, options or progress texts.
- Running OpenSpec "Verified by" commands. The queue relies only on the pull request's own CI checks.

## Decisions

### 1. The queue lives in main; the plugin only signals

The queue spans projects and threads, so it cannot live in one lead's plugin. It is a new owner in main: `apps/desktop/electron/merge-queue/merge-queue-owner.ts`, built like the workflow owner. It gets a host (thread lookup, archived check, `readState`, message delivery, command run, eject notice, save) and a command runner and clock, so unit tests use fakes.

The plugin tells main about an approval with the bus event `pi-gui:merge-queue-join`, data `{ sessionId, pr, url, base }`. `orchestration-runtime.ts` forwards it through a new bridge call `joinMergeQueue(ctx, { pr, url, base })` to `DesktopAppStore.joinMergeQueue(ref, input)`. The plugin already runs `gh pr view` in `refreshMergeReady`; it adds `url,baseRefName` to the `--json` list and returns them, so main needs no `gh` call to join. The repository (`owner/name`) comes from the url with the existing `parsePullRequestUrl` in `pull-requests/created-urls.ts`.

Main clears an approval only when the user leaves the queue, or when the queue is off. It runs the extension command `/lifecycle-merge-queue-left removed` or `/lifecycle-merge-queue-left off <reason>` in the lead, opening the session first when it is not loaded, as `runParentCommand` does. pi runs an extension command at once, also while the agent streams (pi docs, `rpc-commands.md`). An eject does not run the command: the approval stays, and main sends the lead a plain message (decision 5). Merged, closed, left monitor and archived need nothing in the lead.

### 2. Plugin changes

- Merge card, Merge option: write `mergeApproval { pr, archive }`, emit the join event, and send `{ customType: "merge-queued", display: true }` with the content `The user approved merging PR #<n> from the merge card. It is in the merge queue for <repo> into <base>. Do not merge until pi-gui tells you this task is at the head of the merge queue.` plus `\n\nThe user added: <note>` when there is a note. `triggerTurn` is true only with a note. Without `triggerTurn` an idle pi session stores the message and starts no turn (pi docs, `extensions.md`); the plugin already does this for `lifecycle-model-fallback`.
- "Merge and archive" no longer emits `pi-gui:archive-task-pending` at the card. The thread must stay reachable while it waits. The archive still happens at Done, which already emits the pending event and archives.
- `settleMonitor`: with an approval for the ready number it does nothing, also after an eject. A workflow lead with no approval, a ready pull request and a clear review log gets the approval (no archive), the join event and a `merge-queued` message without a turn. `autoMergeSent` is removed from the code and the state decoder; an old value in a saved state file is ignored.
- Lead decides (from `jk`'s lead-decisions feature): when the lead's `merge` type is "lead" and the pull request is safe, `settleMonitor` records `mergeApproval { pr, archive: false, by: "lead" }`, posts the "Decided by the lead" decision entry as before, emits the join event and sends `merge-queued` without a turn, never `merge-approved`. A lead approval stands: later settles send and post nothing while the lead still decides merges. When the lead no longer decides merges, the merge card is offered as `jk` does, and a user's Merge answer replaces the approval (no `by`) and joins again, which keeps the task's place. The safe-merge text drops "not behind", matching the readiness rule.
- `set_stage` to any stage other than done, from monitor, deletes `mergeApproval`. The queue drops a task that left monitor, so an approval kept there would never be offered or queued again.
- New tool `join_merge_queue` (lead only, monitor only), parameter `archive?: boolean`. It runs `gh pr view --json number,state,url,baseRefName`. With an open pull request it records the approval, emits the join event and replies `PR #<n> is in the merge queue for <repo> into <base>. Do not merge until pi-gui tells you this task is at the head.` Otherwise it replies why and changes nothing.
- After `removed` or `off` the command also writes `mergeDeclined: <pr>`, so a refused join cannot loop through automatic re-approvals. While it matches the ready PR, neither the workflow nor Lead decides approves it again; Lead decides offers the merge card instead, and a workflow lead waits for the user to say merge (`join_merge_queue`). Any new approval deletes `mergeDeclined`. The removed message adds: "If the user tells you to merge it again, call join_merge_queue."
- New command `lifecycle-merge-queue-left`. It deletes `mergeApproval` and sends `{ customType: "merge-queue-left", display: true }` with `triggerTurn: true`, and `deliverAs: "steer"` when the context is not idle. Content for `removed`: `The user removed PR #<n> from the merge queue. Do not merge it. The merge card comes back when the pull request is ready.` Content for `off <reason>`: `PR #<n> could not join the merge queue: <reason> Do not merge it. The merge card comes back when the pull request is ready.`
- Readiness (`isMergeReady`) no longer rejects `mergeStateStatus` `BEHIND`. Only the head is updated against the base, and the babysitter no longer merges the base in only because it moved (decision 9), so a branch protection that reports `BEHIND` would otherwise never let the card show.
- New helper in `src/merge-ready.ts`: `checksOf(json): { result: "passed" | "failed" | "pending", failed: { name, runId? }[] }`, built from the same check rules as `isMergeReady` and `isCiPending`. `runId` comes from a CheckRun's `detailsUrl` (`/actions/runs/<id>/`). A commit status has no `runId`. Main imports this helper and `isMergeReady`, as the workflow owner imports `readState`.

### 3. Data model and file

`apps/desktop/contracts/merge-queue.ts` (pure, browser-safe):

```ts
export type MergeQueueStep = "waiting" | "updating" | "checks" | "merging" | "fixing";
export type MergeQueueFix = "ci" | "update" | "merge";
export interface MergeQueueEntryRecord {
  readonly id: string;               // random
  readonly workspaceId: string;      // the lead thread
  readonly sessionId: string;
  readonly path: string;             // the lead's worktree, for readState
  readonly repository: string;       // owner/name
  readonly base: string;
  readonly pr: number;
  readonly url: string;
  readonly joinedAt: string;         // ISO, of the first join
  readonly step: MergeQueueStep;
  readonly stepSince: string;        // ISO
  readonly fix?: MergeQueueFix;      // only at step fixing
  readonly green?: boolean;          // last seen, for waiting and fixing entries
  readonly testedHead?: string;      // checks and merging
  readonly testedBase?: string;
  readonly rerunHead?: string;       // the tested head whose failed runs were re-run
  readonly rerunJobs?: readonly string[]; // details URLs of the failed jobs at the rerun; a failure with one of them is stale
}
export interface MergeLaneRecord {
  readonly repository: string;
  readonly base: string;
  readonly ejectsInRow: number;
  readonly pausedAt?: string;
}
export const mergeLaneId = (repository: string, base: string) => `${repository}:${base}`; // ':' cannot be in a branch name
export const mergeLaneLabel = (repository: string, base: string) => `${repository} into ${base}`;
export interface MergeQueueEntryView { id; workspaceId; sessionId; title; pr; position?: number; count: number; head: boolean; step; stepText; statusText; stepSince }
export interface MergeQueueLaneView { id; label; activity: "active" | "waiting" | "paused"; pausedText?: string; entries: readonly MergeQueueEntryView[] }
export function mergeQueueViews(entries, lanes, titleOf): MergeQueueLaneView[];
export function mergeStatusText(entry: MergeQueueEntryView, lane: MergeQueueLaneView): string;
```

Entries keep their order in one array. The lane order is the order of its non-fixing entries. When a fixing task rejoins, it moves to the end of the array as waiting. A view lists a lane's ordered entries first, then its fixing entries. A lane exists while it has an entry or is paused. Lanes are listed in the order of their first entry's `joinedAt`, paused lanes with no entries last. `DesktopAppState.mergeQueue: readonly MergeQueueLaneView[]`.

File: `<userData>/merge-queue.json`, `{ "version": 1, "entries": [...], "lanes": [...] }`, read with `readJsonWithBackup` and written with `writeFileAtomicQueued`, with a strict decoder, as `workflow-store.ts` does. A file that does not decode turns the owner off: no lanes, no writes, and each join answered with `/lifecycle-merge-queue-left off The merge queue is off: merge-queue.json in the app's data folder is invalid.` At load, every head's `stepSince` becomes the load time, so the time while the app was closed does not count.

### 4. The head's steps

The owner runs one pass at app start, every 30 seconds, and right after a join, a leave or a resume. Passes never overlap. Each pass, per lane:

1. For every entry, waiting, head or fixing: `gh pr view <pr> --repo <repository> --json state,isDraft,mergeable,baseRefName,headRefOid,statusCheckRollup`, before any other check. MERGED: leave (when it was the head, the lane's `ejectsInRow` becomes 0, also when its task already reached Done). CLOSED: leave. Then the membership checks: task state not at monitor, task state without a merge approval for the entry's PR, or thread archived or archiving: leave, with no command. A `baseRefName` that differs from the entry's base moves the entry to the back of the new base's lane as waiting, with no message. A `gh` failure skips the entry for this pass; time limits still count. Waiting and fixing entries store `green = isMergeReady(json)`.
2. A fixing entry with `green` rejoins: it becomes waiting at the end of the lane's order, with no message.
3. If the lane is paused, stop.
4. If there is no head, the head is the first waiting entry in lane order with `green`. None: stop.
5. The head makes one step:

| Step | Seen | Next |
| --- | --- | --- |
| waiting (just picked) | head holds base tip | checks (tested = head, base) |
| waiting (just picked) | head lacks base tip | updating, send update message |
| updating | head holds base tip | checks (tested = head, base) |
| updating | 30 min in step | eject to fix `update`, "not up to date with <base> within 30 minutes" |
| checks or merging | head commit is not the tested one, holds base tip | checks (new tested, new step start) |
| checks or merging | base tip is not held by the head | updating, send update message with "The base branch moved. Do not merge." first |
| checks | every check of tested head passed | merging, send merge message |
| checks | empty check list, under 2 min in step | stay (GitHub may not have listed the runs yet) |
| checks | empty check list, 2 min or more | merging, send merge message |
| checks | a check failed, `rerunHead` is not the tested head, every failed check has a run id | `gh run rerun <id> --failed --repo <repository>` per distinct run id, `rerunHead` = tested head, `rerunJobs` = the failed jobs' details URLs, new step start |
| checks | a rerun request fails | eject to fix `ci`, "CI failed on <short sha>: <names> (re-run refused: <error>)" |
| checks | after the rerun, every failed check's details URL is in `rerunJobs` | count as pending (GitHub gives a re-run job a new job id) |
| checks | a check failed otherwise | eject to fix `ci`, "CI failed on <short sha> after one re-run: <names>" or "CI failed on <short sha>: <names> (no run to re-run)" |
| checks | 60 min in step | eject to fix `ci`, "CI did not finish within 60 minutes" |
| merging | 30 min in step | eject to fix `merge`, "not merged within 30 minutes of the go-ahead" |

"Holds base tip": base tip = `gh api repos/<repository>/branches/<base> --jq .commit.sha`; held when `gh api repos/<repository>/compare/<baseTip>...<head> --jq .behind_by` prints `0`.

6. When the head leaves (merged, closed, left monitor, archived or removed) or is ejected, the next head is picked and makes its first step in the same pass.

Eject: the entry gets step `fixing`, its `fix`, a new `stepSince`, no tested commits; `ejectsInRow += 1`; the owner sends the eject message and raises the eject notice. At 3 the lane gets `pausedAt`. Resume deletes `pausedAt` and sets `ejectsInRow` to 0. A fixing task has no time limit: it is outside the lane's order.

A task ejected at merging usually still has a green pull request, so it rejoins at the end in the next pass. That is the intended cost of not merging in time.

After every await in a step, the owner reads the entry again and goes on only when it still exists at the same step, is not being left, and its task is still at monitor with a merge approval for its PR, in a thread that is not archived. So a leave, a stage change or a lost approval during a pass sends no go-ahead.

Join and Resume run in the same chain as the passes, so no pass sees their change before it is saved. Leave queue does not, because a lead command can take long: it marks the entry as leaving, runs `/lifecycle-merge-queue-left removed` in the lead, and only then drops the entry. A leaving entry is never stepped. A leaving head still holds its lane, so no second head starts while the command runs. When the command fails, the entry stays and the user gets the error, so Leave can be tried again. A save that fails turns a join away with the `off` command and makes a resume fail; a pass or a leave only logs it, because a restart reads every step from GitHub and drops a task whose approval is gone.

The owner never runs `gh pr merge`, `git` or any command that writes code. It never runs OpenSpec checks; the pull request's CI checks are the only signal.

### 5. Messages to the head's lead

Sent with `deliverBackgroundInstruction` and `appSender: { kind: "pi-gui" }`, like the cut-off questions notice. An idle lead starts a run; a running lead gets it queued.

Update message:

```text
PR #<n> is at the head of the merge queue for <repository> into <base>. Bring it up to date now: have the PR Babysitter merge origin/<base> into the branch (never rebase, never force-push), resolve any conflicts and push. A behaviour fix goes to the implementer. Tell the user in this thread which conflicts were fixed. Do not merge yet: pi-gui tells you when CI passed. Time limit: 30 minutes, then the task leaves the head and is fixed outside the queue.
```

Merge message:

```text
PR #<n> is at the head of the merge queue for <repository> into <base>, and CI passed on commit <head> with <base> at <baseTip>. Merge it now:
1. Stop the PR Babysitter with stop_child_thread unless it is idle.
2. Run `gh pr view <n> --json baseRefName --jq .baseRefName`. If it does not print <base>, do not merge; pi-gui sends you the next step.
3. Run `git ls-remote origin refs/heads/<base>`. If it does not print <baseTip>, do not merge; pi-gui sends you the next step.
4. Run `gh pr merge <n> --merge --match-head-commit <head>`. If it fails, do not retry; pi-gui sends you the next step.
5. Do the rest of the Merge section's steps.
Time limit: 30 minutes, then the task leaves the head and is fixed outside the queue.
```

Eject message:

```text
PR #<n> left the head of the merge queue for <repository> into <base>: <reason>. It stays approved for merge. Do not merge. Have the PR Babysitter fix the cause (a behaviour fix goes to the implementer). Do not ask the user to approve again: when the pull request is ready again, pi-gui puts it back at the end of the queue by itself.
```

The tests in the specs match "at the head of the merge queue", "merge origin/<base> into the branch", "git ls-remote origin refs/heads/<base>", "gh pr merge <n> --merge --match-head-commit <head>", "The base branch moved", "Do not merge" and "stays approved". Messages use full shas; the eject reasons use the first 7 characters.

`--match-head-commit` makes GitHub refuse the merge when someone pushed after CI. The base check right before the merge closes most of the window in which the base moves. A base move in the seconds between `git ls-remote` and `gh pr merge` is an accepted risk.

### 6. Texts

Section step texts (`stepText`): waiting with `green` "Waiting for its turn"; waiting without it "Waiting for its checks to pass"; updating "Updating the branch"; checks "Waiting for CI", or "Re-running failed checks" when `rerunHead` is the tested head; merging "Merging"; fixing `ci` "Fixing CI", `update` "Fixing the update with base", `merge` "Fixing the merge".

Approved line (`statusText`, from `mergeStatusText`), always `Approved for merge - ` and then:

| Entry | Text after the prefix |
| --- | --- |
| waiting, lane paused | `<position> of <count> in queue, lane paused` |
| waiting, not green | `<position> of <count> in queue, checks not passing` |
| waiting | `<position> of <count> in queue` |
| updating | `updating with base` |
| checks | `waiting for CI` |
| checks after a rerun | `re-running failed checks` |
| merging | `merging` |
| fixing `ci` | `fixing CI` |
| fixing `update` | `fixing the update with base` |
| fixing `merge` | `fixing the merge` |

Pause text: "Paused after 3 ejects in a row". Activity: `paused` when paused, else `active` with a head, else `waiting`.

`position` is the 1-based index in the lane's order and `count` the number of entries in that order; a fixing entry has no position and does not count. A head that skipped a red entry can have position 2 while the entry at position 1 waits. Elapsed time is `Math.floor((now - stepSince) / 60000)` followed by " min".

### 7. Desktop UI

- Row line: `buildThreadSidebarModel` gives the lead's row `mergeStatus` (the entry's `statusText`) when the lead is in `state.mergeQueue`. The sidebar draws it under the title like `workflowProgress`: `span.session-row__merge-status`, `data-testid="merge-status"`. Only the lead's row gets it.
- Thread: `MergeQueueStatus` (`apps/desktop/src/features/merge-queue/merge-queue-status.tsx`) above the composer of a thread whose lead is in `state.mergeQueue`, `data-testid="merge-queue-status"`. Text: lane label, `statusText`, "Head" when head, elapsed. Button "Leave queue".
- Sidebar: `MergeQueueSection` (`apps/desktop/src/features/merge-queue/merge-queue-section.tsx`), a `section` with `aria-label="Merge queue"` and heading "Merge queue", rendered inside `workspace-list` before the project folders in both groupings, only when `state.mergeQueue` is not empty. Per lane a `data-testid="merge-lane"` group with `aria-label=<label>`, a `data-testid="merge-lane-activity"` mark with `data-activity`, the pause text and a "Resume" button when paused. Per entry a `data-testid="merge-queue-row"` button that opens the thread, with title and step text, and a "Leave queue" button with `aria-label="Leave queue <title>"`.
- IPC: `leaveMergeQueue(sessionRef)` and `resumeMergeLane(laneId)`, through the window's state actions like `pauseAllThreads`. Leave works for waiting, head and fixing entries.
- The elapsed minutes re-render once a minute from a renderer timer; main does not push for it.

### 8. Notification

The owner's eject notice reaches `ThreadNotifier` as a new event `mergeQueueEjected { sessionRef, reason }`. It goes through the same pick as `runFailed` (target, viewed and muted rules), with body `Fixing before merge: <reason>`. The phone push follows from the existing rule that every pick also goes to the phone.

### 9. Prompts

- `lead.md` Merge section: a Merge choice puts the task in the merge queue; "merge" typed by the user means `join_merge_queue`; merge only after a pi-gui message says the task is at the head and names the commit, never on the user's word alone; on the update message send the babysitter and tell the user which conflicts were fixed; the merge steps of decision 5; after an eject the task stays approved, the babysitter (or the implementer) fixes the cause, the lead does not merge and does not ask the user again, and pi-gui requeues it; after `merge-queue-left` do not merge; to stop a queued merge the user uses "Leave queue". The step that stops the babysitter before `gh pr merge` stays.
- `workflow-lead.md`: pi-gui puts the task in the merge queue on the standing approval; merge with the Merge section's steps when the queue says so; report an eject to the workflow thread with `send_message_to_thread`.
- `babysitter.md` step 3: merge the base in only when there are conflicts or the lead asks; not only because the base moved, because the queue updates the branch once at the head. Step 6 drops "the branch is up to date".

### 10. Phone

- Protocol version 14: `MERGE_QUEUE_SINCE_VERSION = 14` and `SUPPORTED_VERSIONS` max 14 (`jk` took 13 for `DECISIONS_SINCE_VERSION`). The core offers the queue actions only to a desktop that negotiated 14 or higher. `StateSnapshot.merge_queue: Vec<MergeLane>` (skipped when empty) and `StateChange.merge_queue: Option<Vec<MergeLane>>`. `MergeLane { id, label, activity: MergeActivity (active | waiting | paused, snake_case), paused_text: Option<String> (skipped when none), entries: Vec<MergeEntry> }`, `MergeEntry { thread, title, position: Option<u32> (skipped when none), head: bool, step_text, step_since }`. `ThreadSummary.merge_status: Option<String>` (skipped when none). `ThreadAction::LeaveMergeQueue` (unit variant) and `Message::ResumeMergeLane { id, lane }`, answered by `command_result`. Example JSON is in the protocol scenario.
- Desktop: `apps/desktop/electron/remote/phone-merge-queue.ts` projects `state.mergeQueue` into `MergeLane` (thread id `<workspaceId>:<sessionId>`, titles cut to 120 characters, at most 16384 bytes of JSON by keeping the first entries in lane order; a snapshot that would go over the frame limit with the lanes sends them in a follow-up change with the same `seq`) and compares the projection with the last one sent to decide whether a change carries it. `phone-projection.ts` copies the sidebar row's `mergeStatus` into `merge_status`, as it copies `workflowProgress`. `phone-commands.ts` maps `leave_merge_queue` and `resume_merge_lane` to the store's `leaveMergeQueue` and `resumeMergeLane`.
- Core: `ViewModel.merge_queue: Vec<MergeLaneView>` (lane fields plus `can_resume`, entries plus `can_leave`), `ViewModel.merge_queue_error: Option<String>` (cleared by the next merge queue change or accepted command), `ThreadRow.merge_status: Option<String>`, `ThreadView.merge_queue: Option<MergePlaceView { label, status_text, head, step_since, can_leave }>`. Events `LeaveMergeQueue { thread }` and `ResumeMergeLane { lane }`.
- No demo. The phone demo mode is being retired by PR #264 (TASK-473.5, "Retire phone demo mode"), which deletes `crates/pi-remote-core/src/demo.rs`, its tests, the "Try demo" path and every `apps/ios/PiUITests/DemoTests*.swift`. This change adds no demo data and no DemoTests.
- Rows: the core lists rows as today. A workflow subtask lead, which the phone does not list as a project row, has no row line on the phone; it shows only in the Merge queue section. No exception in `crates/pi-remote-core/src/mirror.rs` lists it because of its `merge_status`.
- iOS test against a paired desktop, in the style of `apps/ios/PiUITests/DesktopE2ETests.swift`: a new `apps/ios/PiUITests/DesktopE2ETests+MergeQueue.swift` with `testShowsMergeQueueLeavesAndResumes`, started by a new test in `apps/desktop/tests/production/ios-app.spec.ts` with `ios.mjs test --no-build --only PiUITests/DesktopE2ETests/testShowsMergeQueueLeavesAndResumes --env PI_E2E_PAYLOAD=<payload>`, as the existing tests there do. The desktop side reuses the set-up of `apps/desktop/tests/core/merge-queue.spec.ts`: task worktrees at monitor, the scripted provider, a fake `gh` on `PATH` (its answer for PR #24 switches to a failed "lint" check run with a run id when a flag file in the user data folder exists, and `gh run rerun` exits 0), a saved `merge-queue.json` with the paused lane, and the `tickMergeQueue` test hook to run passes. It adds the local relay, `turnOnPhoneAccess`, `createRemotePairing` and the "Allow this phone?" click from the other tests in that file. The phone finds thread ids by title with `threadId(titled:)` from `Support.swift`.
- **Implementation of the iOS scenario waits for PR #264 to merge into `jk`.** Merge `jk` into this branch after that, then write the iOS test. The protocol, desktop and core parts do not wait.
- iOS: a "Merge queue" section above the project headers, and the approved line under a row's title. Identifiers: `merge-queue`, `merge-lane-<lane id>`, `merge-lane-<lane id>-activity` (label "Active", "Waiting" or "Paused"), `merge-lane-<lane id>-resume`, `merge-row-<thread>`, `merge-row-<thread>-leave`, `thread-<id>-merge-status`; on the thread screen `merge-queue-status` and `merge-queue-leave`.

## Spikes and assumptions

All run on 2026-12-26 with `gh` 2.101.0 against `jkirsteins/pi-gui`, read-only.

- `gh pr merge --help` lists `--match-head-commit SHA` ("Commit SHA that the pull request head must match to allow merge"). Not executed: a merge is irreversible.
- `gh run rerun --help` lists `--failed` ("Rerun only failed jobs, including dependencies"). Not executed: a re-run is visible on the shared repository and costs CI time. That GitHub then lists the new attempt's jobs for the same commit is GitHub's documented re-run behaviour.
- `gh pr view 258 --json statusCheckRollup` gives CheckRuns with `detailsUrl` `https://github.com/jkirsteins/pi-gui/actions/runs/51893781580/job/160441178590`, so the run id is the number after `/actions/runs/`.
- Compare API, base tip `3af325b0...` of `jk`: `compare/<parent>...<tip>` gave `behind_by 0` ("ahead"); `compare/<tip>...<tip>` gave `behind_by 0` ("identical"); `compare/<tip>...<parent>` gave `behind_by 1`; PR #256's head gave `behind_by 57` ("diverged"). So `behind_by == 0` means the head holds the base tip.
- `gh api repos/jkirsteins/pi-gui/branches/jk --jq .commit.sha` printed the same sha as `git ls-remote https://github.com/jkirsteins/pi-gui refs/heads/jk`.
- `gh pr list --json number,state,headRefOid,baseRefName,url` gives `baseRefName` and `url` for each pull request, so the plugin can pass both with the join.
- pi docs: `sendMessage` without `triggerTurn` stores the message on an idle session without a turn (`extensions.md`); extension commands run at once even while streaming (`rpc-commands.md`).

## Risks / Trade-offs

- A base move between the lead's `git ls-remote` and `gh pr merge` can merge on an untested base. The window is seconds; GitHub's own merge queue is the only full fix. Accepted.
- A head skips a red waiting entry. Strict FIFO would let one red pull request block the lane forever, because time limits apply only at the head. The red entry keeps its position. The user has not decided this yet; the design keeps "skip, keep place" until told otherwise.
- An ejected task rejoins as soon as its pull request is green again. A flaky CI can make a task go round several times; the lane pause after 3 ejects in a row stops a CI outage from cycling forever.
- The 2-minute grace for an empty check list delays a repository without CI by 2 minutes per merge, and a CI that takes more than 2 minutes to list its first run could be merged before it ran. GitHub normally lists queued runs within seconds of a push.
- Polling costs about 3 `gh` calls per entry per 30 seconds, well below GitHub's hourly limit for a handful of tasks.
- "Merge and archive" no longer hides the row at once. The row stays until Done, so the user can see and leave the queue.

## Review bar

The scenario checks prove:

- the queue's logic and state with a fake `gh` and a fake clock: lanes, head choice, every step change, rerun once, ejects to fixing, rejoining, time limits, pause and resume, every way out, the exact messages and commands sent to leads, saving and loading;
- every approved line text and which rows get one;
- the plugin's approvals, join events, messages, the new tool and command, and the readiness rule, with a fake `pi` and a fake `gh`;
- the prompt texts;
- on the real Electron app with the real plugin and a fake `gh`: the join from the merge card, the head's first steps, the approved lines on rows and in threads, the thread status, the sidebar section and its order, Leave queue, Resume, and the quick answer row;
- the eject notification decision for the desktop and the phone push;
- the phone wire format, the desktop projection and commands, the core view and gates, and the iOS app paired with a real desktop through a local relay: the section, the approved lines, opening a thread from the section, Leave queue and Resume.

They leave out, as accepted risks:

- real GitHub: `gh pr merge --match-head-commit` and `gh run rerun --failed` are never run against GitHub; only their arguments are checked;
- a real lead model following the prompts (the e2e uses a scripted model);
- an eject and a rejoin on the real Electron surface (they are checked on the owner; the e2e covers the waiting, updating and merging lines);
- the app restart on the real Electron surface (saving and loading is checked on the owner with a real file);
- the exact look of the sidebar section, the approved line and the thread status (layout, colors, spinner animation), beyond the order and texts in the scenarios;
- on the phone, the waiting-for-CI, merging, re-running and paused-lane-waiting lines (they are checked in the core and on the desktop);
- the timing of the 30-second pass in the running app.

## Size

The change has more than 12 scenarios: 12 in `merge-queue`, 15 in `task-stages` (12 existing ones, most of them only with new expected messages, and 3 new), 3 in `lead-decisions` (1 existing with new expected messages, 2 new), 2 in `epic-workflow`, 3 in `role-instructions`, 3 in `sidebar-quick-answers`, 1 in `desktop-notifications`, and 5 on the phone.

The user decided on 2026-12-26 to keep it as one change, phone included. That fits the change: the plugin, the prompts, the owner and the desktop UI only work together, and the phone parity reuses the same views and texts (`mergeQueueViews`, `mergeStatusText`), so a later phone change would have to come back to the same code.
