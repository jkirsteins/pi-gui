## Context

In a task worktree, `createDecision` in `plugins/lifecycle/src/workers.ts` blocks every `create_child_thread` call without a brief header. The `tool_call` hook in `plugins/lifecycle/extensions/lifecycle.ts` applies that decision. A child that has no brief gets the assignment `blocked` in `assignRole`. It is told to report a "Brief problem" and stop.

The real guard against a second lead is in `assignRole`: a thread with the `pi-gui-parent-session` flag never becomes the lead. This change keeps that guard and turns the unbriefed child into a read-only helper.

## Goals / Non-Goals

**Goals:**

- Every thread of a task, except a helper, can start any number of helper threads.
- A helper can read and report, and cannot change the task.
- Briefed workers keep every current rule.

**Non-Goals:**

- Choosing a model for helpers. A helper keeps the model the app gives new threads.
- Helpers that may edit.
- Blocking file writes that a helper makes through bash.

## Decisions

### A helper is a new assignment kind, not a role

`Assignment` in `src/assign.ts` gets a fourth kind, `{ kind: "helper" }`. "helper" is not added to `ROLES`.

- Adding it to `ROLES` would make `Role: helper` a valid brief header, and would need a `roles.json` entry and a model. The user ruled out both.
- Every lead-only check already tests `assignment.kind === "role" && assignment.role === "lead"`. A new kind fails all of them with no further change. This covers `set_stage`, `amend_contract`, `switch_task_kind`, the merge card, the archive offer and the lead's session name.
- `nextAssignment` returns a helper assignment unchanged, like a role. So a later brief or plain message never turns a helper into a lead or a worker.
- `toAssignment` reads a saved `{ kind: "helper" }`, so a helper stays a helper after a restart.

### Where a child becomes a helper

In `assignRole`, a child (`pi-gui-parent-session` is set) whose first message has no brief now becomes a helper instead of `blocked`. A child whose first message is a lead brief stays `blocked`, as today. A child whose first message has an unreadable brief stays `blocked`, as today. The parent's `create_child_thread` refuses both before the child exists, so these cases only happen for threads started some other way.

### createDecision returns a helper decision

`CreateDecision` gets a third kind, `{ kind: "helper" }`, for a prompt without a brief header. The hook neither reserves a role nor records anything for it. The brief rules (bad header, effort without reason, lead, one thread per role, parallel reservations) run exactly as before.

### Helper guards in the existing hooks

- `create_child_thread`: the hook refuses every call from a helper before `createDecision` runs.
- `edit` and `write`: `editAllowed` in `src/guard.ts` takes `role?: Role | "helper"`. For a helper it returns true only for a path outside the worktree. The refusal reason is helper-specific. Without it, the reason would fall through to the generic "Stage is build" text, which the spike showed.
- `ask_user`: `mayAskUser` in `src/ask.ts` returns false for a helper. Today an unbriefed child is `blocked` and may not ask either, so this keeps today's behaviour. The helper reports to its parent instead.
- Notifications: unchanged. `notificationDecision` mutes only worker roles. A helper, like today's unbriefed child, is not muted. A finished run sends no notification anyway, and a helper cannot open a question card.

### Prompts

- New `plugins/lifecycle/prompts/helper.md`, added after `always.md` for a helper's turns. A helper gets no "Brief problem" section and no role prompt.
- The helper reports through its final reply. pi-gui already delivers a child's final reply to its parent (`child-completion-notice`). So the helper needs no parent id.
- `always.md` rule 4 lists who edits what. It would be false for helpers, so it gets one sentence: "A helper thread edits nothing in this worktree." A new rule 10 points to helper threads and forbids other agent CLIs through bash.
- No role prompt says that every child in a task must be a worker. `grep -n -i "child" plugins/lifecycle/prompts/*.md` finds only `lead.md` lines about starting the designer and the implementer once, which stay true. So no role prompt changes.

## Spikes

1. **The child sees the parent flag and runs in the parent's worktree.** `apps/desktop/electron/orchestration/app-store-orchestration.ts` (~line 324) creates the child with `parentFlag(input.parentSessionId, ...)` in the parent's workspace. `flagsForOpening` in `child-parent-flag.ts` sets the flag again when a child is reopened. The existing spec `child-thread-identity` covers both with tests. Result: a helper always has the flag and the same worktree root.
2. **Lead-only tools refuse a non-lead.** `set_stage`, `amend_contract` and `switch_task_kind` in `lifecycle.ts` (lines ~1295, ~1443, ~1510) all return "Only the task lead ..." unless `assignment` is the lead role. The current test "a child thread saved as lead without a brief is blocked and cannot change the stage" passes. Result: no new check is needed; the change adds a test for a helper.
3. **End-to-end spike.** I copied `plugins/lifecycle` to `/tmp/helper-spike-365/`, made the edits described above, and ran a node test with a fake pi (parent flag set, stage build). Results:
   - A plain first message saved `{"kind":"helper"}`, with 0 model changes.
   - `edit` on `src/a.ts` in the worktree was blocked. The reason was the generic "Stage is build" text, so the change adds a helper-specific reason.
   - `write` to a file in the temp folder outside the worktree was allowed.
   - `create_child_thread` from the helper was blocked.
   - `set_stage`, `amend_contract` and `switch_task_kind` each returned "Only the task lead ...", and the stage stayed build.
   - A later `Role: implementer ...` message saved nothing new and set no model.
   - The helper system prompt held `helper.md` and no "Brief problem".
   - A reloaded session with the saved helper entry saved nothing new.
   - The lead's plain `create_child_thread` was allowed, and no `workers.json` was written.
4. **Baseline tests.** `node --test` on `lifecycle-role-recovery`, `lifecycle-workers`, `guard`, `role-guard`, `ask` and `notifications` passed (60 tests). `prompts.test.ts` fails to load in this worktree because `marked` is not installed (no `node_modules`). `pnpm install` in the worktree fixes this; the tasks start with it.
5. **Header parsing of the negative cases.** `Role: implementer Task: demo` matches `^Role:` but not the header pattern, so `parseBrief` returns "Brief header not understood". The implementer default effort in `roles.json` is medium, so `Effort: high` without `Reason:` is refused.

## Risks / Trade-offs

- A helper can still write files through bash. The user accepted this: the guards cover `edit` and `write` only, like the other roles.
- Old sessions saved as `blocked` (unbriefed children from before this change) stay blocked. They are short-lived, and a new helper can be started instead.

## Review scope

- The review checks only whether each scenario in this change is met, and whether its `Verified by` check actually proves it.
- Anything else is a NOTE for the backlog, never a blocking finding, and is not fixed in this change.

## Size

The change has 15 scenarios. Three are carried over unchanged from the requirements this change replaces, so they are not lost: "A child saved as lead takes the role from its first brief", "A thread without a parent leads as before" and "Outside a task worktree". So 12 scenarios are new or changed.

Keep it as one change. The parts do not ship safely alone. Dropping the create block without the helper assignment and guards would let an unbriefed child edit anything from build onwards. The helper guards alone change nothing, because no helper can be started while the block stands. Each part is a few lines in the same files.
