---
id: TASK-458
title: Format-check OpenSpec Markdown without changing literal text
status: To Do
assignee: []
created_date: '2026-12-23T09:00:47Z'
labels:
  - tooling
dependencies: []
priority: low
type: chore
ordinal: 606000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
PR #212 (TASK-395) added /openspec/**/*.md to .prettierignore, because Prettier's Markdown rewrite changes meaning: it strips spaces inside code spans (for example the expected text `Some ` or ` | `) and joins words around escaped backticks. OpenSpec Markdown, including future files, is now not format-checked. Find a way to check it without damage, for example Prettier options, a narrower ignore, or a custom check.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 OpenSpec Markdown is format-checked again, and no literal code span text changes
<!-- AC:END -->
