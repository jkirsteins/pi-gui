---
id: TASK-378
title: 'Rich change rows: inline-code styling also applies to code-block rows'
status: To Do
assignee: []
created_date: '2026-12-14T14:53:20Z'
labels:
  - approval-card
  - desktop
  - ux
dependencies: []
priority: low
type: bug
ordinal: 459000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #139 (TASK-305.13, change rich-approval-change-view). In apps/desktop/src/styles/main.css (around line 3409) the new `.text-change code` inline-code padding and background also match `<pre> > <code>` in rich block rows (fenced code blocks shown as whole rows on the approval card Changes tab). Code-block rows likely get inline-code padding/background inside the block. Scope the selector to inline code only (e.g. `:not(pre) > code`) and check the look on the real Electron card.

Related tasks: TASK-305.13
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A fenced code block row on the Changes tab does not get the inline-code padding and background on its inner code element
<!-- AC:END -->
