---
id: TASK-189
title: >-
  OpenSpec: write real Purpose sections for role-instructions and
  startup-thread-selection specs
status: To Do
assignee: []
created_date: '2026-12-06T23:35:46Z'
labels:
  - openspec
dependencies: []
priority: low
type: docs
ordinal: 186000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`openspec validate --specs --strict` fails on openspec/specs/role-instructions/spec.md and openspec/specs/startup-thread-selection/spec.md because their Purpose section is still the "TBD - created by archiving change ..." placeholder. Found while archiving designer-role-readonly-lead (PR #26); the failures already existed on the branch before that archive.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both specs have a real one or two sentence Purpose
- [ ] #2 openspec validate --specs --strict passes for both
<!-- AC:END -->
