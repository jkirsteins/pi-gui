---
id: TASK-293
title: >-
  Epic-workflow spec: the "never a second lead" rule must allow an approved
  retry
status: To Do
assignee: []
created_date: '2026-12-10T06:37:28Z'
labels:
  - orchestration
  - openspec
dependencies:
  - TASK-290
references:
  - openspec/specs/epic-workflow/spec.md
priority: low
type: docs
ordinal: 302000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #69 (TASK-290, change workflow-lead-handles-unmerged-subtasks).

openspec/specs/epic-workflow/spec.md says a subtask never gets a second lead. PR #69 adds the update_epic_plan tool, whose `retry` option gives a failed subtask a new lead after the user approves it on a card. The delta spec adds retry but does not change that sentence, so after archiving the main spec contradicts itself.

Fix: reword the rule so it still forbids duplicate leads that pi-gui starts on its own (for example after a restart), and allows a retry the user approved.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 openspec/specs/epic-workflow/spec.md no longer says a subtask never gets a second lead without exception
- [ ] #2 The spec still forbids a second lead that pi-gui starts on its own, and allows a retry the user approved through update_epic_plan
<!-- AC:END -->
