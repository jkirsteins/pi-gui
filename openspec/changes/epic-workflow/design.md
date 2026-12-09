## Context

- Task leads today: the user starts a thread in a new worktree ("Worktree" environment). `startThread` in `apps/desktop/electron/workspace/app-store-worktree.ts` creates the worktree (`worktreeManager.createWorktree`, start point `HEAD` of the primary checkout), syncs it as a workspace and creates the session. The lifecycle (`assignRole` in `plugins/lifecycle/extensions/lifecycle.ts`) makes a thread the lead when its first message has no `Role:` brief and the session has no `pi-gui-parent-session` flag. A thread with that flag can never be a lead.
- Child threads (`create_child_thread`) always run in the parent's own workspace and always get the parent flag. So a workflow cannot start its leads as child threads.
- The sidebar nests rows from `state.childThreadLinks` in `nestThreads` (`apps/desktop/src/features/threads/thread-groups.ts`). The same links drive archive cascades (`archiveSession`, `archiveDescendants`) and the task-done stand-down (`standDownTask`). Rows may nest across folders.
- Design approval: `set_stage` into build runs the script gate, the independent design check, then `ctx.ui.confirm("Approve design: <task>", designSummary, { tabs })`. On confirm it compares the spec fingerprint again and saves `approvedSpec`. The card reaches pi-gui as a pending `confirm` dialog in `sessionExtensionUiBySession`, which the renderer has for every session. Any card is answered with `api.respondToHostUiRequest(workspaceId, sessionId, { requestId, confirmed })`.
- Merged: the lifecycle reaches stage done with no outcome only through the `merged` gate (`gh pr view` state `MERGED`). The PR targets the lifecycle base (`readBase` in `plugins/lifecycle/src/state.ts`).
- Scheduled tasks are the model for in-app running: a JSON file in the user data folder written with `writeFileAtomicQueued`, a timer in the app store, delivery with `deliverBackgroundInstruction`, and a test hook `fireDueScheduledTasks` in `apps/desktop/electron/main.ts`.

## Goals / Non-Goals

**Goals:** the four "Core" items of TASK-219: runner, workflow thread and board, one plan card, batched design approvals with order-only build holds.

**Non-Goals:** everything listed as out of scope in the proposal. In particular no merge changes, no re-plan, no stop button, no resuming of leads interrupted by a restart.

## Decisions

### 1. The workflow thread is an ordinary thread that called `propose_epic_plan`

The user opens a thread in the project (Local) and asks it to run an epic as a workflow. The model reads the backlog and calls `propose_epic_plan`. On approval, pi-gui records that thread as the workflow thread. No new thread type in pi, no new "start workflow" button, no app-written planning prompt: the planning instructions live in the tool's description. The user changes the plan by declining the card and replying in the chat.

Alternative considered: a deterministic plan card in the renderer with edge editors. Rejected: more UI, and no way to reason about file overlap beyond the backlog `references` field.

The tool is registered next to the orchestration tools (`createOrchestrationRuntimeExtension`), in a new `apps/desktop/electron/workflows/workflow-runtime.ts`. Its description says: use it when the user asks to run a backlog parent task as a workflow; start from each subtask's backlog dependencies as `design` edges; use `order` when the specs are independent but the subtasks touch the same files; use concurrency 3 unless the user says otherwise.

Card message (Markdown), for the confirm card titled `Run <parent> as a workflow?`:

```
Concurrency: <n>

| Subtask | Title | Waits on |
| --- | --- | --- |
| TASK-1.3 | ... | TASK-1.2 (design dependency), TASK-1.4 (order-only) |

Done already: TASK-1.1.

A design dependency waits for the merge before the design starts. An order-only dependency lets the design start now; only the build waits for the merge.
```

Rows with no edges show `-`. Subtasks are those Backlog.md task list entries with `parentTaskId` equal to the parent and not archived. A subtask is done when its status is the last configured status (`BacklogTaskList.statuses`). `parseTaskList` gains `parentTaskId` for this.

### 2. Leads are top-level threads in new worktrees; nesting comes from the workflow, not from child links

The runner starts each lead like `startThread` with the Worktree environment: new worktree, new session, no parent flag, default model, no task-kind flag (Spec). Factor the worktree-and-session part of `startThread` into one function that both use. It takes the start point and does not change the selection. The start point is `origin/<base>` after `git -C <primary> fetch origin <base>`, so a dependent always starts on code that has its merged dependencies, even when the user merged on GitHub and the primary checkout is behind.

The worktree display name is `<ID> <title>`. The first message is:

```
Work on backlog task <ID>: <title>. It is a subtask of <parent>, run by the epic workflow in the thread "<workflow thread title>". The backlog task is your requirement; read it with task_view. Pass backlog_task <ID> to set_stage.
```

The renderer adds one link per started lead (workflow thread -> lead) to the links it passes to `nestThreads`. `childThreadLinks` stay unchanged, so archiving the workflow thread does not archive the leads, a lead never gets the parent flag, and the task-done stand-down is unaffected.

TASK-23 (start threads in another project with worktree, model, effort and flags) does not block this. TASK-23 is a tool for models to start threads in other projects. The runner is main-process code in the same project, and main can already create worktrees and sessions.

### 3. Runner state and loop

New files under `apps/desktop/electron/workflows/`:

- `workflow-store.ts`: reads and writes `<userData>/workflows.json` with `readJsonWithBackup` and `writeFileAtomicQueued`, like `scheduled-task-store.ts`.
- `workflow-scheduler.ts`: pure functions `subtaskResult(saved, leadState)` and `nextStarts(workflow, archived)`. No I/O.
- `app-store-workflows.ts`: the tick, starting leads, and the build hold release.

Saved shape (version 1):

```ts
interface WorkflowRecord {
  id: string;
  workspaceId: string; // workflow thread
  sessionId: string;
  projectWorkspaceId: string; // primary checkout workspace
  parentTask: string;
  parentTitle: string;
  concurrency: number;
  nodes: {
    taskId: string;
    title: string;
    ordinal: number;
    waitsOn: { taskId: string; kind: "design" | "order" }[];
    status: "waiting" | "running" | "merged" | "failed";
    lead?: { workspaceId: string; sessionId: string; path: string };
    buildWaitsOn?: string[];
    error?: string;
  }[];
}
```

The tick runs serially (one promise chain): at app start after initialisation, right after a plan is approved, every 60 seconds, and from a new test hook `tickWorkflows` in `main.ts`. For each workflow whose thread is not archived:

1. For each running node, read the lead's task state with `readState(path)` and set `status` from `subtaskResult`. A saved merged or failed status never changes back. This keeps results after the lead's worktree is removed.
2. Release build holds (decision 5).
3. Start the nodes `nextStarts` returns. For each: create the worktree and session, write `build-waits.json`, set `status: "running"` and `lead`, save the store, then deliver the first message with `deliverBackgroundInstruction`. Saving before the message means a restart never starts a second lead. If fetching, the worktree or the session fails, set `status: "failed"` and `error`, and save; the board shows Failed.

`nextStarts` returns the waiting nodes with all design dependencies merged and no failed dependency, sorted by ordinal then ID, limited to `concurrency` minus the running count.

### 4. Board and badge

`DesktopAppState` gets `workflows: readonly WorkflowView[]` (the saved record without paths). The renderer:

- draws a `.session-row__workflow` badge reading "Workflow" on the workflow thread's row (`sidebar.tsx`), shaped like the stage badge;
- shows `WorkflowBoard` (`apps/desktop/src/features/workflows/workflow-board.tsx`) above the timeline when the selected thread is a workflow thread;
- derives each row's status in a pure function: merged -> "Done", failed -> "Failed", running with a pending dialog in the lead's `sessionExtensionUiBySession` entry -> "Needs you", running -> "Running", waiting -> "Waiting on " plus the dependencies that block the start (unmerged design dependencies and failed dependencies of either kind).

Statuses from task state change at the next tick (at most 60 seconds). "Needs you" is live, because dialogs are already pushed to the renderer.

### 5. Batched approval answers each lead's own card

The board's "Designs ready for approval" section lists, for every running lead, each pending `confirm` dialog whose title starts with `DESIGN_APPROVAL_TITLE_PREFIX` ("Approve design: "). It shows the dialog's message with the existing Markdown renderer. The button "Approve N designs" calls `respondToHostUiRequest(..., { requestId, confirmed: true })` for exactly the listed request IDs, through the shared action helper. Each lead's own `set_stage` call then continues as today: it re-checks the fingerprint and saves `approvedSpec`. The approval stays the user's click, and nothing in the lifecycle approval path is bypassed.

`DESIGN_APPROVAL_TITLE_PREFIX` lives in a new file `plugins/lifecycle/src/approval-title.ts` with no imports. `lifecycle.ts` builds the card title from it, and the renderer imports it, as main already imports `plugins/lifecycle/src/factories.ts`.

Alternative considered: hold the card's answer in pi-gui until order-only dependencies merge. Rejected: a restart drops the pending card and the held answer, and the lead's own card could still be answered directly.

### 6. The order-only build hold lives in the lifecycle

- The runner writes `<worktree>/.pi/task/build-waits.json` as `{ "waitsOn": [...] }` when it starts a lead, before the first message. `.pi/task/` is already kept out of git.
- `readBuildWaits(root): string[]` in `plugins/lifecycle/src/state.ts` returns the list, or an empty list when the file is missing or unreadable.
- `set_stage` into build, Spec task:
  - If `current.approvedSpec` equals `specFingerprint(root, change)`, skip the independent design check and the card, and report "The design was approved earlier and has not changed."
  - Otherwise run the check and the card as today.
  - Then, if `readBuildWaits(root)` is not empty, write the state with `approvedSpec` set and the stage unchanged, and reply: "The user approved the design. The build waits on <IDs> (order-only dependencies in the epic workflow). Stage stays design. End your turn. The app sends you a message when they are merged; then call set_stage with stage build again."
- Plan tasks are not changed. The runner starts Spec leads.
- Release, in the tick, for a running node whose saved `buildWaitsOn` is not empty and whose order-only dependencies are now all merged: save `buildWaitsOn: []`, write the empty file, run `git fetch origin <base>` and `git merge --ff-only origin/<base>` in the worktree, then deliver one message: "<IDs> merged on <base>. Your worktree now matches origin/<base>." or, when the merge fails, "Your worktree could not be brought up to date: <git error>. Have the implementer merge origin/<base> before the build." In both cases it ends with: "If the user approved your design, call set_stage with stage build now."

## Spikes

- Backlog.md 1.57.4, `backlog task list --json` in the primary checkout: each task has `parentTaskId`, `dependencies`, `status`, `ordinal` and `references`. For TASK-204 it lists TASK-204.1 to TASK-204.12 with parent TASK-204; TASK-204.2 has status Done; TASK-204.3 to TASK-204.8 depend on TASK-204.2; TASK-204.9 depends on TASK-204.1 to TASK-204.8. `--parent TASK-204` filters the same list. pi-gui's parser drops `parentTaskId` today.
- Fast-forward of a design-stage worktree (temporary repo with a bare `origin`): a worktree branched from `origin/jk`, with untracked `openspec/changes/x/` and `.pi/task/` files, ran `git merge --ff-only origin/jk` after another branch pushed a change to `apps/App.tsx`. Result: fast-forward OK, the new file content arrived, untracked files kept. A second worktree with an untracked `new.txt` that the incoming commit adds: git refused ("untracked working tree files would be overwritten") with a non-zero exit and changed nothing. So the release step is safe; on failure the lead is told.
- Lead role for a runner-started thread: `nextAssignment({ kind: "none" }, "Work on backlog task TASK-204.3: ...", roles.json)` returns `{ kind: "role", role: "lead" }`. With no parent flag, `assignRole` keeps it. A thread with the parent flag is blocked from being lead (code read in `assignRole`), which confirms decision 2.
- Card answering from the board: `apps/desktop/tests/core/question-cards.spec.ts` already injects a confirm dialog titled "Approve design: ..." with `emitTestSessionEvent` and answers it through the UI, so the e2e tests can do the same for leads.

## Risks / Trade-offs

- A lead interrupted by an app restart stays idle until the user nudges it, as for any lead today (TASK-85). The runner itself continues. -> Follow-up task.
- `build-waits.json` and `state.json` are plain files an agent could edit (TASK-237). Same trust level as today's task state.
- A subtask already "In Progress" in Backlog.md is started again by the runner. The card lists every subtask it will start, so the user can decline.
- The 60 second tick delays Done and Failed on the board and the start of dependents by up to a minute.
