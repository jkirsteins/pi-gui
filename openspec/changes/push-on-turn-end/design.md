# Design

## Context

Checked on `jk` at 3f6050c7:

- The only push check is `pushedState` in `plugins/lifecycle/src/gates.ts` (lines 78-109). `buildToPr`, `reviewEntry` and `monitorEntry` call it from `set_stage`, on the thread's own worktree only.
- The backlog MCP server is pinned to the primary checkout (`BACKLOG_CWD`, `lifecycle.ts` `registerBacklog`). `setUpBacklog` (`src/backlog.ts`) sets `autoCommit true` and `remoteOperations false`, so every backlog change is a local commit on the primary checkout's branch and nothing pushes it.
- The plugin has two `agent_settled` handlers today (`lifecycle.ts`): the merge card (lead in monitor) and the archive offer (lead at done). Neither runs for other roles or stages, and `agent_settled` is notification-only.
- The plugin learns its place from `findCheckout` (`src/state.ts`): `root` is the task worktree and `primary` the primary checkout. The lifecycle is active only in a task worktree of a repository with `openspec/config.yaml`.
- A thread started by another thread has the `pi-gui-parent-session` flag set to its parent's session id (`PARENT_FLAG` in `lifecycle.ts`). Workers are always such children; the lead is the thread the user started.
- The plugin reaches the app only through pi's extension event bus: `pi-gui:archive-task`, `pi-gui:notifications-muted`, `pi-gui:task-done` (`apps/desktop/electron/orchestration/orchestration-runtime.ts` lines 121-130). The orchestration extension remembers its own context at `session_start` and acts only for events carrying its own session id. There is no event for messaging another thread.
- `send_message_to_thread` in the app (`app-store-orchestration.ts` `sendMessageToThreadToolResult`) delivers to the target thread as a follow-up message; an idle target starts a run, a running one gets it queued.
- `pushVerdict(dir, exec)` in `src/push-guard.ts` says whether the branch checked out in `dir` may be pushed: refused when it has pull requests and none is open; allowed with no pull request, a detached HEAD, or when `gh` fails or times out (15 s).
- `ask_user` already refuses workers (`mayAskUser` in `src/ask.ts`, test "only leads and ordinary threads may ask the user").
- Task worktrees are created by `worktree-manager.ts` with `git worktree add -b <branch> <path> HEAD` (or another start point), so a task branch normally has no upstream until its first push.
- In this repository the primary checkout `jk` tracks `origin/jk`; there are two remotes (`origin`, `upstream`); `gh pr list --head jk --state all` returns `[]`, so the push guard allows pushing `jk`. No git hooks are installed.
- Every e2e test workspace (`makeGitWorkspace` in `apps/desktop/tests/helpers/electron-app.ts`) is a repository with no remote.

## Spike results

All run on 2026-12-07 outside the worktree, in temporary repositories under `/tmp` with a bare remote, git 2.x on macOS.

1. **pi's boundary.** pi 1.8.0 (the version the app pins) runs `agent_before_settle` after the last automatic run and before `agent_settled`, awaits its handlers, and accepts `{ entries, continue }` (`dist/core/agent-session.js` lines 1535-1557 and 1652-1675; `docs/extensions.md` "agent_start / agent_end / agent_before_settle / agent_settled"). A run the user stops skips it: the loop breaks on `_agentRunAbortRequested` and goes straight to `agent_settled` with `aborted: true`. If the user stops during the handler, its entries are still committed but the continuation is suppressed. The app already has tests that show, through the real driver, that a thread stays `running` while a `before_settle` handler awaits, and that a `continue: true` with a `custom_message` entry makes one more model request with that text in context (`packages/pi-sdk-driver/test/pi-boundary-lifecycle.test.mts`, "before-settle continuation stays running and completes once with the original run id", and the Stop variant). `pi.sendMessage` without `triggerTurn` stores a displayed custom message in an idle thread without starting a turn, and custom messages are in the model's context (`docs/extensions.md` "pi.sendMessage").
2. **Commit without ignored files, first push with upstream.** In a linked worktree with `.pi/task/` in `info/exclude`, `*.log` in `.gitignore`, a new file `b` and `ignored.log`: `git add -A && git commit` committed only `.gitignore` and `b`. `git rev-list --count HEAD --not --remotes=origin` was `0` on the fresh branch (no false "unpushed" for a new task branch) and `1` after the commit. `git push --porcelain -u origin HEAD:refs/heads/pi/task` created the remote branch, printed `branch 'pi/task' set up to track 'origin/pi/task'`, exit 0; afterwards `@{u}` was `origin/pi/task` and the count `0`.
3. **Behind only, and rejected push.** After another clone pushed to `jk`, the primary checkout (stale remote-tracking ref, no own commit) had count `0`, so no push is attempted. With one local commit the count was `1`; `git push --porcelain origin HEAD:refs/heads/jk` exited 1 with `!	HEAD:refs/heads/jk	[rejected] (fetch first)` and git's hint lines. Local HEAD was unchanged and `git status -sb` showed `[ahead 1]`.
4. **Racing pushes.** With a `pre-receive` hook that sleeps 2 s, two `git push` of the same commit from the same checkout, started 0.3 s apart: the first succeeded; the second exited 1 with `[remote rejected] (incorrect old value provided)` and `cannot lock ref 'refs/heads/jk': is at <new> but expected <old>`. `git ls-remote origin refs/heads/jk` then equalled local HEAD. So two threads pushing at once give a false rejection unless pushes are serialized and a failure is confirmed with `ls-remote`.
5. **Edge cases.** `git config --get branch.jk.remote` gives `origin` for a tracked branch and nothing for a new task branch. On a detached HEAD `git branch --show-current` prints an empty line, and a commit made there counts as `1` with `--not --remotes=origin`. During a conflicted merge, `git rev-parse --git-path MERGE_HEAD` points into `.git/worktrees/<name>/` and the file exists; `git status --porcelain` shows `UU`. `git rev-parse --git-path index.lock` gives the worktree's own lock path.
6. **Process model.** All threads run in the Electron main process (`SessionSupervisor` creates every `AgentSessionRuntime` in-process; no `utilityProcess` or `fork`). A promise queue stored on `globalThis` under a `Symbol.for` key therefore serializes the turn-end pushes of all threads, even if the plugin module is loaded more than once.

## Decisions

### Where it runs

- New `plugins/lifecycle/src/turn-end-push.ts`, pure apart from an injected `Exec` and the hold file, so every case is testable with a fake exec and with real repositories.
- `lifecycle.ts` registers `pi.on("agent_before_settle")`: when the place is active, it awaits the turn-end push and returns the result (see "Who is told"). It sets a per-run flag; `agent_start` clears it.
- `lifecycle.ts` adds to `agent_settled`: when the place is active and the flag is not set (the run skipped the boundary, normally because it was stopped), it starts the same push without awaiting it, so the merge card and the archive offer are not delayed, and on a failure uses `pi.sendMessage` with `display: true` and no `triggerTurn` (own thread) or the app event (worker). A stopped run therefore still pushes. Reason: the commits exist either way, the user's rule is that nothing stays unpushed, and the push never changes local work; not starting a turn respects the Stop.
- It runs for every thread of an active place: every role, no role yet, and a thread whose brief was blocked. Not for threads outside a task worktree (`place.active` false): unchanged behaviour.

### Revision after review (user decision, 2026-12-07)

PR #46 went through two review fix rounds and still had 5 blocking findings at f183638d. Three came from the plugin guessing, from the remote's state, whether a hold was resolved: a manual push detected through remote-tracking refs, `ls-remote` and `merge-base`, a remote that moved to a commit unknown here, an ancestry check that errored, a missing destination snapshot. Each patch found new edge cases, one of which left work held with nobody told. The user decided to remove the guessing: **a hold ends only when the lead clears it, after the user has answered.** Everything below reflects that. Removed from the design: the "nothing left to push" auto-end, the push-hold resolution through remote-tracking refs, `ls-remote`, `merge-base --is-ancestor` and stored destination snapshots (`head`, `kind`, `remotes` in the hold entry), and "remote moved to an unknown SHA".

### What it does, per settle

Under the repository's queue slot (key: the git common dir), for the task worktree and then the primary checkout. The routine runs only when `--git-dir` and `--git-common-dir` differ, so a primary checkout (also one made with `--separate-git-dir`) is never treated as a task worktree.

1. No remote at all -> skip silently.
2. Git operation in progress -> skip silently (another thread may be in the middle of it; the next turn end looks again). "In progress" means any of `MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `REBASE_HEAD`, `sequencer`, `rebase-merge`, `rebase-apply` under `git rev-parse --git-path`, or any output from `git ls-files --unmerged`.
3. Branch: `git branch --show-current` (empty = detached HEAD). Remote: `branch.<b>.remote`, else `origin`, else the only remote. The push source is `refs/heads/<b>`, never the mutable `HEAD`.
4. **Hold.** If the hold file has an entry for this checkout path and branch label, stop here: no scan, no commit, no push, no `gh`, no report, no message. Nothing about the checkout's local or remote state is read to decide this.
5. Scan: `git status --porcelain -uall` (worktree only; `-uall` so `status.showUntrackedFiles=no` cannot hide files) and `git rev-list --count refs/heads/<b> --not --remotes=<remote>`. A scan that exits non-zero or prints no number is a failure (reported with git's output), never "nothing to push". `dirty` counts only for a role that commits (designer, implementer, babysitter, no role); for the lead and the reviewer uncommitted changes are not work and are never reported. Nothing to do -> next checkout, with no `gh` and no network.
6. Detached HEAD: never commit. If it holds commits on no remote branch, report "no branch is checked out"; otherwise nothing.
7. No usable remote (several remotes, none chosen by step 3) -> report "no remote to push to".
8. `pushVerdict(dir, exec)`; refused -> report its reason (pull request #N is merged or closed, nothing was pushed). Commit nothing.
9. Re-check after `gh`: the branch is still the same (`git branch --show-current`) and step 2 finds no operation. Otherwise skip silently; the next turn end looks again.
10. Commit, only when the role commits and the worktree is dirty: `git add -A`, `git commit -m "chore: commit work left at the end of a <role> turn"`. Hooks run. A failure whose output is git's own lock message (`Unable to create '...index.lock': File exists`) is skipped without a report and tried again at the next turn end; any other failure (including a hook that merely mentions `index.lock`) is reported, and nothing is pushed for that checkout.
11. Re-check immediately before the push: step 2 again, and the branch is still the same. This runs whether or not step 10 committed, so a clean checkout that is only ahead is not pushed while a cherry-pick or merge has just started. Fail -> skip silently.
12. Push: `git push --porcelain [-u] -- <remote> refs/heads/<b>:refs/heads/<b>` (`--` so a remote named like an option is not read as one); `-u` when `<b>@{u}` does not resolve. Timeout 120 s.
13. Push failed -> the race check below. Not cleared by it -> report with the last 20 lines of git's output, and record the hold.

### Holds

- File: `<git common dir>/pi-lifecycle/push-holds.json`, written atomically (temp file + rename). Key: checkout path + branch label (`(detached HEAD)` for a detached HEAD).
- Entry: `{ checkout, branch, reason, sessionId, worktree, at }`. `worktree` is the task worktree of the thread that reported it, so a lead can tell its own task's holds from another task's. No commit SHAs and no remote state are stored, because nothing reads them.
- A hold is written exactly when a report is produced for that checkout, and only `clear_push_hold` removes it. While it stands, step 4 makes every turn end of every thread skip that checkout and branch silently, so nothing is retried and the lead is told once.
- A hold that cannot be written (for example the folder is not writable) is said in the report itself; without it, the next turn end may report the same failure again. That is the one case where a report can repeat, and it is visible.

### Clearing a hold: the `clear_push_hold` tool

- The lead edits no files, so clearing is a tool, registered by the lifecycle plugin next to `set_stage`.
- Parameters: `checkout` (the path exactly as listed under Task state), `branch` (as listed; `(detached HEAD)` for a detached one) and `answer` (one line: the user's answer the lead carried out, for example "merged origin/jk in and pushed" or "user pushed by hand").
- Only a thread whose role is lead, in an active lifecycle place, may call it. Anyone else gets a refusal and the hold is unchanged: workers are told to report to their lead; a thread outside a lifecycle task is told the lifecycle is not active.
- No matching hold, or an empty `answer` -> nothing changes, and the result lists the holds that stand.
- On success the entry is removed (read-modify-write under the repository's queue slot, so it cannot race a turn-end push of the same repository) and the result says: the hold is cleared, and from the next turn end the checkout is handled again; a new failure is reported again and held again. The result includes the `answer`, so the transcript records why the hold was cleared.
- Any lead of the repository may clear any hold of the repository. Holds in the primary checkout are shared by all tasks, and the lead that was told may be gone (task done or archived); if only the reporting task could clear a hold, such a hold could never be cleared. `lead.md` tells the lead to act on holds its own task reported, and on others only when the user asks.
- Alternatives rejected: a hold id parameter (the lead would need another lookup; checkout and branch are what the Task state shows and what the user talks about); clearing every hold at once (too broad: one answer covers one failure); a confirmation card in the tool (the user already answered in the lead's `ask_user` card; a second card for the same decision is noise); clearing through `set_stage` (holds are not stages, and primary-checkout holds have nothing to do with this task's stage).

### A standing hold is never silent

- **Task state.** On every run of the lead (`before_agent_start`), the Task state section gets a "Push holds" list: one line per hold of the repository with checkout, branch, reason, the date it was reported and "reported by this task" or "reported by the task in <worktree>". With no hold it says "- Push holds: none." Only the lead gets the list; workers neither ask the user nor clear holds, and a list in their prompt would invite them to act on it.
- **Gates.** `buildToPr`, `monitorEntry`, `merged` and `closable` (the steps into pr, monitor and done, including closing without merging) fail while a hold stands whose checkout is this task's worktree, naming checkout, branch and reported date and saying to clear it with `clear_push_hold` after the user has answered. "On the task branch" is read as "on the task worktree", whatever branch the hold names, because a worktree hold for a branch that is no longer checked out still holds unpushed task work. A hold on the primary checkout does not block this task's gates: it may come from another task, and it is shown in the Task state. Closing is blocked too, so a task cannot be dropped while its unpushed work is held without the user deciding about that work.
- **No re-report, no turns.** A standing hold produces no message, no `pi-gui:report-to-parent` and no continuation. The Task state line and the gates are the only reminders.

### Race check after a failed push (kept, narrowed)

Spike 4 showed that two pushes of the same commit can fail although the remote ends at that commit. After a failed push the plugin:

1. reads the local branch tip again (`git rev-parse refs/heads/<b>`);
2. lists the remote's push URLs (`git remote get-url --push --all -- <remote>`);
3. for each URL runs `git ls-remote -- <url> refs/heads/<b>` and takes only the line whose ref is exactly `refs/heads/<b>`.

Only when every URL has that branch at exactly the tip from step 1 does the push count as done (no report, no hold). Any error, a missing line, a different commit, or an empty URL list means failure. It compares only equality, never ancestry, stores nothing and never touches holds. Re-reading the tip after the failure, instead of using the commit read before the push, means "done" can only mean that nothing on the local branch is missing on any destination, even if a new commit arrived during the push. Simplification against f183638d: the stored per-destination snapshots and every `merge-base` call are gone, and a doubtful result is always reported, never silently accepted.

Commands the module may run: `git rev-parse`, `git remote`, `git config --get`, `git branch --show-current`, `git status --porcelain -uall`, `git ls-files --unmerged`, `git rev-list --count`, `git add -A`, `git commit -m`, `git push --porcelain [-u] -- <remote> <src>:<dst>`, `git remote get-url --push --all`, `git ls-remote --`, and `gh pr list` (via `pushVerdict`). The "no rebase or discard" scenario checks the recorded commands against a deny list. `merge-base` is no longer used.

### Who is told

- Report text (one message for all checkouts of a settle):

  ```
  Push failed at the end of a turn. The work is kept on this machine only.
  - Thread: <title> (<role>, session id <id>)
  - Repository: <path> (this task's worktree | the primary checkout)
  - Branch: <branch | (detached HEAD)>, remote: <remote>
  - Commits not on the remote: <n>
  - Why: <rejected by the remote | pull request #N is merged | commit failed | no branch is checked out | no remote to push to | could not read the repository state>
  Git's output:
  <last 20 lines>
  This checkout is held: the plugin leaves it alone until the lead clears the hold with clear_push_hold after the user has answered. Ask the user how to proceed with ask_user. Retry, merge or discard nothing before they answer.
  ```

- No parent flag (the lead, or a thread with no lead): `agent_before_settle` returns `{ entries: [...event.entries, { type: "custom_message", customType: "lifecycle-push", content: report, display: true }], continue: true }`. pi makes one more model request with the report; the lead's instructions say to call `ask_user`. The next `agent_before_settle` finds the hold and adds nothing, so the continuation cannot loop. A blocked thread without a parent gets the message without `continue`.
- Parent flag set (workers): `pi.events.emit("pi-gui:report-to-parent", { sessionId, message: report })`, and the boundary returns the displayed note "Your lead was told and asks the user. Do not ask the user, and do not retry, merge or discard anything." without `continue`. `ask_user` already refuses workers.
- App: `orchestration-runtime.ts` adds `reportToParentEvent` and `reportToParent(ctx, message)` on `OrchestrationRuntimeBridge`, routed with the existing `ownContext` check. `main.ts` finds the recorded parent and delivers with `sendMessageToThreadToolResult`. When there is no recorded parent, or delivery fails (thrown or `details.error`), the report is kept as a displayed note in the worker's own thread (`report-to-parent.ts`), so it is never lost. The hold still stands and is listed in the lead's Task state, so the lead learns of it at its next turn even then.

### End-to-end check without message ordering

The Electron check "a worker's rejected push reaches its lead as a message" assumed the report starts the lead's first request after the child is created. The reviewer showed (trace in `/tmp/pi-pr46-final-e2e-race.bbaRtk/evidence/`, report bridge delayed by 3 s) that the app's ordinary `[Worker run ended]` notice can start that request first; the report then arrives in the next lead request. Both orders are correct behaviour. The check therefore polls the lead's requests (told apart by their first user message, "Lead this task.") until one contains the report, with a timeout, and asserts the report's content (child session id, branch, remote, git's output, the `ask_user` instruction), that no child request contains it, and that it is on the lead's transcript and the worker note on the child's. It still fails when the report never reaches the lead (timeout) or reaches another thread.

Rejected alternatives:

- Doing the push in `agent_settled` only: the thread would already be idle and the user could see "done" with work unpushed; a lead could not continue in the same run.
- Sending the worker back to push or to message its lead itself: depends on the agent, which is what failed.
- The plugin raising the question card itself: the options depend on what failed and need the lead to carry them out; the lead's `ask_user` card gives the user the context.
- Retrying failed pushes at every turn end without a hold: contradicts "nothing is retried before the user answers" and would re-notify the lead at every turn end of every thread.
- Ending a hold automatically from the checkout's or remote's state: tried in PR #46; every rule found a new edge case, including a silent hold. Removed by the user's decision.
- Running `git fetch` first to tell "behind" from "diverged": not needed (`--not --remotes` already avoids pushes when only behind) and it is network work on every settle.

### Primary checkout

- Pushes every ahead commit, whatever it touches (user decision; replaces TASK-88 criteria 7 and 8). Never `git add` or `git commit` there.
- The same branch and remote rules as the worktree. A branch of the primary checkout with no upstream is pushed under its own name with `-u`, like a task branch. Backlog commits keep going straight to the base branch (user decision; no branch or pull request).

### Prompts

- `always.md` rule 6: add that at the end of every turn the plugin commits what is left in the worktree (only for roles that edit files: designer, implementer, babysitter, no role; not the lead or the reviewer), pushes the worktree's commits for every role and pushes the primary checkout's commits; that this is a safety net and agents still commit and push as before; and that a push the plugin cannot make goes to the lead, who asks the user.
- `backlog.md`: the backlog tools commit in the primary checkout and the plugin pushes those commits when the turn ends.
- `designer.md`: "Do not run git commit. When your turn ends, the plugin commits what you wrote and pushes it." (drops "The implementer commits the change with its first scenario").
- `lead.md`: section "Work the plugin could not push": ask the user with `ask_user`, retry, merge or discard nothing before the answer; the plugin never clears a hold itself; holds are listed under Task state; after the answer is carried out (by the lead within its rules, or by a worker), call `clear_push_hold` with the checkout, branch and the answer; when the user chooses to leave the work local, keep the hold, which keeps blocking the gates into pr, monitor and done until the user decides otherwise; act on holds another task reported only when the user asks.

## Risks and trade-offs

- **Another thread's half-done edits.** All threads of a task share one worktree. The user decided (2026-12-07) that only roles that edit files commit at turn end: designer, implementer, babysitter and a thread with no role. The lead and the reviewer only push, so their turn ends never commit an implementer's half-done edits. A designer's or babysitter's turn end can still commit an implementer's in-progress edits when they run at the same time; nothing is lost, but the branch gets an extra commit. Uncommitted work left when only a lead or reviewer turn ends stays local until the next turn end of a committing role.
- **Secrets not ignored by git** in a task worktree get committed and pushed. Only `.gitignore`, `info/exclude` and the global excludes file keep files out.
- **Designer's work reaches the remote in design.** The task branch is created on the remote at the designer's first turn end, before any pull request. The implementer still opens the draft pull request at its first push.
- **Slow pushes delay the end of a turn** by the time `git push` and `gh pr list` take (about 1 s each here), only when there is something to push. Timeouts: push 120 s, `ls-remote` 30 s, `gh` 15 s. A timeout counts as a failed push and goes to the lead.
- **A hold from a transient failure** (network down) stays until the lead clears it, also after the network is back and even after someone pushes by hand. The lead is told once, the hold is listed in its Task state on every turn, and the user decides. This is the price of not guessing.
- **Held branches collect new local commits.** While a hold stands, new commits on that branch stay local too. The Task state line and the gates make this visible; nothing is lost.
- **Holds of removed worktrees** stay listed until a lead clears them. The branch's commits stay in the repository after a worktree is removed, so the hold can still matter; the plugin does not decide that by itself.
- **A lead clears a hold without asking.** The tool cannot check that the user answered. The `answer` parameter puts the stated answer in the transcript, and `lead.md` says to clear only after the user's answer was carried out.
- **Another process** (a terminal outside the app) pushing at the same moment can still cause a false report when it pushes different commits; the race check covers the case where it pushed the same ones. A false report costs one question to the user and one `clear_push_hold`, never lost work.
