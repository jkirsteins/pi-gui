---
id: TASK-467
title: >-
  ios-app spec: New thread sheet requirement points at a design decision that
  does not exist
status: To Do
assignee: []
created_date: '2026-12-23T21:39:06Z'
labels: []
dependencies: []
priority: low
type: docs
ordinal: 620000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The requirement "The New thread sheet has attachments, a model picker and a thinking picker" in openspec/specs/ios-app/spec.md ends with "Details are in design.md, decision 5." That sentence was carried forward from an older change. After change phone-new-thread-model-identity (PR #231) is archived, the reference has no clear target: that change's design has only four decisions, and a main spec should not point at an archived change's design by number. Fix: drop the sentence or point at the archived change explicitly.

Found as a review NOTE on PR #231 (change phone-new-thread-model-identity).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The New thread sheet requirement in openspec/specs/ios-app/spec.md no longer refers to a design decision by number without naming the change it belongs to
<!-- AC:END -->
