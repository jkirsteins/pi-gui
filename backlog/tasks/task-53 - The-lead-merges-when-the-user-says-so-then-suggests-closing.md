---
id: TASK-53
title: The lead merges when the user says so, then suggests closing
status: Done
assignee: []
created_date: '2026-12-05T20:00:42Z'
labels:
  - plugin
  - lifecycle
milestone: m-0
dependencies: []
priority: medium
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The first version told agents never to merge. The user wants to be able to tell the lead to merge, and wants the lead to suggest archiving afterwards. Only the lead merges, only on the user's instruction in its thread, with a merge commit, after checking the pull request is open, mergeable and has no failing or running check. It then updates the primary checkout, moves the task to done, and suggests archiving the worker threads and its own thread (which only the user can archive).
<!-- SECTION:DESCRIPTION:END -->
