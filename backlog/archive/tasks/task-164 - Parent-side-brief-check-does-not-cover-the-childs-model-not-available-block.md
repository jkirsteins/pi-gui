---
id: TASK-164
title: Parent-side brief check does not cover the child's model-not-available block
status: To Do
assignee: []
created_date: '2026-12-06T21:59:32Z'
updated_date: '2026-12-13T17:30:44Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/workers.ts
  - plugins/lifecycle/roles.json
priority: low
type: enhancement
ordinal: 162000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #36 (change one-worker-per-role, TASK-90). create_child_thread refuses bad briefs before the child exists, using the same rules as the child (nextAssignment). The child also blocks when the role's model from roles.json is not in the model registry. The parent does not check this, so such a child is created, recorded as the role's worker, and then sits blocked. Fix: check the model in the parent too, or release the record when the child reports it is blocked.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:44Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
