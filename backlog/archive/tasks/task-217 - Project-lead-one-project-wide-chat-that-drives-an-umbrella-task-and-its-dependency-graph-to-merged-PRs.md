---
id: TASK-217
title: >-
  Project lead: one project-wide chat that drives an umbrella task and its
  dependency graph to merged PRs
status: To Do
assignee: []
created_date: '2026-12-07T12:56:25Z'
updated_date: '2026-12-13T17:23:41Z'
labels:
  - lifecycle
  - orchestration
dependencies: []
references:
  - >-
    backlog/tasks/task-219 -
    Epic-workflow-run-a-backlog-parent-tasks-dependency-graph-as-parallel-task-leads-shown-as-its-own-kind-of-thread.md
  - >-
    backlog/tasks/task-24 -
    Chief-one-cross-task-entry-point-with-repo-registry-and-task-ledger.md
  - >-
    backlog/tasks/task-143 -
    Per-project-merge-queue-that-verifies-the-post-merge-result-remotely-and-shows-progress-in-the-sidebar.md
priority: medium
type: feature
ordinal: 224000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: today every lead owns exactly one task and one PR. When several changes must land in order (an umbrella task with many dependencies), the user has to hold the plan in their head: which tasks can start now, which wait on which merge, which PRs are open where, and in what order to merge them.

Idea (from the user, 2026-12-07): a "project lead" (meta lead), one per project/repository.
- The user says "implement umbrella task X". X may have ~20 dependencies in the backlog dependency graph.
- The project lead reads the graph and starts one task lead per task whose dependencies are done, in parallel (for example the first 10 at once).
- Tasks that depend on others wait until those land (merged on the base branch), then the project lead starts them. It repeats until X is done.
- It knows every PR opened across all task threads in the project, and merges them in dependency order (still only with the user's approval, as today).
- It can answer questions about any change in flight in the project: what is running, what is blocked on what, which PRs are open, what stage each task is in.

UX / information architecture:
- It must be visually distinct from a normal thread. It is not a worker or task thread; it is a chat that applies to the whole project/repository.
- Placement is open: for example pinned at the top of the project's section in the sidebar, or a project-level view, with its own look. The design should make the "global to the project" scope obvious.

Open questions:
- Does the project lead start task leads (each running the normal lifecycle with its own approval cards), or does it own the stages itself? Starting task leads keeps one lifecycle and reuses existing gates.
- How design approval works at scale: 20 approval cards, or one batch approval of the plan, or per-task approval as each starts.
- What counts as "landed" for unblocking a dependent task (merged PR on the base branch, see TASK-89).
- How it learns state: reading task-state of every task worktree, PRs via gh, child completion notices (TASK-22).
- Concurrency limit (machine load, see TASK-187; provider rate limits).
- Merge conflicts between parallel branches: who merges the base into later branches.
- Only one project lead per project; what happens on app restart.

Related: TASK-22 (child completion notice), TASK-85 (stalled lead backstop), TASK-89 (done means merged on base), TASK-142 (merge card), TASK-187 (pause on high load), TASK-201 (Ready badge sync).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each project has at most one project lead chat, shown in the sidebar with a look distinct from task and worker threads that makes its project-wide scope clear
- [ ] #2 Asked to implement an umbrella task, the project lead starts a task lead for every task in its dependency graph whose dependencies are done, in parallel, up to a set limit
- [ ] #3 A task whose dependencies are not yet merged on the base branch is not started; it is started once they are
- [ ] #4 The project lead lists every open PR from every task in the project and merges ready ones in dependency order, only after the user approves
- [ ] #5 Asked about the project, the project lead answers from live state: each task's stage, its PR, and what it waits on
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Relation to TASK-24 (Chief), decided by the user 2026-12-07: keep both tasks separate and linked. The Chief is the thin cross-repo router with a task ledger; the project lead is per repository and actively schedules an umbrella task's dependency graph and merges in order. Share state where it makes sense (the Chief's tasks.md ledger holds the same per-task data the project lead needs), but neither task depends on the other.

Alternative recorded 2026-12-07: TASK-219 (epic workflow). The user questioned whether a single project-wide chat is the right abstraction. TASK-219 proposes that plain code runs a backlog parent task's dependency graph as a new kind of thread, and a lead only plans and answers questions from stored state. Decide between this task and TASK-219, or combine them (the chat as the interface over the workflow), before designing either.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:41Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. The epic workflow (TASK-219, propose_epic_plan) now drives an umbrella task's dependency graph to merged PRs.

---
<!-- COMMENTS:END -->
