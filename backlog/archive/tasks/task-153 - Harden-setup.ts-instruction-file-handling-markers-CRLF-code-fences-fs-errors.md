---
id: TASK-153
title: >-
  Harden setup.ts instruction-file handling: markers, CRLF, code fences, fs
  errors
status: To Do
assignee: []
created_date: '2026-12-06T21:08:04Z'
updated_date: '2026-12-13T17:20:19Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: low
type: task
ordinal: 151000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115), plugins/lifecycle/src/setup.ts: (1) lines 67-74: a file with only a start marker gets a fresh section appended; the next run replaces everything from the old start marker to the new end marker and deletes user text between them. (2) lines 52-65: the paragraph split ignores CRLF (the whole file is one paragraph and gets duplicated) and fenced code blocks (blank lines inside a fence split it; dropping a shared fragment can break the fence); CLAUDE-only paragraphs under a dropped shared heading end up under whatever heading ends AGENTS.md. (3) line 195: writeInstructions has no error handling; an fs error after openspec init (EISDIR, EACCES, ELOOP) throws out of setUpLifecycle and before_agent_start and leaves openspec/ uncommitted with no report. (4) line 125: join instead of resolve for the link target, so an absolute CLAUDE.md link to the same AGENTS.md is reported as foreign (harmless).
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From the second review pass of PR 29: the comment at plugins/lifecycle/extensions/lifecycle.ts around line 325 still says the run's abort signal closes the setup card. That is wrong: pi-gui closes it through closePendingQuestions on Stop (see the lifecycle-setup-offer design.md). Fix the comment.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:19Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-355, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
