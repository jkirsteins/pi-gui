# Proposal: push everything when a turn ends

## Why

On 2026-12-07 a lead in discuss stage created TASK-204 and updated TASK-147 with the backlog tools. They committed in the primary checkout (`/Users/janis.kirsteins/Projects/pi-gui`, branch `jk`) and nothing pushed them. The thread ended its turn with `jk` 4 commits ahead of `origin/jk`. The only push check today, `pushedState` in `plugins/lifecycle/src/gates.ts`, runs only inside `set_stage` into pr, review and monitor, and only on the thread's own worktree. Threads in discuss and design, and the primary checkout, are never checked, so work sits on this machine until someone remembers. The user's rule: if there is a commit, the thread may not give back control until it is pushed, whatever the scope (code, backlog, anything), and the plugin enforces it in code. Backlog task TASK-88.

## What Changes

- When a run of any thread of a lifecycle task settles (every role, every stage, also a run the user stopped), the lifecycle plugin itself:
  - in the task worktree: for a thread whose role edits files (designer, implementer, babysitter, or a thread with no role), commits every uncommitted change that git does not ignore; then, for every role, pushes every commit that is not on the remote, setting the upstream on the first push. A lead's or reviewer's turn end commits nothing (user decision), so it never commits another thread's half-done edits;
  - in the primary checkout: pushes every commit of its branch that is not on the remote, backlog or not. It never commits there: uncommitted changes in the primary checkout may be the user's own work.
- The push happens before the thread goes idle (pi's `agent_before_settle` boundary), so a thread does not give back control with work unpushed. A run the user stopped skips that boundary, so the plugin pushes from `agent_settled` instead and starts no new turn.
- The plugin never rebases, force-pushes, resets, merges, pulls or discards anything. It does not push a branch whose pull request is merged or closed (the existing push guard's rule).
- A push or commit that fails is a decision for the user, made through the lead. The plugin keeps the local work, records a hold on that checkout and branch, and tells the task lead: the thread itself when it has no parent (a lead), otherwise its parent through a new app event. The report names the thread, the repository, the branch, the remote and git's output. A lead's own failed push continues its run with the report, and its instructions say to ask the user with `ask_user`. A worker shows the note in its own thread, does not continue, and cannot ask the user. While the hold stands, no thread commits, pushes or reports for that checkout and branch, so nothing is retried and the lead is told once.
- A hold ends only when the lead clears it (user decision after review, 2026-12-07). The plugin never ends a hold by reading the checkout's or the remote's state. A new tool, `clear_push_hold` (checkout, branch, the user's answer), which only the lead may call, removes it after the user has answered and the answer has been carried out. If the user chooses to leave the work local, the lead keeps the hold.
- A standing hold is never silent: the lead's Task state lists every hold of the repository on every turn (checkout, branch, reason, date reported, which task reported it), and the gates into pr, monitor and done, including closing without merging, fail while a hold stands on the task worktree. A hold is not reported again and starts no turn.
- Pushes of one repository are serialized inside the app. A failed push counts as done only when every push destination has the branch at exactly the local tip read after the failure; this check never touches holds. Threads settling at the same time therefore raise no false reports.
- New app event `pi-gui:report-to-parent`: a thread's extension sends a message to that thread's parent, the same way `send_message_to_thread` does.
- Instructions: the always-push rule, the backlog instructions, the designer and the lead say what the plugin now does at turn end. Agents still commit and push themselves as before; the plugin is the safety net.
- Out of scope (user decision): moving backlog changes to a branch or pull request. Backlog commits keep going straight to the base branch.

## Capabilities

### New Capabilities

- `turn-end-push`: what the lifecycle plugin commits and pushes when a thread's run settles, what it never does, how a failed push reaches the lead, and how a hold is shown and cleared.

### Modified Capabilities

- `role-instructions`: the shared rules, the backlog instructions, the designer and the lead describe the turn-end push and how the lead handles a failed one.

## Impact

- `plugins/lifecycle/src/turn-end-push.ts` (new): the commit and push routine, holds, serialization, report text.
- `plugins/lifecycle/extensions/lifecycle.ts`: `agent_before_settle` and `agent_settled` handlers; emits `pi-gui:report-to-parent`; the `clear_push_hold` tool; the hold list in the lead's Task state.
- `plugins/lifecycle/src/gates.ts`: the gates into pr, monitor and done (and close) fail while a hold stands on the task worktree.
- `plugins/lifecycle/src/push-guard.ts`: `pushVerdict` reused, unchanged.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts` and `apps/desktop/electron/main.ts`: listen for `pi-gui:report-to-parent` and deliver to the parent thread.
- `plugins/lifecycle/prompts/always.md`, `backlog.md`, `designer.md`, `lead.md`.
- Tests: `plugins/lifecycle/test/turn-end-push.test.ts`, `turn-end-push-git.test.ts`, `lifecycle-turn-end-push.test.ts`, `gates.test.ts`, `prompts.test.ts`; `apps/desktop/tests/unit/report-to-parent-request.spec.ts`; `apps/desktop/tests/core/push-on-turn-end.spec.ts`.
- Side effects users will see: the task branch reaches the remote as soon as a turn leaves a commit on it (in design, the designer's spec files), commits named `chore: commit work left at the end of a <role> turn` can appear on task branches, and the primary checkout's branch is pushed whenever it is ahead.
