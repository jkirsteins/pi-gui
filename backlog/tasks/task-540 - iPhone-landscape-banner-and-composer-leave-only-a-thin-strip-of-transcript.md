---
id: TASK-540
title: 'iPhone landscape: banner and composer leave only a thin strip of transcript'
status: To Do
assignee: []
created_date: '2026-12-29T10:53:27Z'
labels:
  - ios
dependencies: []
priority: medium
type: bug
ordinal: 756000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On an iPhone in landscape, the thread screen's top banner and the bottom composer take most of the height, so only a thin strip of the transcript is visible. Image placeholders and messages are mostly hidden behind the composer. The full-screen image viewer is not affected.

Found while taking screenshots for the phone image viewing task (PR #304, OpenSpec change phone-image-viewing). Screenshots of the held image and progress bar in landscape show the problem.

Related tasks: TASK-360 (iOS companion app epic), TASK-360.31 (iOS layout foundation).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On an iPhone in landscape, the thread screen shows enough transcript to read a message and see an inline image placeholder
<!-- AC:END -->
