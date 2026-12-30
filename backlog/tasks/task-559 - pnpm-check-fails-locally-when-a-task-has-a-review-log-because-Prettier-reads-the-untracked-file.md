---
id: TASK-559
title: >-
  pnpm check fails locally when a task has a review log, because Prettier reads
  the untracked file
status: To Do
assignee: []
created_date: '2026-12-30T19:13:24Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/328
priority: low
type: bug
ordinal: 785000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: `pnpm check` stops at its first step, `format:check` (`prettier --check .`), in a worktree that holds `.pi-gui/bundled-plugins/lifecycle/review-log.md`. The reviewer of a lifecycle task writes that file, and it is never committed. Git ignores it through `.git/info/exclude`, which Prettier does not read, and `.prettierignore` has no entry for it. So the check fails for a reason that has nothing to do with the code, and workers must work around it.

GitHub CI is not affected, because the file is never pushed.

Seen on 2026-12-30 by the implementer of the task "Phone project picker" (pull request 328, commit 4a5ce91f6). With only that file left out of the format check, the same steps of `pnpm check` exited 0.

Proposal, not binding: add `/.pi-gui/bundled-plugins/lifecycle/` to `.prettierignore`. First check whether that folder has tracked files that must stay formatted.

Out of scope: the other causes of false failures inside a pi-gui thread (the leaked `PI_*` environment).

Related tasks: TASK-520, TASK-262, TASK-268.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm format:check passes in a worktree that has an unformatted .pi-gui/bundled-plugins/lifecycle/review-log.md and no other formatting problem
- [ ] #2 pnpm format:check still fails for an unformatted tracked source file
<!-- AC:END -->
