---
id: TASK-524
title: >-
  Phone can wait forever when the relay never admits it or a connected desktop
  never answers
status: To Do
assignee: []
created_date: '2026-12-28T09:49:02Z'
labels:
  - ios
  - remote
  - bug
dependencies: []
priority: low
type: bug
ordinal: 734000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.13 designer (epic TASK-473) while adding a 10 s limit to connection attempts that never open. Two later connection steps have no time limit, when the network works but the other side does not answer:
1. The relay never admits the phone, for example when Apple's App Attest check hangs on the phone.
2. The desktop is connected to the relay but never answers the phone, for example a frozen pi-gui that still holds its connection.
In both cases the phone can wait without end; closing and reopening the app starts a new attempt. Read in code only, not reproduced. It exists today; TASK-473.13 does not make it worse. Messages sent meanwhile wait and are not lost.
Scope: reproduce each case first. Then give each step a time limit that cannot stop a slow but valid App Attest check during pairing (measure it first), and show the user what is happening.
Related tasks: TASK-473.13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each case is reproduced, or recorded as not reproducible with the evidence
- [ ] #2 With the relay never admitting or the desktop never answering, the phone leaves the stuck state within a set time and tells the user, without breaking a slow valid pairing
<!-- AC:END -->
