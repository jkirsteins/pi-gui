---
id: TASK-50
title: Close gate gaps found by an independent review
status: Done
assignee: []
created_date: '2026-12-05T19:20:37Z'
updated_date: '2026-12-05T19:20:38Z'
labels:
  - plugin
  - gates
  - review
milestone: m-0
dependencies: []
priority: high
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A fresh reviewer read plugins/lifecycle and found ways a gate could pass or be skipped by accident: build gate with a missing or empty change, specs edited after approval, a swapped change name, a closed pull request counted as open, decorated BLOCKING lines ignored, the state file editable directly, a worker with a bad brief becoming a lead, and the PR base following whatever branch the primary checkout is on.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. All fixed with tests first (OpenSpec change harden-gates). The PR base is pinned in openspec/lifecycle.json (jk for this repository). Verified live: writing .pi/task/state.json directly is refused.
<!-- SECTION:FINAL_SUMMARY:END -->
