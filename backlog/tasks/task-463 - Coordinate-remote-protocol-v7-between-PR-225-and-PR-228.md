---
id: TASK-463
title: 'Coordinate remote protocol v7 between PR #225 and PR #228'
status: To Do
assignee: []
created_date: '2026-12-23T17:40:36Z'
labels: []
dependencies: []
priority: medium
type: task
ordinal: 612000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From review of PR #228 (phone thread model picker, protocol v7 = thread model options/picks). Open draft PR #225 also claims protocol v7 (desktop deduplicates retried starts). Whichever merges second must move to v8 and update SUPPORTED_VERSIONS, the *_SINCE_VERSION constant, generated types, README and version tests, so a desktop and phone never disagree on what v7 means.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The two features use distinct protocol versions on jk
- [ ] #2 Version negotiation tests cover both features' versions
<!-- AC:END -->
