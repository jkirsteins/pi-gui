# push-guard Specification

## Purpose

Stops any thread of a lifecycle task from pushing to a branch whose pull request is already merged or closed, so work can never be stranded on a finished branch, whatever the agent's instructions say.

## Requirements

### Requirement: No push to a branch whose pull request is finished

In a thread of a lifecycle task, the system SHALL refuse a shell tool call that runs `git push` when the branch being pushed has a pull request and none of its pull requests is open (all are merged or closed). The refusal SHALL say the pull request is merged or closed and that nothing was pushed.

#### Scenario: Merged pull request

- **WHEN** the branch being pushed has only a merged pull request
- **THEN** the push is refused with a reason that names the pull request as merged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/push-guard.test.ts "a push is refused when the branch's pull request is merged"`

#### Scenario: Closed pull request

- **WHEN** the branch being pushed has only a closed, unmerged pull request
- **THEN** the push is refused with a reason that names the pull request as closed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/push-guard.test.ts "a push is refused when the branch's pull request is closed"`

#### Scenario: Open or no pull request

- **WHEN** the branch being pushed has an open pull request, or has no pull request yet
- **THEN** the push is not refused
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/push-guard.test.ts "a push goes ahead when the branch has an open pull request or none"`

#### Scenario: Push from another checkout

- **WHEN** a command pushes another checkout, as `git -C <dir> push` or `cd <dir> && git push`, while the thread's own branch has a merged pull request
- **THEN** the push is judged by the branch checked out in that other directory, so the lead's push of the primary checkout's base branch is not refused
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/push-guard.test.ts "a push to another checkout is judged by that checkout's branch"`

#### Scenario: gh cannot answer

- **WHEN** `gh` fails or times out while the guard looks up the pull request
- **THEN** the push is not refused
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/push-guard.test.ts "a push goes ahead when gh cannot answer"`

### Requirement: The push guard runs on the task's shell tool calls

The lifecycle plugin SHALL apply the push guard to the shell tool calls of every thread in a lifecycle task worktree, in every stage, and to no other tool calls or threads.

#### Scenario: Through the plugin

- **WHEN** a thread in a lifecycle task worktree calls the shell tool with `git push` while the worktree branch's pull request is merged, and a thread outside a lifecycle task does the same
- **THEN** the plugin blocks the first call with the guard's reason and lets the second through
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-push-guard.test.ts "the plugin refuses a git push in a task thread whose pull request is merged"`
