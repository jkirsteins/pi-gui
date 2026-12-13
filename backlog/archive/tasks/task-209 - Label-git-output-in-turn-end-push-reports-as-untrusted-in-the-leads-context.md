---
id: TASK-209
title: Label git output in turn-end push reports as untrusted in the lead's context
status: To Do
assignee: []
created_date: '2026-12-07T11:43:34Z'
updated_date: '2026-12-13T17:18:59Z'
labels:
  - lifecycle
  - plugin
  - security
dependencies: []
references:
  - plugins/lifecycle/src/turn-end-push.ts
  - plugins/lifecycle/extensions/lifecycle.ts
priority: low
type: enhancement
ordinal: 215000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Raised as a review note on PR #46 (TASK-88, change push-on-turn-end). When a push fails, the report passed to the lead includes git's output, which can contain text controlled by the remote (for example hook messages). It reaches the lead's model context as user-role text next to the plugin's instructions. Keep that output visibly separate (for example in a fenced block) and label it as untrusted evidence, so a remote cannot inject instructions into the lead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Git output in the failure report is fenced and labelled as untrusted output from git
- [ ] #2 A test checks that instruction-like text in git output stays inside the labelled block
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:18:59Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-208, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
