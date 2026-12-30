---
id: TASK-411
title: >-
  Git hook test: make the no-Swift/Rust commit speed check robust under machine
  load
status: To Do
assignee: []
created_date: '2026-12-16T09:30:09Z'
labels:
  - tooling
dependencies: []
priority: low
type: chore
ordinal: 502000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From TASK-360.20 (PR #162, OpenSpec change ios-rust-guardrails). The scenario check `scripts/git-hooks.test.mjs` "a commit without Swift or Rust files runs no tool" fails if the whole `git commit` takes more than 1 s wall clock. The implementer saw it fail once in a full sweep right after the heavy tests. It passed on every rerun, and 8 parallel runs by the reviewer were all green. The reviewer judged it a timing flake: the limit measures scheduler and process start-up, not the hook. Make it robust, for example by measuring only the hook's own time, comparing against a baseline commit with hooks off, or using a looser limit. Keep the no-tool assertion strict.

Related tasks: TASK-360.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The no-tool commit check keeps its no-tool assertion and its speed assertion, and does not fail under heavy parallel load on the same machine
<!-- AC:END -->
