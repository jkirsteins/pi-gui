---
id: TASK-101
title: 'MCP sign-in UI polish from the PR #6 review'
status: To Do
assignee: []
created_date: '2026-12-06T15:32:56Z'
updated_date: '2026-12-13T17:28:00Z'
labels:
  - mcp
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/6
priority: low
type: enhancement
ordinal: 101000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Non-blocking findings from the code review of PR #6 (change mcp-sign-in-ui), left out of that PR on purpose. Each is small, but together they make the MCP sign-in UI more robust and its tests less dependent on timing.
- A finished sign-in to a global server is not pushed to other folders that showed that server as waiting (apps/desktop/electron/mcp/mcp-status-owner.ts around line 202), so another window can keep showing the waiting state until its next read.
- The parser that takes the authorization URL from `pi mcp login` output accepts a URL before its line has ended (mcp-status-owner.ts around line 345), so a partial chunk could produce a cut-off link.
- The "Copied" state of the Copy link button never resets (apps/desktop/src/features/settings/settings-mcp-section.tsx around line 303).
- Two tests that check no read happens wait a fixed 1.5 s (apps/desktop/tests/core/mcp-sign-in.spec.ts around lines 606 and 653). On a slow runner they could pass without proving anything.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a sign-in to a global server finishes, every window and folder that showed it as waiting shows the new state without a manual refresh
- [ ] #2 The sign-in link is taken only from a complete line of pi's output, with a unit test for output split mid-URL
- [ ] #3 The Copy link button goes back to its normal label a few seconds after copying
- [ ] #4 The two absence tests prove the read would have been seen, for example by first observing a read through the same signal, instead of relying only on a fixed wait
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:00Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
