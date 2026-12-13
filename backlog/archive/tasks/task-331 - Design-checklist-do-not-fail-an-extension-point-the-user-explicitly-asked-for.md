---
id: TASK-331
title: 'Design checklist: do not fail an extension point the user explicitly asked for'
status: To Do
assignee: []
created_date: '2026-12-11T16:23:29Z'
updated_date: '2026-12-13T17:37:01Z'
labels:
  - lifecycle
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/93
  - plugins/lifecycle/src/gate-agent.ts
  - plugins/lifecycle/prompts/designer.md
priority: low
type: enhancement
ordinal: 361000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #93 (TASK-172, change designer-defaults-to-mvp-scope), a NOTE finding.

PR #93 adds an item to CHECKLISTS.design in `plugins/lifecycle/src/gate-agent.ts` (around line 19): every requirement serves the proposal's why, and nothing is added for later, as a hypothetical or as an extension point. The same PR tells the designer (`plugins/lifecycle/prompts/designer.md` around line 10) to keep binding items (the user's explicit words or the backlog task's acceptance criteria) even when they look non-MVP. So if the user explicitly asks for an extension point, the designer keeps it, but the checklist model may fail the change for it. Not reproduced with a model run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A change whose proposal states that the user explicitly asked for an extension point is not failed by the design checklist for that extension point
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:01Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
