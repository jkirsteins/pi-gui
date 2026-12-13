---
id: TASK-47
title: Tests leave files behind in ~/.pi/agent/sessions and the temp folder
status: To Do
assignee: []
created_date: '2026-12-05T19:20:13Z'
updated_date: '2026-12-13T17:44:50Z'
labels:
  - fork
milestone: m-1
dependencies: []
priority: low
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Seen during the build: every run of the fork's unit tests leaves about 20 folders named --private-var-folders-...-T-pi-... in the user's real pi sessions folder. The tests should use a temporary agent directory. This is upstream behaviour.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-39: check-specs tests clean up their temp folders
Review note on PR #1: `plugins/lifecycle/test/check-specs.test.ts` creates a fixture repository per test with mkdtempSync and never removes it, so every test run leaves folders behind in the system temp directory.

Acceptance criteria of TASK-39:
- [ ] #1 Running the check-specs tests leaves no check-specs-* folders in the temp directory
<!-- SECTION:NOTES:END -->
