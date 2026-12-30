---
id: TASK-305.14
title: >-
  Confirmation cards show evidence: a screenshot carousel by default, plus a
  live preview link when one runs
status: Done
assignee: []
created_date: '2026-12-12T12:37:16Z'
updated_date: '2026-12-30T08:44:40Z'
labels:
  - lifecycle
  - approval-card
  - desktop
  - ux
dependencies: []
references:
  - >-
    backlog/tasks/task-142 -
    Offer-to-merge-a-ready-pull-request-from-a-question-card.md
  - >-
    backlog/tasks/task-250 -
    Managed-background-processes-a-tool-to-start-long-running-processes-with-a-UI-to-see-and-stop-them.md
  - >-
    backlog/tasks/task-244.2 -
    Task-tabs-in-the-right-side-panel-Preview-Flow-PR-checklist-....md
  - >-
    backlog/tasks/task-346 -
    Epic-browser-assistant-the-agent-drives-a-visible-browser-logs-in-with-one-time-approved-credentials-and-hands-off-to-the-user-when-needed.md
parent_task_id: TASK-305
priority: high
type: feature
ordinal: 400000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when the user is asked to confirm something (most of all, merging a pull request), the card shows only text. For visible work such as a landing page, the user cannot judge the result from text. They have to check out the branch, start a dev server, or open the PR on GitHub to find screenshots. Showing evidence on the card itself makes the decision quick and well-founded, which serves the parent epic's goal of cheaper approvals.

What the user asked for:
- Cards that need human confirmation can carry evidence: screenshots, a link to a live preview (for example a running dev server), or both.
- Screenshots shown in a carousel are the default. They give a quick overview for most tasks, without starting anything.
- A live preview is an addition, for when the user wants to click around.
- Example: building a landing page, the merge card shows screenshots of the page (for example desktop and mobile) and, if a dev server runs, a link to open it.

Notes for the design:
- Which cards get evidence first: the merge card for sure; design approval (mockups) and amendment cards may follow.
- Evidence must show the final code on the branch, and say when it was taken, so the user is not misled by stale images.
- The lifecycle plugin runs in many repositories (parent epic rule): it attaches evidence in a generic way (image files and an optional URL), and pi-gui renders the carousel. In a client without that, the card still names the files and the link.
- Where the implementer or reviewer produce screenshots today, those can be reused (UI checks already take screenshots in this repo).

Related: TASK-142 (merge card, Done), TASK-342 (unified card behavior), TASK-305.13 (readable change view on approval cards), TASK-244 / TASK-244.2 (screenshots and Preview tab candidates in the right side panel), TASK-250 (managed background processes, for a dev server that stays up), TASK-346 (browser assistant, a visible browser in the side panel).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The lead's instructions say: for work with a visible result, put screenshots of the final code in the merge summary as markdown images, each with a caption that says what it shows, which commit and when it was taken; optional for work without a visible result
- [x] #2 The lead's instructions say: when a live preview runs, check that it answers and add its link after the screenshots
- [x] #3 The instructions for the worker that takes the screenshots say when to take them, where to keep them and to report their paths to the lead
- [x] #4 Embedded images do not count toward the 800 character limit of the set_stage summary; longer text is still refused
- [x] #5 The merge card gets the summary with its screenshots and preview link unchanged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: merge-card-screenshots. On 2026-12-30 the user chose to use the inline images and full-size viewer the app already has, instead of a new evidence carousel. Dropped: a new carousel component, automatic outdated marks, automatic unavailable marks for previews, and new Electron end-to-end tests for them. They come back when an old screenshot misleads someone or dead preview links prove to be a problem.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #321: https://github.com/jkirsteins/pi-gui/pull/321
<!-- SECTION:FINAL_SUMMARY:END -->
