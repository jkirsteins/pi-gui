---
id: TASK-205
title: 'Workspace icon tests: match injected docs path with native separators'
status: To Do
assignee: []
created_date: '2026-12-07T11:24:09Z'
updated_date: '2026-12-13T17:33:07Z'
labels:
  - desktop
  - tests
  - windows
dependencies: []
references:
  - apps/desktop/tests/unit/workspace-icon-scan.spec.ts
  - apps/desktop/tests/unit/workspace-icon-owner.spec.ts
priority: low
type: chore
ordinal: 211000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #45 (change workspace-icon-detection-gaps). The injected directory readers in apps/desktop/tests/unit/workspace-icon-scan.spec.ts and apps/desktop/tests/unit/workspace-icon-owner.spec.ts decide which folder fails by matching the literal string `/docs` in the path. On Windows the path uses backslashes, so the error is never injected and the incomplete-scan tests do not test what they claim. Compare with a native path (path.join(root, "docs")) instead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The injected readers in workspace-icon-scan.spec.ts and workspace-icon-owner.spec.ts select the failing folder by a native path comparison, not a literal '/docs' substring
- [ ] #2 The incomplete-scan tests still pass on macOS
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:07Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
