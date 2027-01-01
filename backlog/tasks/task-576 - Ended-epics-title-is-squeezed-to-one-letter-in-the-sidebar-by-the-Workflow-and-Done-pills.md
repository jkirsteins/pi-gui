---
id: TASK-576
title: >-
  Ended epic's title is squeezed to one letter in the sidebar by the Workflow
  and Done pills
status: To Do
assignee: []
created_date: '2027-01-01T05:51:22Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 821000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: at the default sidebar width, the row of an ended epic (a workflow thread whose title stage is Done, Merged or Closed) shows two pills, "Workflow" and the ending, after its title. They leave room for about one letter of the title, so the user cannot tell which epic it is.

Found in the task "No stage pill on workflow threads" (pull request https://github.com/jkirsteins/pi-gui/pull/340), in a screenshot of the real app. It was so before that change. That task removes the stage pill only while an epic runs; the user confirmed that an ended epic still shows how it ended next to "Workflow".

The user's related words: "Why does the phone show two pills on workflow threads? [...] it makes no sense."

Where: the row in apps/desktop/src/features/threads/sidebar.tsx and its styles in apps/desktop/src/styles/sidebar.css (.session-row__workflow, .session-row__stage).

Proposals, not binding: show only the ending pill on an ended epic, or move the pills to the progress line.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At the default sidebar width, an ended epic's row shows enough of its title to recognise it
<!-- AC:END -->
