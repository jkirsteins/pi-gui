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

### What it does, per settle

Under the repository's queue slot (key: the git common dir), for the task worktree and then the primary checkout:

1. Skip the checkout silently when the repository has no remote, or a merge, cherry-pick or revert is in progress (`MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD` under `git rev-parse --git-path`). Another thread may be in the middle of that merge, so it is not reported; the next turn end looks again.
2. Branch: `git branch --show-current`. Remote: `branch.<b>.remote`, else `origin`, else the only remote; with several remotes and none of these, report "no remote to push to".
3. Hold: if the hold file has an entry for this checkout path and branch, check whether it still has work (worktree: uncommitted changes or unpushed commits; primary: unpushed commits). If yes, skip silently. If no, delete the entry and continue.
4. Work: `dirty` = `git status --porcelain` not empty (worktree only, and only for a role that commits; for the lead and the reviewer uncommitted changes are not work and are never reported); `unpushed` = `git rev-list --count HEAD --not --remotes=<remote>` > 0. Nothing to do -> next checkout. No `gh`, no network.
5. Detached HEAD: never commit. If `unpushed`, report "no branch is checked out"; otherwise nothing.
6. `pushVerdict(dir, exec)`; refused -> report its reason ("pull request #N is merged/closed, nothing was pushed"), commit nothing.
7. Worktree, `dirty`, and the thread's role edits files (designer, implementer, babysitter, or no role, which includes a blocked brief): `git add -A`, then `git commit -m "chore: commit work left at the end of a <role> turn"` (role is `thread` without one). Hooks run (no `--no-verify`). A failure whose output mentions `index.lock` is skipped without a report (another process is using git; next turn end tries again); any other failure is reported and nothing is pushed for that checkout.
8. Push: `git push --porcelain [-u] <remote> HEAD:refs/heads/<branch>`; `-u` when `@{u}` does not resolve. Timeout 120 s. On failure: `git ls-remote <remote> refs/heads/<branch>`; equal to HEAD -> success, nothing reported. Otherwise report with the last 20 lines of git's output.

A report also writes the hold entry: `{ checkout, branch, head, reason, sessionId, at }` in `<git common dir>/pi-lifecycle/push-holds.json`, keyed by checkout path and branch (or `(detached HEAD)`). The hold makes "nothing is retried before the user answers" hold across threads and tasks, and means the lead is told once, not at every turn end of every thread. It ends on its own once the checkout has nothing left to push, which is what happens after the lead carries out the user's answer (merge and push by hand) or the user pushes. If the user chooses to leave the work local, the hold stays and new commits on that branch also stay local until someone pushes by hand; the report says so.

Commands the module may run: `git rev-parse`, `git remote`, `git config --get`, `git branch --show-current`, `git status --porcelain`, `git rev-list`, `git add -A`, `git commit -m`, `git push --porcelain [-u] <remote> HEAD:refs/heads/<b>`, `git ls-remote`, and `gh pr list` (via `pushVerdict`). The "no rebase or discard" scenario checks the recorded commands against a deny list.

### Who is told

- Report text (one message for both checkouts of a settle):

  ```
  Push failed at the end of a turn. The work is kept on this machine only.
  - Thread: <title> (<role>, session id <id>)
  - Repository: <path> (this task's worktree | the primary checkout)
  - Branch: <branch | detached HEAD>, remote: <remote>
  - Commits not on the remote: <n>
  - Why: <rejected by the remote | pull request #N is merged | commit failed | no branch is checked out | no remote to push to>
  Git's output:
  <last 20 lines>
  The plugin leaves this checkout alone until it has nothing left to push. Ask the user how to proceed with ask_user. Retry, merge or discard nothing before they answer.
  ```

- No parent flag (the lead, or a thread with no lead): `agent_before_settle` returns `{ entries: [...event.entries, { type: "custom_message", customType: "lifecycle-push", content: report, display: true }], continue: true }`. pi then makes one more model request with the report as a user-role message; the lead's instructions say to call `ask_user`. The next `agent_before_settle` finds the hold and reports nothing, so the continuation cannot loop. A blocked thread without a parent (it may not ask the user) gets the message without `continue`.
- Parent flag set (workers): `pi.events.emit("pi-gui:report-to-parent", { sessionId, message: report })`, and the boundary returns the displayed note "Your lead was told and asks the user. Do not ask the user, and do not retry, merge or discard anything." without `continue`. `ask_user` already refuses workers.
- App: `orchestration-runtime.ts` adds `reportToParentEvent = "pi-gui:report-to-parent"` and `reportToParent(ctx, message)` on `OrchestrationRuntimeBridge`, routed with the existing `ownContext` check. `main.ts` implements it: find the orchestration child whose child session is `ctx`'s session, then `store.sendMessageToThreadToolResult(childRef, { threadId: <parent session id>, message })`. A thread with no recorded parent is logged and dropped; the worker's own thread still shows the note.

Rejected alternatives:

- Doing the push in `agent_settled` only: the thread would already be idle and the user could see "done" with work unpushed; a lead could not continue in the same run.
- Sending the worker back to push or to message its lead itself: depends on the agent, which is what failed.
- The plugin raising the question card itself: the options depend on what failed and need the lead to carry them out; the lead's `ask_user` card gives the user the context.
- Retrying failed pushes at every turn end without a hold: contradicts "nothing is retried before the user answers" and would re-notify the lead at every turn end of every thread.
- Running `git fetch` first to tell "behind" from "diverged": not needed (`--not --remotes` already avoids pushes when only behind) and it is network work on every settle.

### Primary checkout

- Pushes every ahead commit, whatever it touches (user decision; replaces TASK-88 criteria 7 and 8). Never `git add` or `git commit` there.
- The same branch and remote rules as the worktree. A branch of the primary checkout with no upstream is pushed under its own name with `-u`, like a task branch. Backlog commits keep going straight to the base branch (user decision; no branch or pull request).

### Prompts

- `always.md` rule 6: add that at the end of every turn the plugin commits what is left in the worktree (only for roles that edit files: designer, implementer, babysitter, no role; not the lead or the reviewer), pushes the worktree's commits for every role and pushes the primary checkout's commits; that this is a safety net and agents still commit and push as before; and that a push the plugin cannot make goes to the lead, who asks the user.
- `backlog.md`: the backlog tools commit in the primary checkout and the plugin pushes those commits when the turn ends.
- `designer.md`: "Do not run git commit. When your turn ends, the plugin commits what you wrote and pushes it." (drops "The implementer commits the change with its first scenario").
- `lead.md`: a short section "Work the plugin could not push" with the ask-the-user rule, the hold, and how answers are carried out.

## Risks and trade-offs

- **Another thread's half-done edits.** All threads of a task share one worktree. The user decided (2026-12-07) that only roles that edit files commit at turn end: designer, implementer, babysitter and a thread with no role. The lead and the reviewer only push, so their turn ends never commit an implementer's half-done edits. A designer's or babysitter's turn end can still commit an implementer's in-progress edits when they run at the same time; nothing is lost, but the branch gets an extra commit. Uncommitted work left when only a lead or reviewer turn ends stays local until the next turn end of a committing role.
- **Secrets not ignored by git** in a task worktree get committed and pushed. Only `.gitignore`, `info/exclude` and the global excludes file keep files out.
- **Designer's work reaches the remote in design.** The task branch is created on the remote at the designer's first turn end, before any pull request. The implementer still opens the draft pull request at its first push.
- **Slow pushes delay the end of a turn** by the time `git push` and `gh pr list` take (about 1 s each here), only when there is something to push. Timeouts: push 120 s, `ls-remote` 30 s, `gh` 15 s. A timeout counts as a failed push and goes to the lead.
- **A hold from a transient failure** (network down) stays until someone pushes by hand. The lead is told once, and the user decides.
- **Another process** (a terminal outside the app) pushing at the same moment can still cause a false report when it pushes different commits; the `ls-remote` check covers the common case where it pushed the same ones.
