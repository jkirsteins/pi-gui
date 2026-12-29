## Context

TASK-435.1 added `plugins/lifecycle/src/progress.ts`. `readProgressFacts(root, state, exec)` reads the task state, the check ledger and git, and never runs a check. `progressLine(state, facts, now)` builds the full line, for example `Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m`. The lead's pi session shows it only in its own status line.

The sidebar and the epic workflow panel are drawn in the renderer from `DesktopAppState`, which the main process publishes. The renderer must get the progress of threads that are not selected.

TASK-435.3 (change `thread-activity-line`, pull request 181, not on `jk` yet) adds `SessionRecord.activity` and draws it as `.session-row__activity` on `grid-row: 4` of the sidebar row, in italics. This change must not take that slot.

## Spikes

1. **Where the data can come from.** Three paths were checked.
   - Extension status: `ctx.ui.setStatus` reaches main as a `hostUiRequest` and is stored per session in `sessionExtensionUiBySession` (`app-store.ts` around line 5650). It carries only the finished full line as text. The short forms would have to parse that text back, which breaks the rule "one formatter". It also exists only while the lead's pi session is loaded.
   - A file written by the plugin next to `state.json`: it would only refresh while the lead's session runs its 60-second timer. After an app restart, a lead nobody opened shows stale facts.
   - Main computes the facts itself: main already imports plugin modules (`readState` in `workflows/app-store-workflows.ts`, `lifecycleFactories` in `extensions/lifecycle-builtin.ts`, so `progress.ts` is already in the main bundle). It needs only the lead's folder. **Chosen.**
2. **`readProgressFacts` runs outside the plugin.** A script in `/tmp/spike-435-2` imported `readProgressFacts`, `readState` and `nodeExec` from this worktree and ran them on the TASK-435.3 worktree (stage build). Result: `Stage: Build | Scenarios 6/7 pass (age not known) | Last commit 32m ago | Gate tries 0 | Quiet 32m`, in 166 to 278 ms per call, mostly waiting on `git`.
3. **Event-loop cost.** The same calls were timed with a 2 ms interval watching the event loop. Blocks of 2 to 73 ms were seen. The machine had a load average of about 845 during the spike, and an idle 100 ms timer alone showed up to 11.6 ms jitter, so these numbers are noise. `parseChange` alone took 0.8 ms. Most of the cost is spawning `git`, which main already does elsewhere (the workflow runner fetches every 60 seconds, `git-review.ts`, pull request units). Result: the design runs one lead at a time and skips a tick while the previous pass runs.
4. **Who is a lead.** Only a lead's session name carries a stage tag: `sessionName` in `plugins/lifecycle/src/roles.ts` gives `[Build] TASK-1: name` to the lead and `Implementer: TASK-1: name` to workers. The sidebar already reads the tag with `splitStageTitle` (`apps/desktop/contracts/stage-title.ts`) for the stage badge. A workflow lead may not have named itself yet, but main knows it from the workflow node (`node.lead`).
5. **Row layout.** `.session-row` is a grid with `gap: 0`. Row 2 holds the workflow progress and the quick answer, row 3 the quick-answer alert, and TASK-435.3 puts the activity line on row 4. Empty rows take no height. Result: the progress subtitle goes on `grid-row: 5`.
6. **Test hooks and fixtures exist.** `seedNamedTextSessionFixture` seeds threads with any title, `makeGitWorkspace` makes a git workspace, and `__PI_APP_TEST_HOOKS.tickWorkflows` (`main.ts` line 1553) shows how to expose a store tick. The `--warning` theme variable exists and is used in `backlog.css`.

## Goals / Non-Goals

Goals: the short progress on a lead's sidebar row and on a running subtask's panel row, the full line on hover and as accessible description, and a loop mark on both.

Non-goals (user decisions): changing how facts are measured, the workflow thread's subtitle, notifications or pings, stopping or changing a run, agent todo lists, new loop heuristics. Also not done: the phone app, saving progress across restarts (it is recomputed at start), a setting to hide it.

## Decisions

### 1. One formatter (`plugins/lifecycle/src/progress.ts`)

Add, next to `progressLine`:

```ts
export function progressShort(state: TaskState, facts: ProgressFacts, now: number, withStage: boolean): string;
export function loopText(facts: ProgressFacts): string | undefined;
```

`progressShort` joins these parts with ` - `, leaving out a part whose fact is unknown:

1. With the stage: `<stage label>` plus ` <time in stage>` when known. Without the stage: `<time in stage>`.
2. Only in a Spec task in build or later with `facts.scenarios` set: `<passing>/<total> pass` when known, else `not checked yet`.
3. `commit <age> ago`.
4. `quiet <age>`, with the same rule as the full line's quiet part.

Gate tries, the not-checked count, the result age and the loop text stay in the full line only.

`loopText` returns the full line's repeat-failure part, `Failed on <n> code versions, no pass since: <name>` plus ` (+<k> more)`, or undefined when `repeatFailures` is empty. `progressLine` uses `loopText` for its last part, so the text is the same. Move the quiet computation into one private helper that both functions use. The output of `progressLine` does not change.

### 2. The record field (`apps/desktop/contracts/desktop-state.ts`)

```ts
export interface TaskProgressView {
  /** The full line, as in the task thread's status line. */
  readonly line: string;
  /** Short form without the stage, for the sidebar row. */
  readonly short: string;
  /** Short form with the stage, for the epic panel row. */
  readonly stageShort: string;
  /** The loop text; set only while the loop signal is on. */
  readonly loop?: string;
}
// on SessionRecord:
readonly taskProgress?: TaskProgressView;
```

### 3. The owner (`apps/desktop/electron/workflows/task-progress-owner.ts`)

```ts
export interface TaskProgressDeps {
  readonly now: () => number;
  /** Lead threads to compute now: session key and project folder. */
  readonly leads: () => readonly { readonly key: string; readonly path: string }[];
  readonly exec: Exec; // nodeExec from plugins/lifecycle/src/exec.ts
  readonly changed: () => void;
  readonly warn: (message: string, error?: unknown) => void;
}
export class TaskProgressOwner {
  constructor(deps: TaskProgressDeps);
  /** One pass over all leads; resolves when done. A call during a pass returns that pass. */
  tick(): Promise<void>;
  /** Waits for a running pass, then runs one that started after the call. Used by the test hook. */
  refresh(): Promise<void>;
  progressFor(key: string): TaskProgressView | undefined;
}
```

A pass, for each lead in order, one at a time: `readState(path)`; when it is undefined or its stage is `discuss` or `done`, the key has no progress. In discuss the facts describe only the base branch, and a new workflow lead keeps reading "Running", which the existing board checks expect. Else `readProgressFacts(path, state, exec)`, then build the view with `progressLine`, `progressShort(..., false)`, `progressShort(..., true)` and `loopText`, all with one `now()`. A lead that throws keeps no progress and logs `warn`. Keys no longer in `leads()` are dropped. After the pass, call `changed()` once when any view's text changed. The owner never rethrows and has no reference to the session driver.

### 4. App store wiring (`app-store.ts`)

- `leads()` returns, without duplicates: every session whose title has a stage tag from `splitStageTitle` other than `Done`, `Merged` or `Closed`, with its workspace's path; and the lead of every workflow node with status `running`, with its workspace's path.
- Start the pass at startup and every 60 seconds (`PROGRESS_REFRESH_MS` from `progress.ts`) with one interval, cleared where the store disposes its other timers. `changed` calls `this.emit()`.
- Add `tickTaskProgress(): Promise<void>` that runs `owner.refresh()`; the timer and startup call `owner.tick()`.
- In `emit()`, add `withTaskProgress(state)` next to `withTurnWait`. It sets `taskProgress` on a record whose view differs (compare the four strings), removes it from a record the owner has none for, and keeps the identity of unchanged records and workspaces.

### 5. Test hook (`main.ts`)

Next to `tickWorkflows`: `tickTaskProgress: () => store.tickTaskProgress()`.

### 6. Sidebar row (`sidebar.tsx`, `sidebar.css`)

In `SessionRow`, when `thread.session.taskProgress` is set and the row is not the drag overlay, render inside the row, after the workflow progress element:

```tsx
<span className="session-row__task-progress" data-testid="task-progress" title={progress.line}>
  {progress.loop ? (
    <span className="task-progress-loop" data-testid="task-progress-loop" role="img"
      aria-label={progress.loop} title={progress.loop}><WarningIcon /></span>
  ) : null}
  <span className="session-row__task-progress-text">{progress.short}</span>
</span>
<span id={`task-progress-${thread.session.id}`} hidden>{progress.line}</span>
```

The select button's `aria-describedby` lists `task-progress-<id>` after the workflow progress id when each exists. `WarningIcon` is a new 12 px triangle-with-exclamation SVG in `apps/desktop/src/ui/icons.tsx` drawn with `currentColor`.

CSS: `.session-row > .session-row__task-progress` copies the `.session-row__workflow-progress` block (column, left margin, 11 px, `--muted-soft`) with `grid-row: 5`, `display: flex`, `gap: 4px`, `align-items: center`, `font-style: normal` and `font-variant-numeric: tabular-nums`. The text span has `min-width: 0`, `overflow: hidden`, `text-overflow: ellipsis` and `white-space: nowrap`. `.task-progress-loop` has `flex: none` and `color: var(--warning)`.

### 7. Epic panel row (`workflow-board.tsx`, `workflows.css`)

The board's parent builds `progressByLead: Record<string, TaskProgressView>` keyed `<workspaceId>:<sessionId>` from `state.workspaces` and passes it to `WorkflowBoard`. `nodeState` gets it as a new parameter. `NodeState` gets two optional fields, `detail?: string` and `loop?: string`. For kind `running` with progress it returns `{ kind, label: progress.stageShort, detail: progress.line, loop: progress.loop }`; without progress, `label: "Running"` as today. For kind `needs-you` it returns `{ kind, label: "Needs you", loop: progress?.loop }`. Every other kind is unchanged, and "Needs you" still wins over the progress text.

The row renders the loop mark (`data-testid="workflow-loop"`, same markup and class as in the sidebar) before the status span, and the status span gets `title={detail}` when set. A status with a detail gets the class `workflow-board__status--progress`: `flex: 0 1 auto`, `min-width: 0`, `max-width: 60%`, `overflow: hidden`, `text-overflow: ellipsis`, `white-space: nowrap`. `data-status` stays `running`, so counts and colors do not change.

### 8. Coexistence with TASK-435.3

The progress subtitle is on grid row 5, upright and in tabular numbers. The activity line is on row 4 and italic. Neither replaces the other; both read from different record fields (`taskProgress`, `activity`). Whichever pull request lands second merges `jk` and keeps both elements in `SessionRow`.

## Risks / Trade-offs

- Main spawns about 2 `git` calls per lead per minute, plus cached `git diff` calls for new ledger trees. One lead runs at a time. With 20 leads that is about 40 short spawns a minute.
- The ages in the text are up to 60 seconds old between passes, as in the thread's status line.
- A stage change shows in the badge at once but in the panel text only after the next pass.
- The native tooltip shows on hover only. On keyboard focus the full line reaches screen readers as the accessible description, as the workflow progress subtitle does today.

## Review bar

The scenario checks prove:

- the short forms and the loop text, and that they agree with the full line (unit test, fixed time);
- that main finds lead threads by stage tag and by running workflow node, skips workers, plain threads and done tasks, and updates after new facts (Electron test with the tick hook);
- on the real Electron sidebar: the subtitle text, tooltip, accessible description, one line with ellipsis, its grid row 5 and upright style, and the loop mark's presence, warning color and tooltip, and its removal after a pass;
- on the real epic panel: the running row's short text with stage, its tooltip, the loop mark, "Needs you" winning over progress, and the other statuses as before.

They leave out, as accepted risks:

- the real 60-second timer in main (the tests call the tick hook);
- main-process lag with many leads (the spike numbers are noise on a loaded machine);
- the look of the row next to the real activity line from TASK-435.3 before that change lands (only grid row and style are checked here);
- exact ages in the Electron tests, which allow a few minutes of drift; the unit test checks exact text.
