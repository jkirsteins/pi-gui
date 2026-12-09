## Context

- Task leads today: the user starts a thread in a new worktree ("Worktree" environment). `startThread` in `apps/desktop/electron/workspace/app-store-worktree.ts` creates the worktree (`worktreeManager.createWorktree`, start point `HEAD` of the primary checkout), syncs it as a workspace and creates the session. The lifecycle (`assignRole` in `plugins/lifecycle/extensions/lifecycle.ts`) makes a thread the lead when its first message has no `Role:` brief and the session has no `pi-gui-parent-session` flag. A thread with that flag can never be a lead.
- Child threads (`create_child_thread`) always run in the parent's own workspace and always get the parent flag. So a workflow cannot start its leads as child threads.
- The sidebar nests rows from `state.childThreadLinks` in `nestThreads` (`apps/desktop/src/features/threads/thread-groups.ts`). The same links drive archive cascades (`archiveSession`, `archiveDescendants`) and the task-done stand-down (`standDownTask`). Rows may nest across folders.
- Design approval: `set_stage` into build runs the script gate, the independent design check, then `ctx.ui.confirm("Approve design: <task>", designSummary, { tabs })`. On confirm it compares the spec fingerprint again and saves `approvedSpec`. The card reaches pi-gui as a pending `confirm` dialog in `sessionExtensionUiBySession`, which the renderer has for every session. Any card is answered with `api.respondToHostUiRequest(workspaceId, sessionId, { requestId, confirmed })`.
- Merged: the lifecycle reaches stage done with no outcome only through the `merged` gate (`gh pr view` state `MERGED`). The PR targets the lifecycle base (`readBase` in `plugins/lifecycle/src/state.ts`).
- Scheduled tasks are the model for in-app running: a JSON file in the user data folder written with `writeFileAtomicQueued`, a timer in the app store, delivery with `deliverBackgroundInstruction`, and a test hook `fireDueScheduledTasks` in `apps/desktop/electron/main.ts`.

## Goals / Non-Goals

**Goals:** the four "Core" items of TASK-219: runner, workflow thread and board, one plan card, batched design approvals. Order-only edges were cut in review fix round 1 (decision 7, `tasks.md` "Review fix round 1", and TASK-266).

**Non-Goals:** everything listed as out of scope in the proposal. In particular no merge changes, no re-plan, no stop button, no resuming of leads interrupted by a restart.

## Decisions

### 1. The workflow thread is an ordinary thread that called `propose_epic_plan`

The user opens a thread in the project (Local) and asks it to run an epic as a workflow. The model reads the backlog and calls `propose_epic_plan`. On approval, pi-gui records that thread as the workflow thread. No new thread type in pi, no new "start workflow" button, no app-written planning prompt: the planning instructions live in the tool's description. The user changes the plan by declining the card and replying in the chat.

Alternative considered: a deterministic plan card in the renderer with edge editors. Rejected: more UI, and no way to reason about file overlap beyond the backlog `references` field.

The tool is registered next to the orchestration tools (`createOrchestrationRuntimeExtension`), in a new `apps/desktop/electron/workflows/workflow-runtime.ts`. Its description says: use it when the user asks to run a backlog parent task as a workflow; start from each subtask's backlog dependencies as edges; add an edge when a subtask needs another's code or touches the same files; use concurrency 3 unless the user says otherwise.

Card message (Markdown), for the confirm card titled `Run <parent> as a workflow?`:

```
Concurrency: <n>

| Subtask | Waits on |
| --- | --- |
| TASK-1.2 | - |
| TASK-1.3 | TASK-1.2, TASK-1.4 |

Titles:

- TASK-1.2: <title>
- TASK-1.3: <title>

Done already: TASK-1.1.
```

Rows with no edges show `-`. The table holds only task IDs, which Backlog.md assigns and the tool checks against the subtask list. Titles are free text (Backlog.md accepts `|`, `\|` and line breaks in them), so they stay out of the table: each is one list line, with every run of whitespace, line breaks included, turned into one space. A title can then change how its own line looks (a link, emphasis), but it cannot add, remove or move a table cell, a row or another list line. Review fix round 2 replaced cell escaping with this, because escaping `|` alone failed for `\|` and for line breaks. Spike: 12 hostile titles rendered with the card's renderer (react-markdown with remark-gfm), all kept the table cells and the two list lines exact. Subtasks are those Backlog.md task list entries with `parentTaskId` equal to the parent and not archived. A subtask is done when its status is the last configured status (`BacklogTaskList.statuses`). `parseTaskList` gains `parentTaskId` for this.

### 2. Leads are top-level threads in new worktrees; nesting comes from the workflow, not from child links

The runner starts each lead like `startThread` with the Worktree environment: new worktree, new session, no parent flag, default model, no task-kind flag (Spec). Factor the worktree-and-session part of `startThread` into one function that both use. It takes the start point and does not change the selection. The start point is `origin/<base>` after `git -C <primary> fetch origin +refs/heads/<base>:refs/remotes/origin/<base>`. The explicit refspec matters: in a clone that does not track `<base>` (for example a single-branch clone of `main` with base `jk`), a plain `git fetch origin <base>` updates only `FETCH_HEAD` and leaves `origin/<base>` missing or stale. Fetched this way, a dependent always starts on code that has its merged dependencies, even when the user merged on GitHub and the primary checkout is behind.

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
- `app-store-workflows.ts`: the tick, starting leads, and adding a workflow.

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
    waitsOn: string[]; // task IDs this subtask waits for, to merge
    status: "waiting" | "running" | "merged" | "failed";
    lead?: { workspaceId: string; sessionId: string; path: string };
    error?: string;
  }[];
}
```

The tick runs serially (one promise chain): at app start after initialisation, right after a plan is approved, every 60 seconds, and from a new test hook `tickWorkflows` in `main.ts`. For each workflow whose thread is not archived:

1. For each running node, read the lead's task state with `readState(path)` and set `status` from `subtaskResult`. A saved merged or failed status never changes back. This keeps results after the lead's worktree is removed.
   A running node with no `lead` is marked failed with the error "pi-gui stopped while starting this lead. A worktree for <ID> may be left in the project. Remove it, or start the task by hand." Ticks are serial, so such a node exists only after the app stopped during a start.
2. Start subtasks one at a time. Each iteration re-reads the workflow and whether its thread is archived, and takes the first ID `nextStarts` returns; it stops when there is none. For that subtask: save `status: "running"` first, then fetch, then check again that the workflow thread is not archived (it may have been archived during those awaits; if it was, save the subtask back to `waiting` and stop), then create the worktree and session, save `lead`, then deliver the first message with `deliverBackgroundInstruction`. Saving `running` before the session exists means a restart can never start a second lead; at worst it leaves one orphan worktree and a Failed row. If fetching, the worktree or the session fails, set `status: "failed"` and `error`, and save; the board shows Failed.

`nextStarts` returns the waiting nodes whose dependencies are all merged, sorted by ordinal then ID, limited to `concurrency` minus the running count.

### 4. Board and badge

`DesktopAppState` gets `workflows: readonly WorkflowView[]` (the saved record without paths). The renderer:

- draws a `.session-row__workflow` badge reading "Workflow" on the workflow thread's row (`sidebar.tsx`), shaped like the stage badge;
- shows `WorkflowBoard` (`apps/desktop/src/features/workflows/workflow-board.tsx`) above the timeline when the selected thread is a workflow thread;
- derives each row's status in a pure function: merged -> "Done", failed -> "Failed", running with a pending dialog in the lead's `sessionExtensionUiBySession` entry -> "Needs you", running -> "Running", waiting -> "Waiting on " plus the dependencies that are not merged.

Statuses from task state change at the next tick (at most 60 seconds). "Needs you" is live, because dialogs are already pushed to the renderer.

### 5. Batched approval answers each lead's own card

The board's "Designs ready for approval" section lists, for every running lead, each pending `confirm` dialog whose title starts with `DESIGN_APPROVAL_TITLE_PREFIX` ("Approve design: "). It shows the dialog's message with the existing Markdown renderer. The button "Approve N designs" calls `respondToHostUiRequest(..., { requestId, confirmed: true })` for exactly the listed request IDs, through the shared action helper. Each lead's own `set_stage` call then continues as today: it re-checks the fingerprint and saves `approvedSpec`. The approval stays the user's click, and nothing in the lifecycle approval path is bypassed.

`DESIGN_APPROVAL_TITLE_PREFIX` lives in a new file `plugins/lifecycle/src/approval-title.ts` with no imports. `lifecycle.ts` builds the card title from it, and the renderer imports it, as main already imports `plugins/lifecycle/src/factories.ts`.

### 6. Adding a workflow is atomic

`addWorkflow(record)` in the workflow owner checks that the thread has no workflow and saves the new list with no `await` in between. `AppStore.saveWorkflows` sets its in-memory records synchronously before it writes the file, so two plans approved at once in one thread (pi runs tool calls in parallel) store one workflow. The second gets "This thread already runs a workflow. Nothing was stored."

### 7. No order-only edges

The first version had a second edge kind, "order-only": the dependent's design could start early, and a hold in the lifecycle (`.pi/task/build-waits.json`, read by `set_stage`) kept only its build waiting. Review found five blocking problems in it, among them a deadlock under a low concurrency limit and approvals reused across changes. The user cut it (2026-12-09). Every edge now means "wait for the merge before the lead starts". The lifecycle's `set_stage` is unchanged apart from the shared title prefix. TASK-266 holds the design and the fixes, to bring it back later.

## Spikes

- Backlog.md 1.57.4, `backlog task list --json` in the primary checkout: each task has `parentTaskId`, `dependencies`, `status`, `ordinal` and `references`. For TASK-204 it lists TASK-204.1 to TASK-204.12 with parent TASK-204; TASK-204.2 has status Done; TASK-204.3 to TASK-204.8 depend on TASK-204.2; TASK-204.9 depends on TASK-204.1 to TASK-204.8. `--parent TASK-204` filters the same list. pi-gui's parser drops `parentTaskId` today.
- (Used by the removed order-only release; kept for TASK-266.) Fast-forward of a design-stage worktree (temporary repo with a bare `origin`): a worktree branched from `origin/jk`, with untracked `openspec/changes/x/` and `.pi/task/` files, ran `git merge --ff-only origin/jk` after another branch pushed a change to `apps/App.tsx`. Result: fast-forward OK, the new file content arrived, untracked files kept. A second worktree with an untracked `new.txt` that the incoming commit adds: git refused ("untracked working tree files would be overwritten") with a non-zero exit and changed nothing. So the release step is safe; on failure the lead is told.
- Fetch in a clone that does not track the base (review fix round 1): in a single-branch clone of `main`, `git fetch origin jk` left `origin/jk` missing; `git fetch origin +refs/heads/jk:refs/remotes/origin/jk` created it at the pushed commit.
- Lead role for a runner-started thread: `nextAssignment({ kind: "none" }, "Work on backlog task TASK-204.3: ...", roles.json)` returns `{ kind: "role", role: "lead" }`. With no parent flag, `assignRole` keeps it. A thread with the parent flag is blocked from being lead (code read in `assignRole`), which confirms decision 2.
- Card answering from the board: `apps/desktop/tests/core/question-cards.spec.ts` already injects a confirm dialog titled "Approve design: ..." with `emitTestSessionEvent` and answers it through the UI, so the e2e tests can do the same for leads.

## Risks / Trade-offs

- A lead interrupted by an app restart stays idle until the user nudges it, as for any lead today (TASK-85). The runner itself continues. -> Follow-up task.
- `state.json` is a plain file an agent could edit (TASK-237). Same trust level as today's task state.
- A subtask already "In Progress" in Backlog.md is started again by the runner. The card lists every subtask it will start, so the user can decline.
- The 60 second tick delays Done and Failed on the board and the start of dependents by up to a minute.
