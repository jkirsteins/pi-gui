---
id: TASK-281.14
title: 'New thread: a late failed start shows its error on a newer draft'
status: To Do
assignee: []
created_date: '2026-12-11T22:20:42Z'
updated_date: '2026-12-13T17:21:47Z'
labels:
  - desktop
  - ux
dependencies: []
references:
  - apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx
  - TASK-62
  - https://github.com/jkirsteins/pi-gui/pull/85
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 374000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Open review finding of PR #85 (TASK-62), merged with it at the user's request after the review round limit.

use-new-thread-controller.tsx (around line 362): start a thread in a Worktree and let the start fail slowly in git. Before it answers, open New thread again and type a new draft. When the old start's failure arrives, its `worktree add` error shows on the new draft, which was never sent. PR #85 added "show the error and keep the prompt" for failed starts but does not check that the answer still belongs to the current New thread screen. A successful start already makes that check.

Fix: apply the same "answer belongs to the current screen" check before showing a failed start's error. Reproduced in Electron by the PR #85 reviewer (see that PR's review log).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed start whose answer arrives after the New thread screen was reopened shows no error on the new draft
- [ ] #2 A test covers the late-failure case
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:47Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-281.17, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
