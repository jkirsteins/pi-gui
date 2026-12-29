---
id: TASK-545
title: >-
  runtime-status spec says no runtime starts at launch, but launch messages
  start runtimes
status: To Do
assignee: []
created_date: '2026-12-29T14:15:21Z'
labels:
  - spec
  - runtime
dependencies: []
priority: low
type: docs
ordinal: 761000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: openspec/specs/runtime-status/spec.md (requirement around "The window never waits for pi") says pi-gui starts no runtime process at launch. On jk, launch already delivers messages that start runtimes: the cut-off lead notice (change continue-cut-off-leads, commit 2a37a86c7) and, until change resume-only-interrupted-threads lands, the re-ask of cut-off questions; after that change, restoring cards also opens sessions at launch. The spec text no longer matches behaviour and can mislead future designs.

Found by the designer of change resume-only-interrupted-threads (PR #177), left out of that scope.

Proposal (not binding): reword the requirement so it says the window does not wait for runtimes, and name which launch steps may start a runtime (threads that continue or show a restored card).
<!-- SECTION:DESCRIPTION:END -->
