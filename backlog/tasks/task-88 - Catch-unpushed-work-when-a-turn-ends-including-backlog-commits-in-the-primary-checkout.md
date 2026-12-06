---
id: TASK-88
title: >-
  Catch unpushed work when a turn ends, including backlog commits in the primary
  checkout
status: To Do
assignee: []
created_date: '2026-12-06T14:47:38Z'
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

The plugin has no turn-end hook today (no agent_end or turn_end handler in plugins/lifecycle/src). TASK-70 already plans to check whether a turn-end handler can raise a question card; reuse what it learns. Open decision for design: when unpushed work is found at turn end, should the plugin push it itself, send the agent back with a follow-up to push, or only warn visibly? The primary checkout may also hold the user's own unrelated work, so an automatic push there must be limited to commits that touch only backlog/.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a lifecycle thread's turn ends and its worktree has uncommitted changes or commits not on its remote, the thread does not settle silently: the plugin pushes, sends the agent back to push, or shows a visible warning, as chosen in design
- [ ] #2 When any lifecycle thread's turn ends and the primary checkout is ahead of its remote only with commits that touch backlog/, those commits reach the remote without the user asking
- [ ] #3 When the primary checkout is ahead with commits that touch anything outside backlog/, nothing is pushed automatically and the thread reports the commits it left alone
- [ ] #4 Threads in discuss and design, which never pass a push gate, are covered by the same checks
- [ ] #5 Tests in plugins/lifecycle/test cover each case with a fake exec, and one test runs against a real temporary git repository with a bare remote
<!-- AC:END -->
