---
id: TASK-124
title: 'lead.md: Reason line rule renders as part of the last effort bullet'
status: To Do
assignee: []
created_date: '2026-12-06T18:44:47Z'
updated_date: '2026-12-13T17:40:38Z'
labels:
  - lifecycle
dependencies: []
references:
  - plugins/lifecycle/prompts/lead.md
priority: low
type: bug
ordinal: 124000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #23 (TASK-116). In plugins/lifecycle/prompts/lead.md (Build section), the line "An effort above the role's default needs a second line, `Reason: ...`" is indented 4 spaces (Prettier forces it), so in Markdown it reads as part of the last bullet ("...ask the user") instead of a rule for all efforts. Move it so it stands on its own, for example as its own bullet in the effort list, and keep the prompts.test.ts checks passing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Reason line rule in lead.md is not nested under the last effort bullet after pnpm format
- [ ] #2 The existing prompts.test.ts tests for the lead's effort rule still pass
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:38Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
