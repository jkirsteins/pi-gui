---
id: TASK-541
title: 'Desktop test fails on jk: transcript annotations Send button stays disabled'
status: To Do
assignee: []
created_date: '2026-12-29T11:01:12Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 757000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`apps/desktop/tests/core/transcript-annotations.spec.ts:58` ("adds transcript selections to chat with comments and sends them before the message") fails on a clean checkout of `origin/jk` (f7128bf33): after selections are added to the chat, `getByTestId('send')` stays disabled and `locator.click` times out after 30 s (line 176). The other 5 tests in the file pass.

Found during the phone image viewing task (PR #304), where it fails the same way. Either the test or the composer's send enabling for annotation-only drafts regressed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 transcript-annotations.spec.ts passes on jk, and sending a message with transcript selections works in the app
<!-- AC:END -->
