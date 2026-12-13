---
id: TASK-37
title: check-specs fails when it finds no scenarios
status: To Do
assignee: []
created_date: '2026-12-05T18:11:15Z'
updated_date: '2026-12-13T17:16:03Z'
labels:
  - lifecycle
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: low
type: enhancement
ordinal: 37000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`plugins/lifecycle/bin/check-specs.mjs` uses the working directory as the repository root. Started from the wrong folder (or with openspec/specs missing), it finds zero scenarios and exits 0, which reads as "all specs hold" while nothing was checked. The agreed behaviour in change add-check-specs-command did not cover this case, so it was left out of scope.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Run where openspec/specs is missing or has no scenarios, the command exits non-zero and says no scenarios were found
- [ ] #2 Covered by a named test in plugins/lifecycle/test/check-specs.test.ts with a matching scenario in the spec-checks spec
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:03Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-42, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
