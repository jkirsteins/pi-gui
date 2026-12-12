---
id: TASK-305.12
title: >-
  Discuss ends with "Here's my understanding of what you want" and high-level
  validation steps, confirmed by the user before design
status: To Do
assignee: []
created_date: '2026-12-12T11:07:34Z'
labels:
  - lifecycle
dependencies: []
references:
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/prompts/ask.md
  - >-
    backlog/tasks/task-342 -
    Cards-above-the-composer-options-toggle-on-click-send-carries-the-chosen-option-plus-typed-context-or-text-alone.md
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 383000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the lead leaves discuss as soon as it thinks the requirements are clear, and the user first sees the full shape of the work on the design approval card, after a designer has spent effort on it. A short, plain restatement of the request plus how it will be proven, confirmed before design starts, catches misunderstandings while they are cheap. This serves the parent epic's goal: the right design first, fewer review rounds. The user saw this in another agent app (screenshot shared in the thread that filed this, not stored) and liked its tone: concise, high level, user-facing, no file paths or commands.

Shape of the message, as seen (example content made up):

  **Here's my understanding of what you want:**
  For <who it is for>.
  <The goal in one sentence.>
  - <Observable behavior after the change, 3 to 5 bullets>
  Not changing: <one sentence naming what stays as it is>.
  Why: <one line>.

  **Validation**
  - <2 to 4 high-level checks in plain words, for example "Tests confirm the check blocks X in A environments" and "Tests confirm the check stays off in B environments">

Then a question card: "Does this capture what you want?" with "Yes, that's right" (work starts) and "No, needs changes" (nothing starts until it is right).

Notes:
- The lifecycle plugin runs in many repositories; this must stay generic (parent epic rule).
- The card itself, with toggling options and room for extra context, is TASK-342. This task does not depend on it; it works with today's ask_user card.
- The confirmed summary is the designer's starting point, so the scenarios and their checks should trace back to the Validation bullets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Before leaving discuss, the lead posts an understanding summary with: who it is for, the goal, 3 to 5 behavior bullets, a Not changing line, a Why line, and a Validation section
- [ ] #2 Validation lists 2 to 4 high-level checks in plain words, with no commands, file paths or scenario syntax
- [ ] #3 The lead then asks "Does this capture what you want?" on a card, and moves to design only after the user confirms
- [ ] #4 A "needs changes" answer or a typed correction leads to a revised summary and a new confirmation, not to design
- [ ] #5 The confirmed summary is passed word for word in the designer's brief
- [ ] #6 It applies to both Spec and Plan tasks
<!-- AC:END -->
