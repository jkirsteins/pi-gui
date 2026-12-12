---
id: TASK-305.14
title: >-
  Confirmation cards show evidence: a screenshot carousel by default, plus a
  live preview link when one runs
status: To Do
assignee: []
created_date: '2026-12-12T12:37:16Z'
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
- [ ] #1 A merge card can carry screenshots, shown as a carousel the user can step through with mouse and keyboard, with each image openable at full size
- [ ] #2 A merge card can carry a live preview link that opens the running preview; a link to a preview that is not reachable is shown as unavailable rather than broken
- [ ] #3 When both are present, screenshots show first and the preview link sits next to them
- [ ] #4 Each piece of evidence shows when it was taken and which commit it shows; evidence from an older commit than the branch head is marked as outdated
- [ ] #5 The lead attaches screenshots to the merge card for work with a visible result, and attaching evidence is optional for work without one
- [ ] #6 In a client without rich card rendering, the card still lists the screenshot files and the preview link as text
- [ ] #7 End-to-end tests on the Electron app cover a merge card with screenshots only, with a preview link only, with both, and with outdated evidence
<!-- AC:END -->
