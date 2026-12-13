---
id: TASK-269
title: Show a task's pull requests in the sidebar and the floating task summary
status: To Do
assignee: []
created_date: '2026-12-09T11:29:40Z'
updated_date: '2026-12-13T17:24:39Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies:
  - TASK-244.1
priority: medium
type: feature
ordinal: 278000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the OpenSpec change `track-task-pull-requests` adds PR data only (no UI). Each lifecycle task gets a list of its pull requests (number, repository, URL, state: open, draft, merged, closed), found from PRs on the task branch and from URLs printed by `gh pr create` in any thread of the task. "Unknown" (not tracked or never looked up) is kept apart from "no PR" (lookup succeeded, empty list). The user kept all UI out of that change on purpose.

This task uses that data in the UI:
- A small PR indicator in the sidebar, for example `PR #42 open` for one PR, or counts per state for several, with a tooltip that lists every PR.
- A PR section in the floating task summary popover (TASK-244.1).

Open questions:
- Should "no PR" show anything, or look the same as "unknown"?
- Lead row only, or every thread of the task?

Ideas raised during the design of `track-task-pull-requests` (rejected for that change, to reuse here): lead row only, muted 11px text on the second line next to the backlog task ID.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The sidebar shows each tracked task's PRs with their states, and shows nothing that claims 'no PR' when the data is unknown
- [ ] #2 The floating task summary (TASK-244.1) lists the task's PRs with links and states
- [ ] #3 An automated Electron test checks the indicator against the stored PR data
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:39Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority. The floating task summary already reads the task's pull requests; a sidebar PR indicator has no current demand.

---
<!-- COMMENTS:END -->
