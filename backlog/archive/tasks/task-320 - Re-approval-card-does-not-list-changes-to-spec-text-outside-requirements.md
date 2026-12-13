---
id: TASK-320
title: Re-approval card does not list changes to spec text outside requirements
status: To Do
assignee: []
created_date: '2026-12-11T07:47:02Z'
updated_date: '2026-12-13T17:22:23Z'
labels:
  - lifecycle
  - approval-card
dependencies:
  - TASK-297
references:
  - plugins/lifecycle/src/design-changes.ts
priority: low
type: enhancement
ordinal: 342000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from TASK-297 (change `rework-approval-delta`). The re-approval card's "Changes" tab compares the approved copy of the specs with the current specs per requirement and scenario only. An edit to text outside requirements, such as a capability's Purpose paragraph or other group text, is not listed. If only such text changed, the card says "No requirement or scenario changed since you approved it." That is true, but the spec did change, so the user may approve without seeing the edit. This was accepted as out of scope in TASK-297. Found by the designer of "Faster review fix rounds" (TASK-305.1). The comparison lives in plugins/lifecycle/src/design-changes.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An edit to a capability's text outside requirements is listed on the re-approval card
- [ ] #2 The card no longer says nothing changed when only such text changed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:23Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-305.13, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
