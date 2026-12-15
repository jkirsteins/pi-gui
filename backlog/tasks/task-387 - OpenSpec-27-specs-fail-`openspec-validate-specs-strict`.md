---
id: TASK-387
title: 'OpenSpec: 27 specs fail `openspec validate --specs --strict`'
status: To Do
assignee: []
created_date: '2026-12-14T22:49:13Z'
labels:
  - openspec
  - lifecycle
dependencies: []
priority: medium
type: chore
ordinal: 468000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while finishing PR #139 (TASK-305.13, change rich-approval-change-view), on 2026-12-14. Running `openspec validate --specs --strict` over the whole repository reports 27 failing specs under openspec/specs. PR #139 did not cause this: the three specs it touched (contract-amendments, design-gate, user-questions) pass `openspec validate <spec> --type spec --strict` on their own. The cause is not yet investigated. It may be one common cause, such as placeholder Purpose sections (compare archived TASK-189). Find why each spec fails and fix them, so that strict validation over the whole repo passes and can be used as a gate or CI step.

Related tasks: TASK-305.13, TASK-189 (archived)
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `openspec validate --specs --strict` exits 0 on jk
<!-- AC:END -->
