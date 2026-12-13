---
id: TASK-324
title: >-
  Rework test "the approved copy holds the text the card showed" should check
  the Specs outline
status: To Do
assignee: []
created_date: '2026-12-11T12:24:09Z'
updated_date: '2026-12-13T17:36:35Z'
labels:
  - lifecycle
  - approval-card
  - tests
dependencies:
  - TASK-297
references:
  - plugins/lifecycle/test/lifecycle-rework.test.ts
priority: low
type: bug
ordinal: 346000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Open BLOCKING review finding from TASK-297 (PR #74, change `rework-approval-delta`). The user accepted the PR with it open and asked for it to be filed.

The scenario "The copy holds the text the card showed" (spec design-gate) is checked by `plugins/lifecycle/test/lifecycle-rework.test.ts` test "the approved copy holds the text the card showed". Around line 180 it asserts the linked spec's text ("The system SHALL greet.") only in the Specs tab's fallback markdown. The desktop app shows the tab's outline when it is present (apps/desktop/src/features/extensions/question-card.tsx:178-183). The reviewer blanked every requirement body in the Specs outline, kept the markdown, and the named check still passed.

Fix: also assert that the Specs tab outline's requirement text contains the linked text.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The named check fails when the Specs tab outline does not contain the linked spec's requirement text
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:35Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
