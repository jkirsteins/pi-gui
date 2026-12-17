---
id: TASK-418
title: 'Mermaid check: one worker per tool call, not one per field'
status: To Do
assignee: []
created_date: '2026-12-16T09:41:41Z'
labels:
  - desktop
  - performance
  - lifecycle
dependencies: []
priority: low
type: enhancement
ordinal: 509000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #161 (OpenSpec change validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc, head 87f196c6), which adds a Mermaid parse check for card tools and a validate_mermaid tool. Not fixed there because it is not blocking.

mermaidRefusal in plugins/lifecycle/extensions/lifecycle.ts calls checkMermaid once per field, and each call starts a worker that loads Mermaid (about 0.3 s). A set_stage call whose understanding, summary and reason all hold diagrams loads Mermaid three times in a row. Check all fields of one call in one worker. May be covered already if PR #161's review fix checks the composed card text in one call.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A card tool call with diagrams in several fields starts at most one Mermaid check worker
<!-- AC:END -->
