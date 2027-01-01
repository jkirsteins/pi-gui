---
id: TASK-584.10
title: >-
  Spike: compile an iOS app on a Linux server with xtool, as a compile check for
  agents
status: To Do
assignee: []
created_date: '2027-01-01T19:24:03Z'
labels:
  - ios
  - server
dependencies: []
references:
  - https://github.com/xtool-org/xtool
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: low
type: spike
ordinal: 846000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I have iOS apps and I'd love to work on them offloading a lot of stuff to the server and keep only macOS specific work on the laptop." and, on xtool: "xtool sounds good I'd like to do a spike at some point."

On a Linux server, Swift code that uses Apple's frameworks cannot be compiled today, so an agent there learns of a compile error only from a Mac (TASK-584.5). xtool (https://github.com/xtool-org/xtool) builds an iOS app from a Swift package on Linux, with an SDK taken from a downloaded Xcode. If that works for the user's apps, an agent on the server gets a compile check in its own loop, and the Mac is needed only for the simulator, UI tests, signing and upload.

What is known, from search summaries read on 2027-01-01 and not from the full pages (backlog doc-6, section 16):
- xtool runs on Linux, builds a Swift package into an iOS app, and signs and installs it on a device.
- Its SDK step unpacks an Xcode download, so an Apple account and that download are needed.
- It runs no simulator and no unit tests on Linux. An older forum post called the underlying SDK work experimental.
- Its README says version 2.0 is in beta and adds building Xcode projects.

Not checked, and the first thing to settle: what Apple's licence for Xcode and its SDKs says about use on a machine that is not made by Apple. Read the licence text and put its words in the report. Whether to go on after that is a decision for the user.

This is a spike. It ends with a report and a recommendation, not with a feature.

Read TASK-584 and doc-6 (sections 16 and 17) before starting. It belongs to milestone 3 but nothing waits for it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The report quotes what Apple's licence for Xcode and its SDKs says about use on a machine not made by Apple, and the user decided whether to go on
- [ ] #2 On a Linux machine, xtool was tried on pi-gui's own iOS app and on one other iOS app of the user, and the report says for each whether it compiles, how long it takes, and what fails
- [ ] #3 The report says whether a compile error in code that uses SwiftUI or UIKit is reported on Linux the way Xcode reports it
- [ ] #4 The report says what setup the server needs, including the Xcode download and the Apple account
- [ ] #5 The report ends with a recommendation: use it as a compile check on a Linux host, do not use it, or what must change first
<!-- AC:END -->
