---
id: TASK-360.54
title: >-
  App Review without demo mode: public desktop download, demo video, and a
  hosted paired desktop with a review pairing code
status: To Do
assignee: []
created_date: '2026-12-26T16:00:04Z'
labels:
  - ios
  - release
  - remote
dependencies: []
parent_task_id: TASK-360
priority: high
type: task
ordinal: 692000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-473.5 (epic TASK-473) retired the phone's demo mode entirely, at the user's request. The "Try demo" path was how Apple's reviewers could use the app without a pi-gui desktop (docs/remote-architecture.md decision 8). Without it, a reviewer sees only a pairing screen, which risks rejection. The user's plan (2026-12-26):
- Package the desktop app and make it publicly available, so reviewers can install it.
- Provide a video showing how the phone app works with the desktop (pair, open a thread, send a message, answer a card), linked in the App Review notes.
- Host a desktop for the reviewers and give them a pairing code in the App Review notes.
Open points to decide with the user: how the review pairing code stays valid for the whole review (pairing codes are one-time and short-lived today); where the hosted desktop runs and what it costs; which model provider it uses so threads really run, and its spending limit; who records the video.
Related tasks: TASK-360.14 (iOS app released on the App Store), TASK-473.5 (retire demo mode), TASK-102 (rebrand).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The packaged desktop app can be downloaded publicly
- [ ] #2 A video showing pairing and a working thread is linked in the App Review notes
- [ ] #3 A hosted desktop stays paired and reachable, and a pairing code that works for the whole review is in the App Review notes
<!-- AC:END -->
