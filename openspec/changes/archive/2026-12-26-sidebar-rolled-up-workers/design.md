## Context

A sidebar row draws a muted running spinner when only threads under it run (`runningSource(thread) === "rolled-up"` in `apps/desktop/contracts/thread-groups.ts`). The user wants the row to also say who is working.

Today:

- `buildThreadSidebarModel` builds a `ThreadListEntry` tree with `nestThreads`. Each entry's `children` holds every nested thread. A task's workers and helpers stay in `children` with `taskMember: true`. The sidebar only hides their rows (`children.filter((child) => !child.taskMember)` in `ThreadSessionRow`).
- A worker's role is on its `ChildThreadLink` (`role?: WorkerRole`), not on its entry. Main fills it from the brief header with `workerRoleOfBrief`.
- A workflow's subtask leads nest under the workflow row through `workflowLinks`. Each `WorkflowNodeView` has `taskId` (the backlog ID) and `lead` (the lead's session ref).
- The row body (`.session-row__body`, a one-column grid) has the title line, then the backlog ID (a hidden `.session-row__backlog-spacer` when the project has a backlog, else a `.session-row__backlog-task` span), then the project label (`.session-row__context`, only in the Pinned, date and Archived lists). The linked backlog ID is a button outside the select button (`.session-row__backlog-task--button`). CSS anchor positioning draws it over the spacer.
- A workflow row draws `.session-row__workflow-progress` as a row-level grid item in grid row 2.

## Goals / Non-Goals

**Goals:** the confirmed understanding: names of running roles plus a helper count on rolled-up rows, descendants at any depth, backlog IDs on workflow rows, on the existing subtitle line, gone when work stops or the row runs itself.

**Non-Goals:** spinner colours, the other status marks, the child rows, the phone and remote projection, the chat header, a tooltip or list of thread titles, localisation of the text.

## Decisions

### 1. Two new entry fields, filled in `buildThreadSidebarModel`

Add to `ThreadListEntry`:

```ts
/** Set on a child whose link names a worker role. */
readonly workerRole?: WorkerRole;
/** Set on a workflow subtask lead: the subtask's backlog ID. */
readonly workflowTaskId?: string;
```

In `buildThreadSidebarModel`, build two maps before the entries:

- `roleByKey`: for each `state.childThreadLinks` link with a `role`, key `${childWorkspaceId}:${childSessionId}` -> `role`.
- `workflowTaskByKey`: for each workflow node with a `lead`, key `${lead.workspaceId}:${lead.sessionId}` -> `node.taskId`.

Spread `workerRole` and `workflowTaskId` into each entry in the existing `.map((entry) => ...)`, the same way as `wakeAt`. Add both fields to `sameEntry`.

Import `WorkerRole`, `WORKER_ROLES` and `WORKER_ROLE_LABELS` from `./task-threads` (the file already imports `taskLeadOf` from there).

### 2. `rolledUpWorkers(thread: ThreadListEntry): string | undefined`

A new export in `apps/desktop/contracts/thread-groups.ts`:

```ts
export function rolledUpWorkers(thread: ThreadListEntry): string | undefined {
  if (runningSource(thread) !== "rolled-up") return undefined;
  const taskIds = new Set<string>();
  const roles = new Set<WorkerRole>();
  let helpers = 0;
  const visit = (entry: ThreadListEntry) => {
    if (entry.workflowTaskId !== undefined) {
      if (entry.session.status === "running" || anyNested(entry, (e) => e.session.status === "running")) {
        taskIds.add(entry.workflowTaskId);
      }
      return;
    }
    if (entry.session.status === "running") {
      if (entry.workerRole) roles.add(entry.workerRole);
      else helpers += 1;
    }
    for (const child of entry.children ?? []) visit(child);
  };
  for (const child of thread.children ?? []) visit(child);
  const parts = [
    ...[...taskIds].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    ...WORKER_ROLES.filter((role) => roles.has(role)).map((role) => WORKER_ROLE_LABELS[role]),
    ...(helpers ? [helpers === 1 ? "1 helper" : `${helpers} helpers`] : []),
  ];
  return parts.length ? parts.join(", ") : undefined;
}
```

Why one walk for every row: only workflow subtask leads carry `workflowTaskId`, so a normal row never lists IDs, and a workflow row lists only IDs unless the workflow thread has its own running helpers. Those count as helpers, so a rolled-up spinner always has text. No scenario covers that edge; it falls out of the same code.

Why "running" only: the text explains the running spinner. `runningSource` returns "rolled-up" only when the row's indicator is "running", so a row that shows "waiting", "slot" or another mark shows no text.

The text uses the English labels from `WORKER_ROLE_LABELS`, like the pills. It is not translated.

### 3. Where the text goes in the row

In `ThreadSessionRow` (`apps/desktop/src/features/threads/sidebar.tsx`), compute `const workers = rolledUpWorkers(thread);`. Draw the workers element as:

```tsx
<span className="session-row__running-workers" title={workers}>{workers}</span>
```

Put it on exactly one line, the first that applies:

1. `thread.workflowProgress` is set: replace the row-level `.session-row__workflow-progress` span with a row-level wrapper `<span className="session-row__subtitle session-row__workflow-line">`. The wrapper holds the existing progress span (same `id`, `className`, `data-testid` and `title`, its text unchanged), then, when `workers` is set, the text ` - ` and the workers element.
2. Else `stageTitle.backlogTask` is set: wrap the existing spacer or plain backlog span in `<span className="session-row__subtitle">` inside `.session-row__body`, followed by ` - ` and the workers element when `workers` is set.
3. Else `showContext` is true: wrap the existing `.session-row__context` span the same way.
4. Else, when `workers` is set: add `<span className="session-row__subtitle">` with only the workers element (no separator) at the end of `.session-row__body`.

The wrapper is always drawn in cases 1 to 3, so the line does not change its box when the text comes and goes. The separator is a plain text node.

When the backlog ID line and the project label line both exist, the text goes on the backlog ID line. The project label line stays as it is.

### 4. Styles (`apps/desktop/src/styles/sidebar.css`)

```css
.session-row__subtitle {
  min-width: 0;
  display: flex;
  white-space: nowrap;
  font-size: 11px;
  color: var(--muted-soft);
}

.session-row__subtitle > .session-row__backlog-spacer,
.session-row__subtitle > .session-row__backlog-task {
  flex: none;
}

.session-row__running-workers {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
```

Move the grid placement and margin of `.session-row > .session-row__workflow-progress` (grid-row, grid-column, margin-left) to `.session-row > .session-row__workflow-line`. Keep `min-width: 0`, `overflow: hidden`, `text-overflow: ellipsis` and `white-space: nowrap` on `.session-row__workflow-progress`, so it still ends with an ellipsis when it is too long (checked by "the sidebar row shows workflow progress and updates live" in `tests/core/epic-workflow.spec.ts`).

`flex: none` on the spacer is required. See spike 2.

### 5. Class name

The element is `.session-row__running-workers`, not `.session-row__workers`. The scenario "A collapsed busy parent shows one mark" says the parent row has no `.session-row__workers` element. That old name belonged to a worker summary removed in December. A new name keeps that scenario true and unchanged.

### 6. Test rigs

- Unit tests extend `apps/desktop/tests/unit/thread-groups.spec.ts` with its `state`, `workspace`, `session` and `link` helpers.
- "a parent names its running workers on its backlog line" in `apps/desktop/tests/core/sidebar-child-activity.spec.ts` uses `createBacklogFixture` and `launchBacklogFixture` from `apps/desktop/tests/helpers/backlog-fixtures.ts` (repository `alpha` only), so the backlog ID is the anchored button. Seed the four sessions with `seedNamedTextSessionFixture` in `fixture.alpha`, and write `ui-state.json` into `fixture.userDataDir` with `orchestrationChildren` as `openScene` does. The implementer's link has `goal: "Role: implementer | Effort: medium | Task: Lead task"`. Start and complete runs with `emitTestSessionEvent`, as `setChildStatus` does.
- "a row with no subtitle line gets the text as its own line" and "a pinned parent names its running workers on its project label line" use `openScene` and `setChildStatus` as they are (the child has no role, so it is a helper). The first test switches to workspace grouping through Customize Sidebar > Grouping > Workspace, as `responsive-actions.spec.ts` does. The second test pins the parent with the Pin button on its row (accessible name starting "Pin Lead task") and reads the row in the Pinned list (the row with `data-session-pinned="true"`), which shows `.session-row__context`.
- A thread whose run a test injects with `emitTestSessionEvent` must be opened (selected) once first, so main subscribes to it. Main keeps an injected status through a later `refreshState` only for a subscribed session (`liveStatusOf`); for any other session the next refresh restores the catalog's "idle".
- "a workflow row names its running subtasks on its progress line" seeds `workflows.json` in the user data dir before launch (spike 3). Complete every fake run before `harness.close()`, and give the test `test.setTimeout(120_000)`.

## Spikes

1. **Hidden members and workflow leads are in the entry tree; roles are not.** Bundled a script with esbuild that calls `buildThreadSidebarModel` on a state with a workflow W, a task-worktree lead L under it, an implementer I, a helper H and a helper HH under H. Result: `W > L > {H > HH, I}`; H, HH and I have `taskMember=true`; W and L have `runningSource` "rolled-up". Entries have no role; only the links have `role`. This is why Decision 1 adds `workerRole`.
2. **Layout of the text next to the anchored backlog ID button.** Loaded `sidebar.css` with a static copy of the row markup in headless Chrome at a 280px sidebar width. With the spacer inside a flex line, the spacer shrank to 33px while the button stayed 44px wide, so the button overlapped the text. With `flex: none` on the spacer, the spacer and the button were both 43.8px wide at the same position, the text started at the button's right edge on the same top, it ended with an ellipsis inside the select button, and the row height (46px) equalled a row with only the ID.
3. **A seeded workflow stays running in the real app.** A throwaway Playwright spec (outside the worktree, on a `pnpm build` of this worktree) wrote `workflows.json` (version 1) with two "running" nodes whose leads were seeded sessions in a plain workspace, then emitted runs for both leads. The workflow row got `data-running-source="rolled-up"`, both nodes stayed "running", and the progress text was "0 of 2 merged - 2 running". After the runs completed, the row lost `data-running-source`. `harness.close()` timed out at 90s while the fake runs were still running, and took about 40s after they completed.
4. **Existing tests pass in this worktree.** `thread-groups.spec.ts` tests "running grandchild rolls up to every ancestor", "a task lead rolls up its hidden workers" and "a workflow's subtask lead nests under the workflow and has its own pills" pass.

## Review bar

The checks prove:

- The text logic: role order, one label per role, helper count and its singular form, running threads at any depth, the hidden members of a task lead, workflow backlog IDs in numeric-aware order, and a subtask that counts only through its worker.
- On the real Electron sidebar: the text as its own subtitle line on a row with none, which goes away with the line when work stops; the text after the project label on a pinned row, with no change in row height; the text on the linked backlog ID line, on the same line and to the right of the ID button, inside the select button, with no change in row height; no text when the row runs itself; no text when the work stops; the text on the workflow progress line, its update and its removal.

They leave out, as accepted risks:

- The plain (not linked) backlog ID span.
- How the ellipsis looks in a narrow sidebar, colours in each theme, and screen reader output.
- A workflow thread's own running helpers (Decision 2).
- Rows whose indicator is not "running".

## Risks / Trade-offs

- A row with no subtitle line grows by one line while threads under it run, and shrinks again after. The user asked for the text on the existing line; such rows have none, and showing nothing there would hide the feature for leads without a backlog task. Flagged to the lead.
- `rolledUpWorkers` walks the row's tree on every render of the row, like `threadIndicator` already does.
