# Design

## Context

See proposal.md - Why. The lifecycle plugin (`plugins/lifecycle/extensions/lifecycle.ts`) decides a thread's role in its `input` handler with `nextAssignment` (`src/assign.ts`). Since commit 1420973d the decision reads the thread's first saved user message (`firstUserText`) instead of the incoming text. That decision runs only while the thread has no saved role. The role is saved as a `lifecycle-role` session entry and restored in `session_start`. The plugin runs per session and cannot see pi-gui's parent/child links. It can see the session id (`ctx.sessionManager.getSessionId()`), the session's saved entries, and files in `.pi/task/`. `create_child_thread` calls are checked in `tool_call` by `createDecision` (`src/workers.ts`), which today returns `ignore` for a prompt with no brief.

## Goals / Non-Goals

**Goals:**

- At most one lead per task worktree for the task's whole life, enforced in the plugin.
- Repair threads already wrongly saved as lead when their first message was a brief.
- Close the path where a parent starts an unbriefed child in a task.

**Non-Goals:**

- No way to take over or release the lead (decided with the user: the lead is fixed for the task's life).
- No change to threads outside task worktrees, or to the primary checkout.
- A corrected thread is not added to `.pi/task/workers.json`. The worker record stays written only by `create_child_thread` results.

## Decisions

1. **Lead record in its own file, `.pi/task/lead.json` (`{ "sessionId": "...", "claimedAt": "<ISO time>" }`), in a new `src/lead.ts` with `readLead`/`claimLead`.** Alternative: a `lead` field in `state.json`. Rejected: `readState` keeps only known fields, and writers such as `writeState(root, { stage: "discuss" })` and `{ ...readState(root), ... }` rebuild the object, so a lead field would be dropped silently and a second thread could claim the lead. A separate file follows the `workers.json` pattern: kept out of git with `keepOutOfGit`, protected by the edit guard, unreadable counts as absent.

2. **Claim with an exclusive create.** `claimLead` writes with the `wx` flag. If the file already exists, it reads the record back and returns the holder. Two threads that try to claim at the same moment get one winner. The loser sees the other session id and is blocked. A thread whose own session id is already recorded keeps the lead without writing.

3. **One decision point, in the `input` handler, in this order:**
   1. If the saved role is lead and the first saved message is a valid brief, apply that brief as for a fresh brief: set the role table model and effort, set the title, save the role entry. This corrects the TASK-142 kind of thread before it can claim anything.
   2. If the thread has no role yet, decide it with `nextAssignment` as today.
   3. If the resulting role is lead (fresh or restored), call `claimLead`. If another session holds the record, save `{ kind: "blocked", error }`. The error names the recorded session id and says the task keeps one lead for its whole life.
   
   Worker roles and blocked threads skip step 3. The check runs on every message, not only the first. A restored lead can then be refused even if a different thread claimed the record while it was idle. The cost is one small file read per message.

4. **Blocked-thread prompt wording.** The `before_agent_start` section for a blocked thread becomes `# Role problem`. It keeps the error and "Do no task work". It then says: report the problem to the thread that started you with `send_message_to_thread` if one did, otherwise tell the user, then stop. The old wording assumed a parent, which a thread the user opened does not have. `set_stage` already refuses any thread whose role is not lead, so a blocked thread cannot change the stage.

5. **Unbriefed `create_child_thread` in a task is blocked.** `createDecision` returns `block` instead of `ignore` when the prompt has no brief. The reason says: "In a task, every child thread is a worker. Start the prompt with `Role: <implementer|reviewer|babysitter> | Effort: <low|medium|high|xhigh> | Task: <task name>`." The check is reached only when `place.active`, so threads outside a task worktree are unchanged.

## Risks / Trade-offs

- [A fork or a re-created session of the real lead gets a new session id and is blocked] -> Accepted with the user's decision that the lead is fixed. The block message names the lead's session id, so the user knows which thread to continue in.
- [Existing tasks have no record: if two genuine user-started leads exist in one worktree, the first to receive a message wins] -> Rare. Correction (decision 3.1) runs first, so wrongly promoted children never claim.
- [A thread blocked as a second lead saves a blocked entry; a later valid brief to it would still be read from its first message, not the new one] -> Unchanged behaviour of 1420973d, out of scope (TASK-166 tracks that handler).
- [Breaking: a lead that used plain `create_child_thread` prompts inside a task now gets a refusal] -> The lead prompt already requires briefs. The refusal text gives the exact header to use.

## Migration Plan

No data migration. On first use in an existing task worktree, the first lead to receive a message writes `lead.json`. Rollback is reverting the plugin. A leftover `lead.json` is ignored by older versions.
