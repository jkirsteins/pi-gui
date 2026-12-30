---
id: TASK-414
title: >-
  Make the validate-mermaid-diagrams OpenSpec files pass Prettier without
  changing the asserted error text
status: To Do
assignee: []
created_date: '2026-12-16T09:41:41Z'
labels:
  - openspec
  - linting
dependencies: []
priority: low
type: chore
ordinal: 505000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #161 (OpenSpec change validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc, head 87f196c6), which adds a Mermaid parse check for card tools and a validate_mermaid tool. Not fixed there because it is not blocking.

`prettier --check` fails on openspec/changes/validate-mermaid-diagrams/design.md and both spec.md files (after archive: the matching files in openspec/specs). `prettier --write` would collapse the double space in "...ounter; remember key  else later connec", which is part of the exact Mermaid error text the scenarios assert. Put such strings in code spans so the files can be formatted without changing the contract. Related tasks: TASK-268 (keep pnpm format:check green on jk).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 prettier --check passes on the transcript-diagrams and mermaid-checks spec files and the archived design.md, and the asserted error text is unchanged
<!-- AC:END -->
