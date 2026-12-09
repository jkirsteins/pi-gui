---
id: TASK-219
title: >-
  Epic workflow: run a backlog parent task's dependency graph as parallel task
  leads, shown as its own kind of thread
status: Done
assignee: []
created_date: '2026-12-07T13:11:43Z'
updated_date: '2026-12-09T11:46:49Z'
labels:
  - lifecycle
  - orchestration
dependencies: []
references:
  - >-
    backlog/tasks/task-217 -
    Project-lead-one-project-wide-chat-that-drives-an-umbrella-task-and-its-dependency-graph-to-merged-PRs.md
  - >-
    backlog/tasks/task-24 -
    Chief-one-cross-task-entry-point-with-repo-registry-and-task-ledger.md
  - >-
    backlog/tasks/task-143 -
    Per-project-merge-queue-that-verifies-the-post-merge-result-remotely-and-shows-progress-in-the-sidebar.md
  - >-
    backlog/tasks/task-204 -
    Keep-the-UI-responsive-renderer-owned-UI-state-pending-states-and-async-actions.md
  - >-
    backlog/tasks/task-85 -
    Never-let-a-task-lead-go-idle-silently-in-an-active-stage.md
priority: medium
type: feature
ordinal: 226000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: every lead owns one task and one PR. When an epic has many subtasks that must land in order, the user tracks in their head what can start now, what waits on which merge, and in what order to merge. TASK-217 proposed one project-wide chat to do that. The user then asked (2026-12-07) whether a single chat is the wrong abstraction, and proposed this alternative instead: an epic as input, and a deterministic graph of workers kicked off as a new kind of thread.

Idea (the user's, refined in discussion; not yet approved or designed):
- Input is a backlog parent task with subtasks and dependencies. Backlog.md already supports this: `parent_task_id` on subtasks, `dependencies` between tasks, milestones. No new input format is needed.
- A lead plans or checks the graph: which subtasks run in parallel, which wait on which. It may adjust dependencies, for example to keep subtasks that touch the same files out of the same wave.
- Plain code (not a model) runs the graph: it starts a normal task lead for every subtask whose dependencies are merged on the base branch, and starts the next ones as earlier ones land. Each node runs the normal lifecycle and its gates unchanged.
- The run shows as a new kind of thread (a "workflow"), visually distinct from task threads: what is running, what is waiting and on what, what is done, failed or blocked on the user.
- A lead answers questions about the epic by reading the workflow's stored state, not from its own memory.
- Merging goes through the per-project merge queue (TASK-143), enqueued in dependency order.

Why a workflow rather than a single chat (comparison from the discussion):
- State lives in stored data, so it survives app restarts and context compaction. In a single chat the model holds the state and must remember to start each next task, which is the same failure class as TASK-85 (lead goes idle silently).
- "What waits on what" is shown without a model call, and the scheduler is plain code that can be tested deterministically.
- Cost: a runner, a graph view and a new thread type, versus mostly prompts for a single chat. Surprises (a new dependency found, a task split or closed, a node failing its gate) need a re-plan path.

Similar patterns elsewhere: Anthropic's "Building effective agents" (workflows with predefined code paths vs agents; the single chat is the orchestrator-workers pattern); plan-and-execute and LLMCompiler (a planner emits a task graph once, an executor dispatches nodes as dependencies resolve); graph runners such as Airflow, Temporal and GitHub Actions `needs:` (durable state, per-step status view); merge queues and stacks (bors, GitHub merge queue, Graphite; surveyed in TASK-143). Most coding-agent products stop at parallel fan-out; driving a dependency graph through to merged PRs has little prior art.

Open questions (settle before design):
- Approval load: 10 parallel nodes mean 10 design approvals and 10 merge approvals. Batch approval, one approval of the whole plan, or per node as each starts. This is the main risk.
- When a dependent node may start: after its dependencies are merged (simplest), or stacked on unmerged branches (conflicts with the no-rebase rule).
- Concurrency limit (machine load, see TASK-187; provider rate limits).
- What happens when a node fails 3 gate attempts, is closed without merging, or the user edits the graph mid-run.
- The runner only runs while the app is open, like scheduled tasks today; recovery after restart.
- Where the workflow thread sits in the sidebar and how it relates to the TASK-217 project chat and the TASK-24 Chief.

Suggested pilot: TASK-204 (Responsive UI) has 11 subtasks in 3 waves: 204.1, 204.2, 204.10, 204.11 in parallel; then 204.3 to 204.8 after 204.2; then 204.9 after all of 204.1 to 204.8.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Starting a workflow on a backlog parent task starts a normal task lead for every subtask whose dependencies are merged on the base branch, up to a set concurrency limit
- [ ] #2 A subtask whose dependencies are not yet merged on the base branch is not started; it is started automatically once they are, with no model or user action
- [ ] #3 The workflow shows as its own kind of thread, visually distinct from task threads, listing each subtask as running, waiting (and on which tasks), done, failed or waiting on the user
- [ ] #4 Workflow state survives an app restart and the run continues from where it was
- [ ] #5 A lead asked about the epic answers from the workflow's stored state: each subtask's stage, PR and what it waits on
- [ ] #6 Ready PRs from the workflow are merged in dependency order, only after the user approves
- [ ] #7 The scheduler's start and wait decisions are covered by deterministic tests
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: picked up as OpenSpec change `epic-workflow`. The user chose the Core scope as a minimal MVP with as few scenarios as feasible: runner, workflow thread and board (task leads and their workers nested under it), one epic plan card (graph, edge kinds design-dependency vs order-only, concurrency limit), and batched spec approvals (batch whatever is ready). Merges keep today's per-PR merge card. Split out: TASK-260 (opt-in auto-merge) and TASK-261 (experimental auto spec approval).

2026-12-09: merged as PR #59 (merge commit ab55ad6a) at the user's explicit request. The last commit (c3617c7b, the port of the workflow tool to the separate runtime process) was not verified before the merge. Follow-up is in the backlog.
<!-- SECTION:NOTES:END -->
