---
id: TASK-88
title: >-
  Catch unpushed work when a turn ends, including backlog commits in the primary
  checkout
status: In Progress
assignee: []
created_date: '2026-12-06T14:47:38Z'
updated_date: '2026-12-07T17:33:12Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/backlog.ts
  - plugins/lifecycle/prompts/always.md
  - backlog/config.yml
priority: high
type: bug
ordinal: 91000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the always-push rule (TASK-8, prompts/always.md rule 6) is only enforced at stage changes. pushedState in plugins/lifecycle/src/gates.ts runs inside set_stage into pr and into monitor. Anything that does not pass through those gates relies on the agent remembering, and agents forget.

Seen on 2026-12-06:
- The backlog tools commit into the primary checkout (/Users/janis.kirsteins/Projects/pi-gui, branch jk) with auto_commit: true (backlog/config.yml, plugins/lifecycle/src/backlog.ts) and never push. The PR #11 lead found 14 unpushed backlog commits there before merging. The thread that filed TASK-87 left its 5 commits unpushed until the user asked. No gate checks the primary checkout, so threads that only touch the backlog, or stay in discuss, are never caught.
- A worker (implementer, verifier, babysitter) can end its turn and report done with uncommitted changes, or commits not on the remote, in its worktree. Nothing notices until the lead calls set_stage pr, which may be several scenarios later. By then the work has sat only on this machine.

Decided by the user (2026-12-06): the plugin pushes the work itself when a turn ends. It does not send the agent back to push and does not only warn. Uncommitted changes in the thread's worktree are committed by the plugin first; files ignored by git stay out. The plugin never rebases or force-pushes.

Decided by the user (2026-12-06): a rejected push is a decision for the human, made through the lead. The plugin keeps the local commits and tells the task lead (the worker's parent; the thread itself when it is the lead or has no lead), with the branch, the remote and git's rejection output. The lead asks the user how to proceed in a question card (ask_user), for example merge the remote branch in and push again, or leave the work local for now. Nothing is retried, merged or discarded until the user answers. A worker whose push was rejected does not ask the user itself.

The plugin has no turn-end hook today (no agent_end or turn_end handler in plugins/lifecycle/src). TASK-70 already plans to check whether a turn-end handler can raise a question card; reuse what it learns. The primary checkout may also hold the user's own unrelated work, so an automatic push there is limited to commits that touch only backlog/.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a lifecycle thread's turn ends and its worktree has uncommitted changes, the plugin commits them (ignored files excluded) and pushes, with no agent action
- [ ] #2 When a lifecycle thread's turn ends and its branch has commits not on its remote, the plugin pushes them, setting the upstream on the first push
- [ ] #3 The plugin never rebases or force-pushes
- [ ] #4 When a push is rejected, the local commits are kept and the task lead receives a message naming the thread, branch, remote and git's rejection output
- [ ] #5 On that message the lead asks the user how to proceed in a question card, and nothing is retried, merged or discarded before the user answers
- [ ] #6 A worker whose push was rejected does not ask the user itself; a lead or a thread with no lead asks the user in its own thread
- [ ] #7 When any lifecycle thread's turn ends and the primary checkout is ahead of its remote only with commits that touch backlog/, the plugin pushes them
- [ ] #8 When the primary checkout is ahead with commits that touch anything outside backlog/, nothing there is pushed and the thread reports the commits it left alone
- [ ] #9 Threads in discuss and design, which never pass a push gate, are covered by the same checks
- [ ] #10 Tests in plugins/lifecycle/test cover each case with a fake exec, and one test runs against a real temporary git repository with a bare remote, including a rejected push
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: picked up as OpenSpec change push-on-turn-end. User decisions: push every commit ahead of the remote in the primary checkout, not only backlog commits (criteria #7 and #8 dropped). Uncommitted changes in the primary checkout are never committed. Only roles that edit files (designer, implementer, babysitter, no role) auto-commit the worktree; every role pushes. Backlog commits keep going directly to jk (routing them through PRs is out of scope for now).

2026-12-07 (later): after review found repeated bugs in the push-hold logic, the user cut the change to the core. At every turn end the plugin pushes the worktree and primary checkout when ahead, reports failures (worker -> lead, lead asks the user) and retries at the next turn end. No auto-commit (criterion #1 dropped), no holds, no push queue. Criterion #5 now reads: nothing is merged or discarded before the user answers; a plain push is retried at each turn end.
<!-- SECTION:NOTES:END -->
