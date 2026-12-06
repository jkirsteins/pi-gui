---
id: TASK-122
title: Polish the sidebar Ready mark and its tests
status: To Do
assignee: []
created_date: '2026-12-06T18:40:54Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 122000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #18. (1) The ready check icon is 14px in a 12px status slot and overflows the column by about 1px each side. (2) It is drawn in --muted-strong grey, though the design says the status slot carries the attention for Ready; consider a stronger color that is not Done's green. (3) `.session-row__stage--ready` in apps/desktop/src/styles/sidebar.css repeats the base badge colors and can go. (4) In apps/desktop/tests/core/worktrees.spec.ts "row actions clear the worktree icon", the "pinned, not hovered" step keeps focus on the pin button, so focus-within still shows both actions; blur or move focus so the pinned-only layout is really exercised.
<!-- SECTION:DESCRIPTION:END -->
