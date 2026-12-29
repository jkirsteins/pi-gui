---
id: TASK-465
title: >-
  Protocol README: say the version 8 repeated-start guarantee covers only s-
  start ids
status: To Do
assignee: []
created_date: '2026-12-23T20:51:24Z'
labels: []
dependencies: []
priority: low
type: docs
ordinal: 618000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #225 (OpenSpec change phone-start-thread-idempotent). The README of crates/pi-remote-protocol describes version 8 as answering a repeated start id with the first answer. The desktop deliberately remembers only `s-` + 22 base64url ids. Legacy ids such as `c1` from phones older than version 8 are always started fresh. The README sentence should name the eligible `s-` id form so nobody expects `c1`-style ids to be deduplicated.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The protocol README's version 8 sentence says only s- start ids (22 base64url characters) are answered with the first answer, and other ids always start fresh
<!-- AC:END -->
