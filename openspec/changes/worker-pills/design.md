## Context

Backlog task TASK-228 wants one human entry point per piece of work. The user split it on 2026-12-17. This change is the first slice: the pill row, read-only workers and helpers with "Chat with Lead", and no worker rows in the sidebar. TASK-228.1 (workflow subtask leads, "Chat with Workflow"), TASK-228.2 (main-process blocking on every IPC path) and TASK-228.3 (one rule for every thread) come later.

After the user saw the first build (2026-12-17), the task went back to design and gained two parts: the vendor mark on worker and helper pills (Decision 8), and a muted spinner on rows whose running mark is rolled up (Decision 9).

Today:

- A thread's children come from `childThreadLinks` (`apps/desktop/contracts/desktop-state.ts`). Main derives them from `orchestrationChildren` with `childThreadLinksOf`. Each child record keeps its `create_child_thread` prompt in `goal`.
- `buildThreadSidebarModel` (`apps/desktop/contracts/thread-groups.ts`) nests every child under its parent with `nestThreads`. It lifts pinned and archived children to top-level rows. `threadIndicator` rolls up nested states through `entry.children`.
- The task summary already calls a thread a task thread when its workspace has `kind === "worktree"` and `usesOpenSpec` (`apps/desktop/src/features/task-summary/task-summary-model.ts`).
- The lifecycle plugin names a worker's role in the first line of its brief (`Role: <role> | Effort: <effort> | Task: <task>`, `parseBrief` in `plugins/lifecycle/src/roles.ts`). A child with no header is a helper (TASK-365).

## Goals / Non-Goals

**Goals:** the confirmed understanding of 2026-12-17 and TASK-228 acceptance criteria #1, #2, #3, #6, #8 for plain tasks, and #7 for plain threads and task leads.

**Non-Goals:**

- Workflow subtask leads and "Chat with Workflow" (TASK-228.1).
- Refusing user messages in main on every IPC path (TASK-228.2). In this slice only the UI is read-only.
- Sending the new task-thread data over the remote API. The phone task (TASK-360.39) does that.
- One rule for every thread: plain child threads losing their sidebar rows and becoming read-only pills, and hiding the pill row while only "Lead" would show. The user split this off as TASK-228.3 on 2026-12-17.
- A stage in the pill row, role icons, keyboard arrow navigation between pills, a Stop button for workers, and a way to reach archived workers.

## Decisions

### 1. What a task thread is

A thread is a task thread when its workspace has `kind === "worktree"` and `usesOpenSpec === true`. This is the rule the task summary already uses. It matches the lifecycle plugin, which runs only in a linked worktree that has `openspec/config.yaml` (`findCheckout` and `hasOpenSpec` in the plugin).

The lead of a task thread is its top ancestor through `childThreadLinks`. A thread with no parent link is its own lead. `create_child_thread` creates the child in the parent's workspace (`createChildThreadRecord` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`), so a lead's workers and helpers share its worktree workspace.

Workflow links (`workflowLinks` in `buildThreadSidebarModel`) are not child links. So a workflow subtask lead is its own lead. When it is selected it shows its own pill row (Lead and its workers and helpers), and its workers and helpers have no sidebar row. The subtask lead itself stays nested under its workflow thread in the sidebar. The unit scenario "A workflow's subtask lead nests under the workflow and has its own pills" checks the model and the contract for this. The pill row it draws is the same component as for any lead.

### 2. The shared contract: `apps/desktop/contracts/task-threads.ts`

The desktop renderer and, later, the phone use this file. It is pure and imports only types.

```ts
export const WORKER_ROLES = ["designer", "implementer", "reviewer", "babysitter"] as const;
export type WorkerRole = (typeof WORKER_ROLES)[number];
export type TaskThreadRole = "lead" | WorkerRole | "helper";

/** Mirrors roleLabel in plugins/lifecycle/src/roles.ts; the renderer cannot import that file. */
export const WORKER_ROLE_LABELS: Readonly<Record<WorkerRole, string>> = {
  designer: "Designer",
  implementer: "Implementer",
  reviewer: "Reviewer",
  babysitter: "PR Babysitter",
};

export interface TaskThread {
  readonly workspaceId: string;
  readonly sessionId: string;
  readonly role: TaskThreadRole;
  /** "Lead", the worker's role label, or the helper's thread title. */
  readonly label: string;
}

type TaskThreadsInput = Pick<DesktopAppState, "workspaces" | "childThreadLinks">;

export function isTaskWorkspace(workspace: Pick<WorkspaceRecord, "kind" | "usesOpenSpec">): boolean;
/** The task's lead, or undefined when the thread is not a task thread. */
export function taskLeadOf(input: TaskThreadsInput, ref: SessionRef): SessionRef | undefined;
/** The pill list: the lead, then unarchived workers in WORKER_ROLES order, then unarchived helpers oldest first. Undefined outside a task. */
export function taskThreadsOf(
  input: TaskThreadsInput,
  ref: SessionRef,
): readonly TaskThread[] | undefined;
```

Rules:

- `taskLeadOf` returns undefined when the thread's workspace is not a task workspace. Otherwise it walks up `childThreadLinks` by child key and stops at a thread with no parent link. A cycle stops the walk at the last thread before the repeat.
- `taskThreadsOf` collects every thread under the lead at any depth (a helper of the designer is a grandchild). A thread's role is its link's `role` when set, else "helper". It leaves out archived threads, except the thread `ref` names, so the selected thread always has a pill and exactly one pill is selected. The lead is always first, archived or not. `childThreadLinks` is newest first, because main puts each new child at the front of `orchestrationChildren` (spike 3). `taskThreadsOf` reverses that order, so workers with the same role and helpers come out oldest first.
- A thread whose session is missing from `workspaces` gets no entry. When the lead's own session is missing, `taskThreadsOf` returns an empty list (not checked; see the Review bar).

### 3. `ChildThreadLink.role` comes from main

- `ChildThreadLink` gets `readonly role?: WorkerRole`. It is set only for a child whose brief names a worker role.
- `childThreadLinksOf(children, previous, roleOf)` gets a third argument `roleOf: (goal: string) => WorkerRole | undefined`. It sets `role` from `roleOf(child.goal)`, and its "nothing changed" check also compares `role`.
- New `apps/desktop/electron/orchestration/worker-role.ts` exports `workerRoleOfBrief(goal: string): WorkerRole | undefined`. It calls `parseBrief` from `plugins/lifecycle/src/roles.ts`. It returns the role when the result is a brief whose role is not "lead", and undefined for no brief, a bad brief or a "lead" brief. `app-store.ts` (`orchestrationChildrenState`) passes it to `childThreadLinksOf`.
- Why not import `parseBrief` in the contract: the renderer's `tsconfig.json` has `allowImportingTsExtensions: false`, and `roles.ts` imports `./stages.ts` (spike 1). Main's `tsconfig.electron.json` allows it, and `app-store-workflows.ts` already imports plugin files.
- Nothing new is saved. Children saved before this change also keep `goal`, so the same function gives them a role (not checked; see the Review bar).

### 4. Sidebar model (`apps/desktop/contracts/thread-groups.ts`)

- `ThreadListEntry` gets `readonly taskMember?: true`. It is set on every entry for which `taskLeadOf` returns another thread.
- `nestThreads`: a task member is nested under its parent even when it is pinned. An archived task member is not nested and is left out of every sidebar list. Other children keep today's rules.
- `pinnedThreads` and `archivedThreads` leave out task members. `historyThreads` already leaves out nested entries.
- `recencyOrder` keeps unarchived task members. The thread switcher (Cmd-K) and the phone projection (`apps/desktop/electron/remote/phone-projection.ts`) read it, so the intent is that neither changes. Members stay entries in the model, so `desktop-remote-api`'s rule "needs_you equals threadIndicator(row), nested or not" is meant to keep holding (spike 4). This change does not check either; see the Review bar.
- Roll-up does not change: `threadIndicator` still walks `entry.children`. Task members stay in the lead's `children`, so the lead rolls them up. Archived members are not nested, so they do not roll up.
- `flattenThreadTrees(roots, expanded)`: when `expanded` is given, it skips children with `taskMember`. With no `expanded` it still lists every row.
- The sidebar (`apps/desktop/src/features/threads/sidebar.tsx`) draws a row's expand control and nested rows only for children without `taskMember`. So a lead with only workers and helpers has no expand control.
- The sidebar marks the lead's row active while a task member is selected: the active key is `taskLeadOf(selected)` when that is set, else the selected thread (`rowActive` near `sidebar.tsx:1981`).

### 5. The pill row

- New component `apps/desktop/src/features/conversation/task-pills.tsx`. It renders `<div role="tablist" aria-label="Task threads" className="task-pills">` and one `<button role="tab">` per `TaskThread`, with `aria-selected`, `data-session-id` and `data-indicator`. The button text is the `label`. A helper label is cut by CSS with an ellipsis at a fixed max width, and the full title goes in `title`.
- The indicator is `threadIndicator({ ...entry, children: undefined })` for the thread's sidebar-model entry (from `recencyOrder`, or `archivedThreads` for an archived lead). With no entry it is "none". When the indicator is "running", the pill draws `<span className="task-pill__status task-pill__status--running" aria-hidden="true">`, a small spinner in the style of the sidebar spinner. Other non-"none" marks draw a small dot with `task-pill__status--<indicator>`.
- Clicking a pill calls the same select action as a sidebar row click (`handleSelectSession` in `App.tsx`). No new selection state exists: the selected pill is always the selected thread.
- `ComposerPanel` gets `taskThreads?: readonly TaskThread[]` and `onSelectThread`. It draws the pill row first inside `.conversation--composer`, right above `.composer__surface` or the read-only box. `App.tsx` passes `taskThreadsOf(snapshot, selected)`. Outside a task the prop is undefined and nothing is drawn.
- Styles go in `apps/desktop/src/styles/main.css`: rounded pills, the selected pill outlined, a 6px gap to the box below. The pill spinner keeps `--status-running` (Decision 9 does not apply to pills).
- Worker and helper pills draw the vendor mark after the label (Decision 8).

### 6. The read-only box

- When the selected thread's `TaskThread.role` is not "lead", `ComposerPanel` draws `<div className="composer__read-only" data-testid="composer-read-only">` in place of `ComposerSurface`, the send, stop and attach buttons, and the MCP and action-error notices (the notices' absence is not checked).
- It holds: `<p>Subagents are read-only. The Lead Agent coordinates with them as necessary.</p>`, the `ModelSelector` with `disabled` set, the `ContextMeter` with the thread's usage, and `<button type="button">Chat with Lead</button>`, which calls `onSelectThread` with the lead (`taskThreads[0]`).
- The message box rules and keys of `use-session-composer.tsx` do not change. With no text field the composer ref stays null, and no send path starts from this box.

### 7. Threads outside a task

No pill row, no read-only box, and today's sidebar nesting. This covers projects without OpenSpec, Local threads in an OpenSpec project, and every child thread of such threads.

### 8. Vendor marks on worker and helper pills

- The user chose on 2026-12-17 to keep the vendor logo for task workers, now on their pills.
- Move `ModelMarkGlyph` out of `sidebar.tsx` into `apps/desktop/src/features/threads/model-mark-glyph.tsx` and export it, with a small `ModelMarkBadge({ mark, className })` that renders `<span role="img" data-model-mark={mark} aria-label={MODEL_MARK_LABEL[mark]} className={className}><ModelMarkGlyph mark={mark} /></span>`. The sidebar row and the pill both use `ModelMarkBadge`; the sidebar keeps the class `session-row__model-mark`, the pill uses `task-pill__model-mark`.
- The pill's mark is `modelMark(session.config?.provider ?? session.modelProvider)`, the same expression the sidebar uses (`sidebar.tsx` near line 2019), from the thread's `SessionRecord`. The "Lead" pill draws none, as a top-level row draws none.
- `TaskThread` does not change. `use-task-threads.ts` passes a map from thread key to mark, like the indicators map.
- The scenario switches the model with `window.piApp.setSessionModel(workspaceId, sessionId, "openai", "gpt-5")`. The rig's `models.json` gets an `openai` provider with a `gpt-5` model at the scripted server, as `sidebar-model-mark.spec.ts` does with its custom models.

### 9. The muted rolled-up spinner

- The user decided on 2026-12-17: a row whose running mark comes only from threads under it draws the spinner muted; a row that runs itself keeps the normal colour. Marks and priority do not change. The rule holds for every row with nested or hidden threads: plain parents, task leads and workflow threads.
- `apps/desktop/contracts/thread-groups.ts` exports `runningSource(thread: ThreadListEntry): "own" | "rolled-up" | undefined`. It returns undefined unless `threadIndicator(thread) === "running"`. Then it returns "own" when `thread.session.status === "running"`, else "rolled-up".
- The sidebar row sets `data-running-source` to that value (no attribute when undefined). A "rolled-up" spinner gets the extra class `session-row__status--rolled-up`.
- `apps/desktop/src/styles/tokens.css` adds `--status-running-muted`, next to `--status-running`, in every theme preset and appearance that sets `--status-running` or `--success`. Its value is `var(--muted)`, the theme's neutral grey, chosen in build (commit `773e6fe1`). The contrast check (3:1 against the row background, every preset in Light and Dark) must pass with it.
- `apps/desktop/src/styles/sidebar.css`: `.session-row__status--rolled-up` sets `border-top-color` and `border-right-color` to `var(--status-running-muted)`. Size, border width and animation stay the same, so the existing scenario "Lead and worker spinners look the same" now compares those, not the colour.
- Pills keep `--status-running`: a pill shows only its own thread's activity.

### 10. A worker's question card shows above its read-only box

- Review of PR #188 found that a worker's open question card had no place to show: the read-only box replaced the message box that holds the card.
- When the selected worker or helper has an open question, `ComposerPanel` draws its question card above the read-only box (`[data-question-card]`). Picking an option answers it at once. The read-only box has no send button, so an option row is the only way to answer.
- Answering a card is not a chat message, so the read-only rule still holds: no text field and no send path appear.
- The pill shows "waiting" from the same `threadIndicator` rule while the card is open, and "none" after the answer.
- Considered and left out: routing a worker's cards to the lead thread, so the user answers them there. It is a bigger change that touches card ownership and the card routing in main.

### 11. No rename for a worker

- Review of PR #188 found that "Rename thread" in the Thread actions menu did nothing for a worker, because the rename edits the sidebar row and a worker has none.
- `buildThreadActions` (`apps/desktop/src/features/threads/thread-actions.tsx`) leaves out "Rename thread" while the selected thread is a task thread other than the lead. The lead keeps it.
- The lifecycle plugin names workers; the user does not.

## Spikes and assumptions

1. **The renderer cannot import `plugins/lifecycle/src/roles.ts`.** In `/tmp/spike-tsext-GtGy`, a `tsc` project with `allowImportingTsExtensions: false` (as `apps/desktop/tsconfig.json`) imports a file that imports `"./stages.ts"`. `tsc` fails with `TS5097: An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled.` So the role is computed in main (Decision 3) and the labels are mirrored (Decision 2).
2. **Child threads live in the parent's workspace.** `createChildThreadRecord` calls `store.driver.createSession(workspace, ...)` with the parent's workspace (`app-store-orchestration.ts` around line 352). So task members share the lead's worktree.
3. **New children are prepended.** (Corrected in build; the first version of this note was wrong.) `createChildThreadRecord` in `app-store-orchestration.ts` (around line 406) builds `[childWithEvidence, ...orchestrationChildren]`, so `childThreadLinks` is newest first. `taskThreadsOf` reverses it to get creation order.
4. **What the phone projection reads.** Code reading: `projectThreads` in `phone-projection.ts` reads `model.recencyOrder` and `threadIndicator(entry)`. Decision 4 keeps members in `recencyOrder`, so its input does not change. No scenario checks the phone output.
5. **Existing tests that touch a task worker's sidebar row.** A search of `apps/desktop/tests/core` for tests that write `openspec/config.yaml` and use `.session-row` or "Expand children of" finds only `task-summary.spec.ts` "a worker shows its lead's task facts". Its scenario changes in this change. `epic-workflow.spec.ts` expands the workflow thread's children, which are leads, not task members. The other OpenSpec tests (`archive-finished-task`, `task-done-stand-down`, `quiet-notifications`, `merge-card`, `sidebar-quick-answers`, `task-pull-requests`) read workers from state only, or use the lead's row. Sidebar unit and e2e tests that nest children use projects without OpenSpec, so they keep passing.
6. **A worker's context meter has data.** `readSessionUsage` runs for every session at turn boundaries, and `app-store.ts` stores it for any session event (`updateSessionUsage`). The plan-limits e2e test shows the meter on a fresh thread. After a worker replies, its usage is in `sessionUsageBySession`.
7. **The lifecycle plugin does not block test children.** The tests create children with `runOrchestrationRuntimeTool`, as `task-summary.spec.ts` does. That path skips the model's tool call, so the plugin's one-thread-per-role check and stage rules do not apply.
8. **The window gets only `childThreadLinks`.** Window state pushes leave `orchestrationChildren` empty (`DesktopAppState` comment in `desktop-state.ts`, and `window-owner.ts`). So the renderer, and the e2e tests that read `window.piApp.getState()`, find children through `childThreadLinks`, not `orchestrationChildren`.

## Risks / Trade-offs

- An archived worker or helper is no longer reachable from the sidebar or a pill. The user accepted this ("An archived worker or helper thread has no pill"). Restoring the lead does not restore them, as today.
- Cmd-K still lists unarchived workers. Picking one shows it with its pill selected and the read-only box. This is consistent, and it is not tested.
- Only the UI is read-only. Queue edits, steer, slash commands and the remote API can still reach a worker until TASK-228.2.
- A brief whose header the plugin rejects makes a blocked thread. It shows as a helper pill. This is rare and harmless.

## Size

The change has 15 new or changed scenarios, three over the line:

- 8 in `task-thread-pills` (2 added in review), 2 in `sidebar-thread-hierarchy`, 3 new and 1 reworded in `sidebar-child-activity`, and 1 changed in `task-summary`. The `sidebar-model-mark` delta changes only requirement text; its two scenarios are copied unchanged.

Keep it as one change. The user asked for the vendor mark and the muted spinner to land with the pills. The pills, hidden workers and read-only box are already built and pushed. Each added scenario checks one behaviour the user asked for. The 2 review scenarios fix defects in this change's own pills (a rename that does nothing, a worker question with no place to show), so they cannot ship separately. The larger rework (one rule for every thread) is already split off as TASK-228.3.

## Review bar

The scenario checks prove:

- Pill membership and order in the real app: a new task chat has only "Lead"; all four worker labels in role order, although they are created in another order; helpers of the lead and of a worker, by title and oldest first; an archived helper loses its pill; each pill's `data-session-id` equal to its thread's session id; one selected pill; no other text in the row, so no stage; the row's place right above the message box.
- The running spinner on a worker's pill in `--status-running`, its end, and the lead pill's "none" mark.
- The vendor mark on worker and helper pills, following each thread's provider (OpenAI and generic), with the vendored logo path, and no mark on "Lead".
- The rolled-up spinner: `runningSource` in the status logic; on the real sidebar, the attribute, the class, the muted colour against the normal colour, and at least 3:1 contrast in every theme preset in Light and Dark; the unchanged size and motion of lead and worker spinners.
- A workflow's subtask lead in the model and the contract: nested under the workflow thread, its worker hidden, and its own pill list (Lead, Implementer), separate from the workflow thread's.
- Switching with a pill: the selected thread, the transcript, the topbar title, the read-only box, the selected pill and the lead's row as the active sidebar row.
- The read-only box for a worker and a helper: the exact notice, disabled model and effort chips, the context meter and "Chat with Lead"; no editable text input of any kind in the message area (no `textarea`, no `input`, no `[contenteditable="true"]`), no send, stop or attach button, and no enabled button other than "Chat with Lead" and the context meter. "Chat with Lead" returns to the lead's editable message box, which also covers TASK-228 criterion #7 for a task lead.
- Threads outside a task, in a project without OpenSpec and as a Local thread in an OpenSpec project: no pill row, no read-only box, an editable message box, a message that gets a reply, and a child nested in the sidebar.
- The sidebar, checked first in Workspace grouping (set explicitly) and then in time grouping: no row for a live, pinned or archived task member, an empty or absent Pinned section, and no expand control on the lead.
- The lead's roll-up from hidden members in the sidebar model: run, question, turn-slot wait, a pinned member's run, and no roll-up from an archived member.
- No "Rename thread" in the Thread actions menu for a worker; the lead keeps it.
- A worker's question card: the pill's "waiting" mark, the card above the read-only box, answering by an option, the card and mark gone after, and the box still read-only.
- The task summary card of a worker selected by its pill.
- Leads nested under a workflow thread keep their nesting: the existing `epic-workflow` scenario "leads start in their own worktrees and nest under the workflow" checks this, and it still runs.

They leave out:

- The look: pill shape, outline, colours, spacing, the spinner and dot styles, the helper title cut and its `title` tooltip, light and dark themes, and the read-only box layout.
- Pill marks other than "running" and "none" ("waiting", "failed", "slot" and the rest) in the real app. They come from the same `threadIndicator` the sidebar uses.
- The contract's edge cases (Decision 2): link cycles, a session missing from `workspaces`, a missing lead session giving an empty list, a selected archived member keeping its pill, two unarchived workers with the same role, and an archived lead.
- Role edge cases (Decision 3): a bad brief or a "lead" brief giving a helper pill, and children saved before this change.
- A workflow subtask lead's pill row drawn in the real app (the model and contract are checked; the component is the one scenario 1 checks).
- The Claude mark on pills (the mapping and the logos are checked by `sidebar-model-mark`).
- The muted spinner on a task lead or a workflow thread in the real app. `runningSource` and the CSS class are the same for every row.
- Cmd-K and Cmd-number selection of task members, and the phone projection and remote `needs_you` with task members (Decision 4).
- That the MCP and action-error notices are absent from the read-only box.
- Re-render scope and performance of the pill row.
- Any path other than the message box that sends a user message to a worker (TASK-228.2).
- The rename keyboard shortcut and other rename entry points for a worker. Only the Thread actions menu is checked.
- A worker's text or editor questions (only a select question is checked), and a helper's question card.

These are accepted risks.
