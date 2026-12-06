# Design

## Context

See proposal.md - Why. The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) runs inside each session. It decides a thread's role in its `input` handler with `nextAssignment` (`src/assign.ts`), from the first saved user message (`firstUserText`, since commit 1420973d), and only while the thread has no saved role. The role is saved as a `lifecycle-role` session entry and restored in `session_start`. The plugin cannot see pi-gui's parent links. pi-gui keeps them in `orchestrationChildren` (`parentSessionId`, `childSessionId`), restored from `ui-state.json` in the same load as the per-session extension flags. pi-gui already passes extension flags into new sessions (`createSession` options `extensionFlagValues`) and reopened ones (`extensionFlagValuesForSession`). pi applies a flag value only if a loaded extension registered that flag. An unregistered one is reported as an "Unknown option" error. An extension reads the value with `pi.getFlag`, but only for a flag it registered itself.

## Goals / Non-Goals

**Goals:**

- A thread pi-gui started for a parent is never a lead, including children created before this change and children whose saved role is already lead.
- A parent cannot start an unbriefed child inside a task.

**Non-Goals:**

- Threads without the flag keep today's behaviour, including pi run outside pi-gui and a second task row the user deliberately starts in an existing task worktree with Local.
- A corrected child is not added to `.pi/task/workers.json`. The worker record stays written only by `create_child_thread` results.
- No change to the blocked-thread prompt. It already tells the thread to report to its parent, which is right for a child.

## Decisions

1. **Carry parentage as an extension flag, not a session entry or header field.** pi's session header `parentSession` already means "forked from", so reusing it would confuse forks with children. Writing a custom entry into the child's session file only covers new children, while the TASK-142 thread already exists. A flag is computed by pi-gui on every open from `orchestrationChildren`, so existing children are covered without touching their files. It uses an existing channel, and the parent's session id costs nothing to include.

2. **One place computes the flag.** A small pure helper in the desktop main process takes the session ref, the orchestration children and whether `pi-gui-lifecycle` is enabled. It returns the extra flag, or nothing. `extensionFlagValuesForSession` merges it over the session's saved flags. Child creation adds it to the `createSession` options. Computed flags are not written into `extensionFlagsBySession`, so a stale link is never persisted.

3. **Pass the flag only while `pi-gui-lifecycle` is enabled.** pi reports an unregistered flag as an "Unknown option" error. The lifecycle built-in is the extension that registers it, so pi-gui checks `isBuiltinExtensionEnabled("pi-gui-lifecycle")`.

4. **Plugin rule, in the `input` handler, before the existing decision.** If `pi.getFlag("pi-gui-parent-session")` is a non-empty string and the assignment is none, or is the role lead, decide from the first saved message with child semantics. A valid brief is applied like a fresh brief (model, effort, title, saved entry). A bad brief blocks with its own error. No brief blocks with "This thread was started by another thread without a valid brief, so it has no role." A worker or blocked child keeps its assignment. Threads without the flag go through the unchanged path. `set_stage` already refuses any thread whose role is not lead.

5. **Unbriefed `create_child_thread` in a task is blocked.** `createDecision` returns `block` instead of `ignore` when the prompt has no brief. The reason says: "In a task, every child thread is a worker. Start the prompt with `Role: <implementer|reviewer|babysitter> | Effort: <low|medium|high|xhigh> | Task: <task name>`." The check runs only when the place is active, so threads outside a task worktree are unchanged.

## Risks / Trade-offs

- [A child opened while `pi-gui-lifecycle` is disabled gets no flag] -> The lifecycle is off then, so nothing can make it a lead.
- [A plugin build without this change sees the flag as unknown, so pi reports "Unknown option"] -> The plugin and pi-gui ship together as a built-in. An older externally installed lifecycle package is the TASK-146 situation, which is already unsupported.
- [Breaking: a lead that started plain children inside a task now gets a refusal] -> The lead prompt already requires briefs, and the refusal gives the exact header.

## Migration Plan

No data migration. Existing children get the flag the next time their session is opened. A child saved as lead is corrected at its next message. Rollback is reverting both parts. A child left blocked stays blocked until it gets a valid brief.
