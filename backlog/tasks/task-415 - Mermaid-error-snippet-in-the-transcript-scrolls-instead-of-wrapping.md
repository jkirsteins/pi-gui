---
id: TASK-415
title: Mermaid error snippet in the transcript scrolls instead of wrapping
status: To Do
assignee: []
created_date: '2026-12-16T09:41:41Z'
labels:
  - desktop
  - renderer
  - ux
dependencies: []
priority: low
type: bug
ordinal: 506000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a review NOTE on PR #161 (OpenSpec change validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc, head 87f196c6), which adds a Mermaid parse check for card tools and a validate_mermaid tool. Not fixed there because it is not blocking.

.message__mermaid-error-where is a pre inside .message__content, so `.message__content pre` (higher specificity, apps/desktop/src/styles/timeline.css:845) gives it the code-block background, border, padding and `white-space: pre-wrap; overflow-wrap: anywhere`. A long snippet wraps, which moves the caret out of line with the column it marks. The change's design (Decision 8) says the snippet scrolls.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A long Mermaid error snippet scrolls sideways inside its block and the caret line stays aligned with the column it marks
<!-- AC:END -->
