---
id: TASK-140
title: Make the lifecycle-off e2e transcript check able to fail
status: To Do
assignee: []
created_date: '2026-12-06T19:34:29Z'
updated_date: '2026-12-13T17:29:43Z'
labels:
  - tests
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 140000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #20 (bundle-lifecycle-plugin). In apps/desktop/tests/core/extensions.spec.ts:898 (test "switching the bundled lifecycle off removes all of it and survives a restart"), `transcript not.toContainText(USAGE_WARNING)` can never fail: USAGE_WARNING ("WARNING: extra usage is being billed") only renders in the extension dock, while the transcript notice reads "WARNING: Simulated: ...". The scenario is still covered by the dock count-0 check on the next line. Replace the assertion with one on the transcript notice text, or remove it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The transcript assertion in the lifecycle-off test matches text the usage warning actually puts in the transcript, or is removed
- [ ] #2 The test fails if the usage warning fires while the lifecycle is switched off
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:43Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
