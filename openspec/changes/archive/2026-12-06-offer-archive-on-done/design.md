# Design

## Context

- The app only knows a thread's stage from its title; the lifecycle plugin owns task state (`.pi/task/state.json`) and roles. So the plugin decides when to offer and raises the card, and the app performs the archive.
- An agent-requested archive (`archiveSessionIfIdle`) refuses a thread that is running or has an open dialog, so the lead cannot archive itself from a tool. The user-level archive (`archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts`) has no such guard and already archives all descendants (`archive-family.ts`) and selects the New thread screen when the archived family was on screen.
- Window selection is per window: the sidebar's Archive runs inside `windowOwner.runStateAction(window, ...)` (`register-desktop-ipc.ts`), which applies the resulting selection to that window.

## Spike results (run on a throwaway copy of this branch, real Electron app, scripted provider)

1. A `ctx.ui.confirm` started from an `agent_settled` handler **without awaiting it** shows as a question card, the thread is `idle`, the send button reads "Send message" and the row shows the waiting mark. **Awaiting** it in the handler keeps the thread `running` with "Stop run". So the plugin must not await the card in the handler.
2. `pi.events.emit("pi-gui:archive-task", { sessionId })` from a project extension reaches a listener registered with `pi.events.on` in the app's built-in orchestration extension. With two threads each holding a card, answering in one archived only that one when the listener compared the session id; the other kept its card.
3. The real lifecycle plugin, loaded in a task worktree (git worktree of a repo with `openspec/config.yaml`, state `{ stage: "done" }`) through a project extension that re-exports `plugins/lifecycle/extensions/lifecycle.ts`, raised the card for a user-started (lead) thread after a scripted reply. Archive archived the lead and a child started with `create_child_thread`, with 0 open questions afterwards. Keep wrote the mark to `state.json`.
4. Calling `store.archiveSession` directly from the main process archived the threads but left the window on the archived lead (`activeView: "threads"`). Wrapping it in `windowOwner.runStateAction(windowOwner.active(), ...)` gave `activeView: "new-thread"`.
5. Archiving a thread (user archive) while its card is open archives it but leaves `pendingDialogs: 1` for it in app state; the card would come back on unarchive. Stop already closes questions with `cancelPendingDialogsForSession(ref, { questions: true })`.

## Goals / Non-Goals

**Goals:** one decision at Done that closes the whole task; no instruction-driven archive question; no stuck run or pending card.

**Non-Goals:** see proposal (TASK-110 selection behind New thread, babysitter schedules, worktree cleanup).

## Decisions

- **Raise from `agent_settled`, fire and forget.** Only when not `aborted`, `ctx.hasUI`, the thread is a lead (`assignment.kind === "role" && role === "lead"`) in an active place, state stage is `done`, the task is not kept open, and no card from this plugin instance is open (in-memory flag). The decision is a pure function in `plugins/lifecycle/src/` so it can be unit-tested (`plugins/lifecycle/test/archive-offer.test.ts`). Alternative rejected: `agent_end` / `agent_before_settle` (not final; awaiting there keeps the run going, see spike 1).
- **`ctx.ui.select` with "Archive task" / "Keep open".** A select gives clear button labels and a Dismiss, which maps to "not now". No signal is passed; the card is closed by Dismiss, by the user archiving the thread, or by the app on quit.
- **Keep is stored in task state** as a new optional field (for example `archiveOffer: "kept"`) written with `writeState`, re-reading the state first so a concurrent `set_stage` write is not lost. Only the explicit "Keep open" writes it; `undefined` (dismissed or closed) writes nothing, so quitting the app with the card open does not count as Keep.
- **Channel: `pi.events` event `pi-gui:archive-task` with `{ sessionId }`.** The built-in `pi-gui-thread-orchestration` extension (`createOrchestrationRuntimeExtension`) remembers its own context at `session_start`, listens on `pi.events`, and ignores events whose `sessionId` is not its own. It calls a new `archiveTask(ctx)` on `OrchestrationRuntimeBridge`. Alternatives rejected: a new tool (the lead is mid-turn and would need the user to answer first anyway); listening in `desktop-extension-bridge.ts` (works too, but the orchestration bridge already resolves the session ref and reaches the store).
- **`archiveTask` in `main.ts`** resolves the session ref with `sessionRefFromExtensionContext(ctx)` and runs `store.archiveSession(ref)` inside `windowOwner.runStateAction(window, ...)`, where `window` is the window whose selected thread is the lead if there is one, else the active window (spike 4).
- **Close questions on archive.** `archiveSession` cancels pending questions (`cancelPendingDialogsForSession(ref, { questions: true })`) for every thread it archives. This also covers the sidebar case of spike 5.
- **Lead prompt.** `plugins/lifecycle/prompts/lead.md` Done section becomes: tell the user in a few lines what was merged; the app offers to archive the task when the turn ends; do not ask about archiving and do not call `archive_child_threads`.
- **End-to-end test setup** (`apps/desktop/tests/core/archive-finished-task.spec.ts`), as in the spike: `makeGitWorkspace` + `openspec/config.yaml` committed + `git worktree add`; `.pi/task/state.json` with stage `done`; a project extension with a scripted provider (as in `extension-continuation.spec.ts`) and one re-exporting the repo's `plugins/lifecycle/extensions/lifecycle.ts` by absolute path; choose "Local" on the New thread screen; the worker is started with `runOrchestrationRuntimeTool(... "create_child_thread" ...)`.

## Risks / Trade-offs

- [Any extension in a thread can emit the event and archive that thread without asking] -> Archive is reversible (Unarchive), and the event can only target the emitting thread.
- [In-memory "card open" flag is lost on reload] -> After a reload the old card is gone too; the next settled run offers again.
- [After archiving a family, the app may select another open thread behind the New thread screen] -> Existing bug TASK-110, same as the sidebar path; fixed separately.
