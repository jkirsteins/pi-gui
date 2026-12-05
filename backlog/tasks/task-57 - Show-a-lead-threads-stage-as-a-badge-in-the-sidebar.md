---
id: TASK-57
title: Show a lead thread's stage as a badge in the sidebar
status: Done
assignee: []
created_date: '2026-12-05T20:24:04Z'
updated_date: '2026-12-05T20:24:05Z'
labels:
  - fork
  - ux
milestone: m-0
dependencies: []
priority: medium
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked for the '[Done]' text tag in thread titles to be an image instead, such as a green check.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. src/features/threads/stage-title.ts splits '[Stage] title'; the sidebar draws the stage as a small pill and Done as a green check. The thread header at the top still shows the plain title with its tag.
<!-- SECTION:FINAL_SUMMARY:END -->
