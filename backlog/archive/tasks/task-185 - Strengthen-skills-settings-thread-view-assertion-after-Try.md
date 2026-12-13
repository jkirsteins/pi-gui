---
id: TASK-185
title: Strengthen skills-settings thread-view assertion after Try
status: To Do
assignee: []
created_date: '2026-12-06T23:21:16Z'
updated_date: '2026-12-13T17:32:07Z'
labels:
  - desktop
  - tests
dependencies: []
priority: low
type: chore
ordinal: 183000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #42 (simplify-sidebar-nav). In apps/desktop/tests/core/skills-settings.spec.ts (around line 48), after clicking "Try" on a skill the test used to assert the sidebar "Threads" button was visible. Because that button no longer exists, PR #42 replaced the check with "skills-surface has count 0". That is weaker. Asserting that the desktop state's activeView is "threads" (for example via getDesktopState) would keep the original meaning.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 skills-settings.spec.ts asserts activeView is "threads" after clicking Try, in addition to the existing composer assertion
- [ ] #2 skills-settings.spec.ts passes when run on its own
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:07Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
