---
id: TASK-55
title: A backlog is available in every project
status: Done
assignee: []
created_date: '2026-12-05T20:24:00Z'
updated_date: '2026-12-05T20:24:01Z'
labels:
  - plugin
  - backlog
milestone: m-0
dependencies: []
priority: medium
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog tools were connected only in projects that already had a Backlog.md backlog. The user wants a backlog available everywhere, with the agent able to create it. Backlog.md's server offers no tools in an uninitialised project and does not notice a new backlog until restarted, so a prompt alone was not enough.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. New tool backlog_init (confirmation popup, backlog init with auto-commit on and remote operations off, commits only the backlog folder, reconnects the server), new prompt prompts/no-backlog.md, src/backlog.ts. Works in folders that are not git repositories. Verified with the pi CLI in a fresh repository: 'I had an idea, keep it for later' created the backlog and saved TASK-1. Spec: backlog-setup.
<!-- SECTION:FINAL_SUMMARY:END -->
