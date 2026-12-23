## Context

The change `worker-pills` (PR #188, merged into `jk`, not archived yet) made a plain task's workers and helpers read-only. `ComposerPanel` in `apps/desktop/src/features/conversation/composer-panel.tsx` decides this inline: `readOnly` is true when the worktree was removed, or when `taskThreads` is set and the selected thread is not the "lead" entry. The button is always "Chat with Lead".

An epic workflow starts one lead per subtask. Leads are top-level threads: the workflow runner makes no child link from the workflow thread to a lead (`apps/desktop/contracts/thread-groups.ts` line 207 only nests them in the sidebar view). `workflowLeadOf` in `apps/desktop/contracts/workflow-cards.ts` finds the workflow node that a thread leads, whatever the node's status. Today a subtask lead is a task lead, so its message box works, and its workers show "Chat with Lead".

## Goals / Non-Goals

Goals:

- A subtask lead and its workers and helpers are read-only and point to the workflow thread.
- One shared, pure function holds the rule, so the phone (TASK-360.48) can reuse it.

Non-Goals:

- Refusing user messages in the main process or over IPC (TASK-228.2).
- Any phone, iOS or remote API change (TASK-360.48).
- Plain-thread pills and sidebar changes (TASK-228.3).
- Hiding "Rename thread" for a subtask lead. The menu keeps today's `taskMember` flag.

## Decisions

### 1. The shared rule: `readOnlyEntryOf`

In `apps/desktop/contracts/task-threads.ts`:

```ts
export interface ReadOnlyEntry {
  readonly kind: "workflow" | "lead";
  /** The thread the user chats with instead. */
  readonly thread: SessionRef;
}

/** The thread at the top of `ref`'s child links: `ref` itself when it has no parent. */
export function topThreadOf(
  links: DesktopAppState["childThreadLinks"],
  ref: SessionRef,
): SessionRef;

export function readOnlyEntryOf(
  input: Pick<DesktopAppState, "workspaces" | "childThreadLinks" | "workflows">,
  ref: SessionRef,
): ReadOnlyEntry | undefined;
```

- `topThreadOf` is the parent walk that `taskLeadOf` does today, moved out unchanged: follow child links upwards, stop at a thread with no parent or at a cycle. `taskLeadOf` keeps its task-workspace check and then returns `topThreadOf(input.childThreadLinks, ref)`.
- `readOnlyEntryOf` rules, in order:
  1. `const match = workflowLeadOf(input.workflows, topThreadOf(input.childThreadLinks, ref))`. If `match` is set, return `{ kind: "workflow", thread: { workspaceId: match.workflow.workspaceId, sessionId: match.workflow.sessionId } }`. This needs no task-workspace check: a thread belongs to a workflow subtask exactly when its top thread leads a workflow node.
  2. `const lead = taskLeadOf(input, ref)`. If `lead` is set, differs from `ref`, and its session exists in `input.workspaces`, return `{ kind: "lead", thread: lead }`. This is the same set of threads that `ComposerPanel` makes read-only today (`taskThreadsOf` returns an empty list when the lead's session is missing, and `useTaskThreads` turns that into undefined).
  3. Otherwise return undefined.
- `task-threads.ts` imports `workflowLeadOf` from `./workflow-cards`. `workflow-cards.ts` does not import `task-threads.ts`, so there is no cycle. `SessionRef` and `ThreadRef` have the same shape.
- The workflow thread itself is never the lead of a node, so rule 1 never matches it. A workflow thread that is also a worktree task lead is not a worker, so rule 2 does not match it either.

### 2. The composer reads the rule

- In `apps/desktop/src/app/use-task-threads.ts`, add a memo `readOnlyEntry = snapshot && selectedWorkspace && selectedSession ? readOnlyEntryOf(snapshot, { workspaceId: selectedWorkspace.id, sessionId: selectedSession.id }) : undefined`, and return it in the `composer` props next to `taskThreads`.
- In `ComposerPanel`, add the prop `readOnlyEntry?: ReadOnlyEntry`. Replace the inline check with `const readOnly = worktreeRemoved || readOnlyEntry !== undefined;`.
- Notice text, in this order: worktree removed -> today's text; `readOnlyEntry.kind === "workflow"` -> `WORKFLOW_READ_ONLY_NOTICE`; else today's "Subagents are read-only. The Lead Agent coordinates with them as necessary.".
- `const WORKFLOW_READ_ONLY_NOTICE = "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";` in `composer-panel.tsx`.
- Button: none when the worktree was removed (as today). Otherwise one button, labelled "Chat with Workflow" for kind "workflow" and "Chat with Lead" for kind "lead", whose click calls `onSelectThread?.(readOnlyEntry.thread)`. The old `taskThreads![0]!` target goes away.
- Nothing else in the read-only box changes: the disabled `ModelSelector`, the `ContextMeter`, and the question card of a worker stay as today. `TaskPills` stays as today.
- `taskMember` in `useTaskThreads` stays. It drives the thread menu, not the composer.

### 3. Tests

- Unit: add "each kind of thread gets its read-only entry" to `apps/desktop/tests/unit/thread-groups.spec.ts`, next to "a workflow's subtask lead nests under the workflow and has its own pills". Reuse that file's `state`, `workspace`, `session` and `link` helpers.
- Electron: add "a subtask lead and its worker are read-only, and chat with workflow returns" to `apps/desktop/tests/core/epic-workflow.spec.ts`. Use `setup()`, `approveWorkflow`, `leadOf(state, "TASK-1.2")`, `expandWorkflow`, and `createChild(s.harness, lead, "Role: implementer | Effort: low | Task: Second")` from `apps/desktop/tests/helpers/stop-work-rig.ts`, then poll `childThreadLinks` for the link as `child()` in `apps/desktop/tests/core/task-pills.spec.ts` does. Select the lead by clicking its sidebar row, and the worker by clicking its "Implementer" tab in the "Task threads" tablist. Copy the read-only checks of `expectReadOnly` in `task-pills.spec.ts`, with "Chat with Workflow" in place of "Chat with Lead".
- Change "a lead thread shows no card and no waiting mark" in `epic-workflow.spec.ts`: delete the `composer.fill("Just looking.")`, `composer.press("Enter")` and the poll for "Just looking." in the transcript. Keep everything else.
- Regression: the existing `task-pills.spec.ts` tests "a worker and a helper are read-only, and chat with lead returns" and "a plain thread and its child" prove that a task outside a workflow, its lead and a plain thread behave as before. They do not change.

## What the phone needs

TASK-360.48 makes subtask leads and their workers read-only on the phone. It needs exactly this rule, so it must call `readOnlyEntryOf` and not copy it.

- Function: `readOnlyEntryOf(input, ref)` from `apps/desktop/contracts/task-threads.ts`.
- Inputs: `DesktopAppState`'s `workspaces`, `childThreadLinks` and `workflows` (the main process has the full state, so `projectThreads` can pass `state`), and the thread's `{ workspaceId, sessionId }`.
- Output: `{ kind: "workflow" | "lead", thread: SessionRef }` or undefined. Undefined means the thread is writable.
- What the remote projection would expose: in `projectThreads` in `apps/desktop/electron/remote/phone-projection.ts`, each `ThreadSummary` would carry the workflow thread's key (`sessionKey(entry.thread)`) when `kind` is "workflow". Today `workflow_thread` is set only for a lead, from its sidebar parent, in `workflowFields`. The phone task would set it from `readOnlyEntryOf` for the lead and for each worker and helper, and treat a thread with `workflow_thread` as read-only with Chat with Workflow. `task_lead` stays as it is for kind "lead". The protocol field and the Rust and iOS sides belong to TASK-360.48.

## Spikes and assumptions

- Spike (run 2026-12-21, outside the worktree in `/tmp/spike-228-1`, bundled with esbuild from the primary checkout): a state with workflow W, lead L in an OpenSpec worktree, implementer I, helper H and a helper HH of I. For L, I, H and HH, `taskLeadOf` returned L, and `workflowLeadOf(workflows, L)` returned W. `taskThreadsOf` gave the pills "Lead, Implementer, H, HH" for each. For W, `taskLeadOf` and `workflowLeadOf` returned undefined. Result: walking to the top thread and asking `workflowLeadOf` identifies every member of a subtask, and never the workflow thread.
- Checked in code: the workflow runner creates no child link to a lead (no `childThreadLinks` write under `apps/desktop/electron/workflows/`), so the top thread of a worker is its lead, not the workflow thread.
- Checked in code: the `runOrchestrationRuntimeTool` test hook that `createChild` uses is installed in every test-mode launch (`apps/desktop/electron/main.ts` line 1559), so the epic-workflow rig can start a worker under a lead.
- Checked in code: the epic-workflow rig commits `openspec/config.yaml` to the project, so a lead's worktree has `usesOpenSpec: true` and the lead shows its pill row.
- Checked in tests: only "a lead thread shows no card and no waiting mark" types into a workflow lead's composer. `thread-pause.spec.ts` names workflows only in a sidebar helper and creates none.

## Risks / Trade-offs

- The main process still accepts a user message to a read-only thread through other paths (for example an IPC call). TASK-228.2 closes that. Here only the UI has no way to send.
- The `task-thread-pills` requirement "Workers and helpers are read-only" lives in the unarchived change `worker-pills`. Its text says every non-lead task thread shows Chat with Lead. This change's requirement says it takes precedence for workflow subtasks. When `worker-pills` is archived, that sentence should say "outside an epic workflow".

## Size

Three scenarios. No size concern.

## Review bar

The checks prove:

- the rule's result for a subtask lead, its worker, its helper and a helper's helper, a workflow thread, a task lead outside a workflow, its worker, a plain thread and its child (unit);
- on the real Electron surface, for a subtask lead and one of its workers: the read-only box, its exact notice, the disabled model chip, the context meter, the Chat with Workflow button, the absence of every input and send control and of Chat with Lead, and that the button opens the workflow thread with a working message box;
- that the lead's cards stay open after the lead is opened and left.

The existing `task-pills` checks keep proving that a task outside a workflow and a plain thread are unchanged.

The checks leave out, as accepted risk:

- a helper of a subtask lead on the real surface (the rule covers it in the unit test, and the composer has one path for both);
- styling and layout of the read-only box (unchanged from `worker-pills`);
- user messages that reach a read-only thread without the composer (TASK-228.2);
- the phone (TASK-360.48).
