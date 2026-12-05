---
id: TASK-53
title: The lead merges when the user says so, then suggests closing
status: Done
assignee: []
created_date: '2026-12-05T20:00:42Z'
updated_date: '2026-12-05T20:00:44Z'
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

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. prompts/always.md, lead.md and babysitter.md; the task state shown to agents now includes the primary checkout path. Instruction-only: nothing in code can tell an agent's own decision from the user's request.
<!-- SECTION:FINAL_SUMMARY:END -->
