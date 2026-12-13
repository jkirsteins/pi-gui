---
id: TASK-144
title: >-
  Lifecycle prompts: make the read-only lead's exceptions and spike rule
  consistent
status: To Do
assignee: []
created_date: '2026-12-06T19:57:29Z'
updated_date: '2026-12-13T17:29:57Z'
labels:
  - lifecycle
dependencies: []
priority: medium
type: bug
ordinal: 144000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #26 (change designer-role-readonly-lead), which made the lead read-only and added a designer role.

1. plugins/lifecycle/prompts/lead.md:3 says the lead never changes files, including through bash (`git commit`). That contradicts lead.md Monitor step 3, which has the lead run `git -C <primary checkout> pull --no-rebase` and `push`, and no-backlog.md, which has the lead fall back to `backlog task create` through bash. The user decided the lead keeps merging and the backlog tools, so the intro should name these as exceptions.
2. always.md rule 5 and lead.md Discuss ("Test assumptions instead of listing them") still tell the lead to run spikes, but the lead can no longer write any file, scratch files included. Spikes now belong to the designer, so the lead's wording should say to have the designer test them.
3. lead.md:20 "If any of them says no, fix the cause" is left over from when the lead wrote the spec. It should say to send the failure or rejection to the designer thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 lead.md names merging (including the primary checkout pull/push) and the backlog tools as the exceptions to the read-only rule
- [ ] #2 always.md and lead.md no longer tell the lead to run spikes itself; spikes are the designer's job
- [ ] #3 lead.md tells the lead to send design gate failures and rejections to the designer instead of fixing them
- [ ] #4 Prompt tests in plugins/lifecycle/test/prompts.test.ts cover each point
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:57Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
