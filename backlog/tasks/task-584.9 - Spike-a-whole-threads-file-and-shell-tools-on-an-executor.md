---
id: TASK-584.9
title: 'Spike: a whole thread''s file and shell tools on an executor'
status: To Do
assignee: []
created_date: '2027-01-01T19:19:36Z'
labels:
  - server
  - runtime
  - architecture
dependencies:
  - TASK-584.7
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: low
type: spike
ordinal: 845000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "Keep only desktop as a host, and phone as a clients but allow remote workers. The desktop can execute commands locally or via an ssh on a registered executor". TASK-584.7 builds the narrow form: a command at a commit. The full form puts a whole thread's file and shell tools on the executor, so that nothing of a task runs on the host except the agent. It would take all of a task's load off the host, and make the host's own state small.

The cost is not known (backlog doc-6, section 15). Every host feature that reads the worktree would have to work on another machine: the edit guard, the gates, diffs and review, checkpoints, worktree cleanup, project actions, the terminal, process and disk limits. Extensions that start processes themselves, MCP servers that run on the host, and threads that run through the user's `claude` program cannot be sent elsewhere by pi's tool back ends. Archived TASK-28 listed the same limits and candidate pi packages, and was closed without a spike.

This is a spike. It ends with a report and a recommendation, not with a feature.

Read TASK-584 and doc-6 (section 17 first) before starting. Milestone 5, only if still wanted after milestone 4.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A report lists every host feature that reads or writes the worktree outside pi's tool back ends, and what each would need to work on an executor
- [ ] #2 One thread ran with its file and shell tools on a remote Linux machine, and the report gives the measured delay per tool call and what broke
- [ ] #3 The report says whether threads that run through the user's claude program can use an executor
- [ ] #4 The report ends with a recommendation: build it, do not build it, or what must change first
<!-- AC:END -->
