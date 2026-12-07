## ADDED Requirements

### Requirement: Roles that edit files commit the worktree when a turn ends

When a run of a designer, implementer, babysitter, or thread with no role in a lifecycle task worktree settles, the lifecycle plugin SHALL, with no agent action, commit every uncommitted change in the worktree that git does not ignore, before it pushes. A lead's or reviewer's turn end SHALL NOT commit; it only pushes.

#### Scenario: Uncommitted work is committed without ignored files and pushed

- **WHEN** an implementer's run settles and its worktree has a new file, a changed file, a file matched by `.gitignore` and a file under `.pi/task/`
- **THEN** one new commit holds the new and the changed file and neither ignored file, and the remote branch points at that commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "a worktree's uncommitted work is committed without ignored files and pushed"`

#### Scenario: Only roles that edit files commit

- **WHEN** the turn-end push runs with uncommitted changes in the worktree for a designer, an implementer, a babysitter, a thread with no role, a lead and a reviewer
- **THEN** it runs `git add -A` and `git commit` for the first four and for neither the lead nor the reviewer
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "only the designer, implementer, babysitter and a thread with no role commit"`

#### Scenario: A lead's or reviewer's turn end pushes existing commits but commits nothing

- **WHEN** a lead's run settles, and in a second case a reviewer's, while the worktree has a changed tracked file and an untracked file and its branch has a commit that is not on the remote
- **THEN** the remote branch points at that existing commit, the worktree's HEAD is that commit, and the changed and untracked files are still uncommitted, and nothing is reported
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "a lead's or reviewer's turn end pushes existing commits and commits nothing"`

### Requirement: The task worktree's commits are pushed when a turn ends

When a run of any thread in a lifecycle task worktree settles, the lifecycle plugin SHALL, with no agent action, push every commit of the worktree's branch that is not on its remote to the remote branch of the same name, setting the upstream when the branch has none.

#### Scenario: A branch's first push sets its upstream

- **WHEN** a thread's run settles and its worktree branch has a commit and has never been pushed
- **THEN** the branch exists on the remote under its own name at the local HEAD, and the local branch's upstream is that remote branch
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "a branch's first push sets its upstream"`

#### Scenario: Commits not on the remote are pushed

- **WHEN** a thread's run settles and its worktree branch has an upstream and two commits that are not on the remote
- **THEN** the plugin runs one push of the branch to its remote, with no upstream flag, and no commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "commits not on the remote are pushed"`

#### Scenario: Nothing to push

- **WHEN** a thread's run settles, its worktree is clean, every commit is on the remote, and the primary checkout is not ahead
- **THEN** the plugin runs no commit, no push and no `gh`, and reports nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "nothing to push runs no commit, push or gh and reports nothing"`

#### Scenario: A repository with no remote

- **WHEN** a thread's run settles in a repository that has no remote at all, with uncommitted changes and local commits
- **THEN** the plugin commits nothing, pushes nothing and reports nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a repository with no remote is left alone"`

#### Scenario: A checkout in the middle of a merge

- **WHEN** a thread's run settles while the worktree or the primary checkout has a merge, cherry-pick or revert in progress
- **THEN** the plugin commits nothing and pushes nothing in that checkout, reports nothing, and handles it again at the next turn end
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a checkout in the middle of a merge is left alone"`

#### Scenario: Detached HEAD

- **WHEN** a thread's run settles with the worktree on a detached HEAD, once with uncommitted changes on a commit that is on the remote, and once with a commit that is on no remote branch
- **THEN** the plugin never commits and never pushes; the first case reports nothing, and the second is reported to the lead as work it could not push because no branch is checked out
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a detached HEAD is never committed and is reported only when it holds unpushed commits"`

### Requirement: The primary checkout's commits are pushed when a turn ends

When a run of a thread in a lifecycle task worktree settles, the lifecycle plugin SHALL also push every commit of the primary checkout's branch that is on no remote-tracking branch of its remote, whatever files the commits touch, by the same rules as the worktree. It SHALL NOT commit, stage or change any file in the primary checkout.

#### Scenario: Every ahead commit is pushed, backlog or not

- **WHEN** a thread's run settles and the primary checkout's branch is ahead of its remote with one commit under `backlog/` and one commit that changes a file outside `backlog/`
- **THEN** the remote branch points at the primary checkout's HEAD, which contains both commits
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "the primary checkout's ahead commits are all pushed, backlog or not"`

#### Scenario: Uncommitted changes in the primary checkout are left alone

- **WHEN** a thread's run settles and the primary checkout has a changed tracked file, a staged file and an untracked file, and no commit ahead
- **THEN** the primary checkout's HEAD, index and files are exactly as before, and nothing is pushed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "the primary checkout's uncommitted changes are never committed"`

#### Scenario: A primary checkout that is only behind

- **WHEN** a thread's run settles and the primary checkout's branch is behind its remote with no commit of its own
- **THEN** the plugin runs no push and reports nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a primary checkout that is only behind is not pushed"`

### Requirement: The turn-end push never rewrites or discards

The turn-end push SHALL NOT rebase, force-push (no `--force`, `-f`, `--force-with-lease` or `+` refspec), reset, merge, pull, fetch into a branch, check out, restore, clean, stash or delete anything, in any case.

#### Scenario: No case runs a history-rewriting or discarding command

- **WHEN** the turn-end push runs through every case of this capability with a recording fake exec
- **THEN** no recorded command is `git rebase`, `git reset`, `git merge`, `git pull`, `git checkout`, `git restore`, `git clean`, `git stash`, `git branch -d`/`-D` or `git push` with a force flag or a `+` refspec
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "no case runs a rebase, force push, reset, merge or discard"`

### Requirement: A failed push or commit is reported with its details

When the turn-end push cannot commit or push a checkout, the plugin SHALL keep the local work and produce one report for the task lead. The report SHALL name the thread (title, role and session id), the repository path and which checkout it is, the branch, the remote, the number of commits not on the remote, and git's output, and SHALL say that nothing is to be retried, merged or discarded before the user answers.

#### Scenario: A rejected push keeps the local commits and is reported

- **WHEN** a thread's run settles and the push of the primary checkout's branch is rejected because the remote has a commit the checkout does not
- **THEN** the checkout's HEAD and commits are unchanged, the remote branch is unchanged, and the report names the thread, the repository path, the branch, the remote, the commit count and git's rejection output
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "a rejected push keeps the local commits and reports thread, repository, branch, remote and git's output"`

#### Scenario: A failed commit is reported

- **WHEN** the plugin's commit in the worktree fails for a reason other than a git lock held by another process (for example a commit hook refuses it)
- **THEN** nothing is pushed for the worktree, the changes stay uncommitted, and the report carries git's output; a failure caused by another process holding the index lock is not reported and is tried again at the next turn end
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a failed commit is reported and an index lock is not"`

#### Scenario: Work on a branch whose pull request is finished is reported, not pushed

- **WHEN** a thread's run settles, the worktree has uncommitted changes or commits not on the remote, and the branch's only pull request is merged
- **THEN** the plugin commits nothing and pushes nothing, and the report says the pull request is merged and nothing was pushed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "work on a branch whose pull request is merged is reported, not pushed"`

### Requirement: Nothing is retried while a failure is held

A report SHALL record a hold for that checkout and branch in the repository's git directory. While it stands, no thread's turn-end push SHALL commit, push or report for that checkout and branch. The hold SHALL end, and the turn-end push resume, at the first turn end where that checkout has nothing left to push (and, for the worktree, nothing uncommitted).

#### Scenario: Nothing is retried while the hold stands

- **WHEN** a push failed and was reported, and later runs of the same thread and of another thread of another task settle while the checkout still has the unpushed commits and a new one
- **THEN** no further push or commit runs for that checkout and branch and nothing more is reported; after the branch is pushed by hand, the next turn end clears the hold and pushes again normally
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "after a failed push the checkout is left alone until it is pushed by hand"`

### Requirement: Threads settling at the same time push once and report nothing false

The turn-end pushes of all threads in the app SHALL run one at a time per repository. When a push fails and the remote branch already points at the local HEAD, the plugin SHALL count it as pushed and report nothing.

#### Scenario: Two threads settle at once

- **WHEN** two threads of two tasks of the same repository settle at the same moment while the primary checkout is ahead
- **THEN** both turn-end pushes finish, the remote branch points at the primary checkout's HEAD, and neither reports anything
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push-git.test.ts "two threads settling at once push the primary checkout once and report nothing"`

#### Scenario: A failed push whose commits are already on the remote

- **WHEN** a push fails but `git ls-remote` shows the remote branch at the local HEAD (another process pushed the same commits first)
- **THEN** nothing is reported and no hold is recorded
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/turn-end-push.test.ts "a failed push whose branch is already at HEAD on the remote is not reported"`

### Requirement: Every thread of a task pushes before it settles

The lifecycle plugin SHALL run the turn-end push for every thread in a lifecycle task worktree, whatever its role and the task's stage, and SHALL finish it in pi's `agent_before_settle` boundary, before the thread is idle. A run the user stopped skips that boundary; it SHALL still push, from `agent_settled`, without starting a new turn. Threads outside a lifecycle task worktree SHALL be left alone.

#### Scenario: Every role in every stage

- **WHEN** the `agent_before_settle` handler runs for a lead, a designer, an implementer, a reviewer, a babysitter and a thread with no role, each in discuss, design, build, pr, review, monitor and done, each with a new commit in the worktree
- **THEN** every time, the remote branch points at the new commit by the time the handler's promise resolves
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-turn-end-push.test.ts "threads of every role in every stage push before they settle"`

#### Scenario: A stopped run still pushes

- **WHEN** a lead's run is stopped by the user (`agent_settled` with `aborted: true` and no `agent_before_settle`), its worktree has a commit not on the remote, and in a second case the push is rejected
- **THEN** the commit reaches the remote; in the rejected case the report is shown in the thread as a displayed message without starting a turn
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-turn-end-push.test.ts "a stopped run still pushes and starts no new turn"`

#### Scenario: A thread outside a lifecycle task

- **WHEN** a thread in a primary checkout that uses OpenSpec, and a thread in a task worktree of a repository without OpenSpec, settle with uncommitted changes and unpushed commits
- **THEN** nothing is committed or pushed and no message is added
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-turn-end-push.test.ts "a thread outside a lifecycle task commits and pushes nothing"`

### Requirement: A thread with no parent is told in its own run

A thread with no parent (the lead, or a thread with no lead) SHALL get the report as a displayed custom message in its own run that tells it to ask the user with `ask_user` and to retry, merge or discard nothing before the answer, and the plugin SHALL request one continuation so it acts on it.

#### Scenario: The lead's own failed push

- **WHEN** a lead's run settles and its turn-end push is rejected
- **THEN** the handler returns the report as a displayed custom message that tells it to ask the user with `ask_user` and to retry, merge or discard nothing before the answer, with `continue: true`, and emits no `pi-gui:report-to-parent`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-turn-end-push.test.ts "a lead's failed push continues its run with the report and an ask_user instruction"`

### Requirement: A worker's report goes to its lead and the worker does not ask the user

A thread with a parent SHALL send the report to its parent through the app event `pi-gui:report-to-parent`, SHALL show a displayed note in its own thread that its lead was told and that it must not ask the user, and SHALL NOT continue its run.

#### Scenario: A worker's failed push

- **WHEN** an implementer's run settles and its turn-end push is rejected
- **THEN** the plugin emits `pi-gui:report-to-parent` with the implementer's session id and the report, the handler returns a displayed note saying the lead was told and the implementer must not ask the user, and it does not request a continuation
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-turn-end-push.test.ts "a worker's failed push is sent to its lead and the worker does not continue"`

#### Scenario: A worker cannot ask the user

- **WHEN** a worker of a task calls `ask_user`
- **THEN** the tool refuses and tells it to put the question to its lead
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "only leads and ordinary threads may ask the user"`

### Requirement: The app delivers a thread's report to its parent

The app SHALL let an extension running in a thread send a message to that thread's parent by emitting `pi-gui:report-to-parent` on the extension event bus with `{ sessionId, message }`. The app SHALL deliver it the same way as `send_message_to_thread` from that thread to its parent, and SHALL ignore a request whose session id is missing or is not the id of the thread the extension runs in.

#### Scenario: Only the sending thread's own request is delivered

- **WHEN** the orchestration extension of a thread receives `pi-gui:report-to-parent` with another session id, with no session id, and with its own session id
- **THEN** only the last one calls the bridge's report-to-parent with that thread's context and the message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/report-to-parent-request.spec.ts -g "a report request is delivered only for the thread that sent it"`

#### Scenario: A worker's rejected push reaches its lead

- **WHEN** in the running app, a lead of a task whose remote refuses every push (a `pre-receive` hook that exits 1) starts a child thread with an implementer brief, and the child's run settles while the worktree has a commit that is not on the remote
- **THEN** the lead's thread receives a message that names the child's session id, the branch and the remote and contains git's rejection output, the lead's next model request contains that message, and the child's own transcript shows the note that its lead was told
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/push-on-turn-end.spec.ts -g "a worker's rejected push reaches its lead as a message"`
