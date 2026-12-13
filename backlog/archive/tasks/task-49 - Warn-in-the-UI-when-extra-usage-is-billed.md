---
id: TASK-49
title: Warn in the UI when extra usage is billed
status: Done
assignee: []
created_date: '2026-12-05T19:20:36Z'
updated_date: '2026-12-05T19:20:37Z'
labels:
  - plugin
  - ux
  - safety
milestone: m-0
dependencies: []
priority: high
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
If a response is ever billed to extra usage (usage credits) instead of the plan, it must be visible. The plugin reads Anthropic's plan-usage headers on every response (the bridge rebuilds them from Claude Code's rate-limit events) and treats an overage claim, or a reached plan limit with overage allowed, as extra usage.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. extensions/usage-warning.ts, src/usage.ts and src/dock.ts. While extra usage is billed the thread's status line starts with 'WARNING: extra usage is being billed' and one red notice naming the model stays in the transcript; both clear when responses count against the plan again. Real overage could not be produced (the account has no credits), so the UI was verified with PI_LIFECYCLE_FAKE_EXTRA_USAGE=1. Screenshot: Pi Setup/attachments/extra-usage-warning.png.
<!-- SECTION:FINAL_SUMMARY:END -->
