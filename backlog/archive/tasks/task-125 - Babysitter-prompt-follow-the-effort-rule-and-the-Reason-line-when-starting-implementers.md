---
id: TASK-125
title: >-
  Babysitter prompt: follow the effort rule and the Reason line when starting
  implementers
status: To Do
assignee: []
created_date: '2026-12-06T18:44:47Z'
updated_date: '2026-12-13T17:23:19Z'
labels:
  - lifecycle
milestone: m-1
dependencies: []
references:
  - plugins/lifecycle/prompts/babysitter.md
  - plugins/lifecycle/prompts/lead.md
priority: high
type: bug
ordinal: 125000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #23 (TASK-116). plugins/lifecycle/prompts/babysitter.md:23 tells the babysitter to start implementers with `Effort: <effort>` but has no effort rule and does not mention the `Reason:` line. Since PR #23 the plugin refuses a brief whose effort is above the role's default without a `Reason:` line, so a babysitter that picks `high` for an implementer gets a blocked thread. The babysitter should follow the same rule as the lead (medium by default, raise only after skipped work, with a Reason line).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 babysitter.md gives the same implementer effort rule as lead.md, including the Reason line for effort above the role's default
- [ ] #2 A named test in plugins/lifecycle/test/prompts.test.ts checks it
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:19Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. babysitter.md no longer starts implementers; it hands fixes to the lead.

---
<!-- COMMENTS:END -->
