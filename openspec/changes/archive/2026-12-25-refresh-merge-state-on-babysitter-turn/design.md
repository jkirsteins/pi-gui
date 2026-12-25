## Context

`refreshMergeReady` (`plugins/lifecycle/src/merge-ready.ts`) runs `gh pr view` and stores `mergeReady` and `ciPending` in the task's `state.json`. It reads the state again after `gh` and drops the result when the task left monitor meanwhile. Its only caller is the lead's `agent_settled` handler in `plugins/lifecycle/extensions/lifecycle.ts`. That handler also renames the lead and offers the merge card (`offerMerge`), or for an epic workflow lead sends `merge-approved`.

The PR Babysitter is a child thread of the lead in the same worktree. It wakes on a scheduled task in its own thread. Its turns do not touch the lead's state or title.

A thread can rename only its own session (`pi.setSessionName`). Each session has its own extension event bus (`createDesktopExtensionBridge` creates one bus per session). So the babysitter's plugin instance cannot reach the lead's plugin instance directly.

## Goals / Non-Goals

Goals:
- A babysitter turn end in monitor refreshes the lead's stored state, title and merge card, with no model turn in the lead.

Non-goals:
- A timer in the lead (the user chose the babysitter turn end).
- Changing the CI rule, the ready rule, or how the desktop and the phone draw the marks.
- Not blocking the lead's own turn end on `gh`, and logging each result (TASK-201 items that stay open).

## Decisions

### 1. The lead refreshes itself, on a command the app runs for the babysitter

Flow:

```mermaid
sequenceDiagram
  participant B as Babysitter plugin
  participant O as Orchestration extension (babysitter)
  participant M as Main (app store)
  participant L as Lead plugin
  B->>O: bus event pi-gui:parent-command { sessionId, command }
  O->>M: bridge.runParentCommand(ctx, command)
  M->>M: parent of the babysitter (orchestration child link)
  M->>L: runExtensionCommand(lead, "/lifecycle-merge-check")
  L->>L: refreshMergeReady, rename, merge card
```

- The babysitter's `agent_settled`: when the place is active, the role is `babysitter` and the stage is `monitor`, emit `pi-gui:parent-command` with `{ sessionId, command: "/lifecycle-merge-check" }`.
- The orchestration runtime extension handles the event only for its own session, like `pi-gui:archive-task`. It calls a new bridge method `runParentCommand(ctx, command)`.
- Main finds the parent through the orchestration child links (the same data `parentOf` reads) and calls the existing `runExtensionCommand(parentRef, command)`. That path opens the session when its transcript is not loaded (`ensureSessionReady`) and sends with `extensionCommandOnly: true`, so it refuses any text that is not an extension command. A thread with no parent runs nothing.
- The lead's plugin registers `lifecycle-merge-check`. Its handler returns at once unless `ctx.isIdle()`. Otherwise it calls the same function as the lead's monitor turn end.

Why this and not the alternatives:
- A file watch in the lead's plugin fails when the lead's session is not loaded. After an app restart only the babysitter's session opens for its wake-up. The command path opens the lead.
- A rename from main (`renameSession`) would leave the merge card undone, because only the lead's plugin can raise it. It would also be a second writer of the lead's name next to `nameLead` and the turn-end rename. With the command, every rename stays in the lead's own plugin instance, from the same stored state, so nothing fights.
- The event is generic (`parent-command`, any extension command) so the app does not hard-code a lifecycle command name. It can only run extension commands, in the sender's own parent.

### 2. One shared monitor function in the lead

The body of the lead's monitor `agent_settled` handler moves into `settleMonitor(ctx)`. The turn end and the command both call it. So the race handling (`refreshMergeReady` drops a result when the task left monitor), the `runs` check, the `autoMergeSent` clean-up, the workflow `merge-approved` path and the one-card rule (`mergeCard`) stay the same for both callers.

Two refreshes can overlap: the lead's own settle and a command that arrives during its `gh` call. Both read the latest state after their `await` and write synchronously. `offerMerge` sets `mergeCard` synchronously, so the second sees it and opens no second card. `autoMergeSent` guards a second `merge-approved` the same way.

### 3. A busy lead ignores the command

While the lead runs, its own turn end refreshes. A card raised in the middle of a run would not be closed by `agent_start`, and a Merge answer would send a message into a running turn. So the handler does nothing unless `ctx.isIdle()`.

### 4. The command is visible

pi has no hidden commands. `lifecycle-merge-check` shows in the lead's slash menu with the description "Re-check the task's pull request: CI and Ready marks and the merge card." Typing it does the same as a babysitter turn end. This is harmless.

## Spikes

1. Extension command on an idle session, with the installed pi SDK (`/tmp/spike-cmd/spike.mjs`, `createAgentSession` with an in-memory session and an inline extension that registers a command and calls `pi.setSessionName` in the handler). Result: `session.prompt("/lifecycle-refresh")` ran the handler with `ctx.isIdle()` true, fired no `agent_start` and no `agent_settled`, and renamed the session. The only new entry was `session_info` (the rename). So the command starts no model turn.
2. Command context UI. In pi's `runner.js`, `createCommandContext()` copies the property descriptors of `createContext()`, the same context `agent_settled` gets. So `ctx.ui.select` and `hasUI` behave the same as at turn end, and the card stays after the handler returns, as it does after `agent_settled` returns.
3. Session loading. `PiSdkSessionSupervisor.ensureRecord` reopens a closed session on demand. `sendExtensionCommand` in `app-store-composer.ts` calls `ensureSessionReady` first. A session can be closed (worktree or workspace removal, a lost lease, a runtime process that stops, app quit). Whatever closed it, and after a restart, the command path opens it again. A file watch in the lead would miss these cases.
4. Child completion notices. `child-completion-notice` wakes the parent after a run the parent started in the child, but not after a scheduled-task run. So the real babysitter wake-up does not wake the lead, and the end-to-end test must fire the wake-up, not rely on the first brief run.
5. Per-session bus. `createDesktopExtensionBridge` creates one event bus per session. So a bus event from the babysitter never reaches the lead's plugin; it has to go through main.

## Review bar

The checks prove:
- the wiring end to end on the real Electron app: a babysitter scheduled-task run in monitor makes the idle lead's title "[Ready] ..." and shows the merge card, with no model request for the lead;
- the command's logic in the lead's plugin: `[CI]` and `[Merge]` names and the stored `ciPending` and `mergeReady`, the workflow lead's `merge-approved` path, the race drop, and the busy-lead guard.

They leave out (accepted risk):
- the opening of an unloaded lead session after an app restart (covered by the existing `ensureSessionReady` path, not by a new test);
- the event in stages other than monitor, and threads with no parent (both are no-ops in code);
- how the sidebar and the phone draw the marks (other tasks own that);
- the lead's own turn-end path, which keeps its existing tests.

## Risks / Trade-offs

- Each babysitter turn end in monitor runs `gh pr view` once more, in the lead. At one wake-up per 10 minutes this is cheap.
- A user typing `/lifecycle-merge-check` gets a refresh. No harm.
- Adding `pi.registerCommand` to the plugin means every fake `pi` in the plugin tests needs a no-op `registerCommand`.
