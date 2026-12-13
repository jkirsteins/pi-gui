---
id: TASK-39
title: check-specs tests clean up their temp folders
status: To Do
assignee: []
created_date: '2026-12-05T18:26:19Z'
updated_date: '2026-12-13T17:16:26Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: low
type: chore
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1: `plugins/lifecycle/test/check-specs.test.ts` creates a fixture repository per test with mkdtempSync and never removes it, so every test run leaves folders behind in the system temp directory.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running the check-specs tests leaves no check-specs-* folders in the temp directory
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:26Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-47, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
