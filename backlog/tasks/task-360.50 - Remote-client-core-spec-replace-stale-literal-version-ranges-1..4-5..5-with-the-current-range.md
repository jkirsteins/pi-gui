---
id: TASK-360.50
title: >-
  Remote client core spec: replace stale literal version ranges (1..4, 5..5)
  with the current range
status: To Do
assignee: []
created_date: '2026-12-23T07:51:59Z'
labels:
  - remote
  - docs
dependencies: []
parent_task_id: TASK-360
priority: low
ordinal: 603000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.13 (PR #220, change remote-access-hardening). The approved spec openspec/changes/remote-access-hardening/specs/remote-client-core/spec.md (merged into openspec/specs/remote-client-core after archive) uses 1 to 4 and 5 to 5 as literal fixture ranges, but jk already supports protocol versions 1 to 5. The code and tests correctly use the current range (SUPPORTED_VERSIONS) and a disjoint newer fixture; only the spec examples are stale. Reword the scenario to name the current range and a range above it, not literal numbers.

Related tasks: TASK-360.13
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The remote-client-core spec's version scenario names the supported range relative to SUPPORTED_VERSIONS instead of stale literal ranges
<!-- AC:END -->
