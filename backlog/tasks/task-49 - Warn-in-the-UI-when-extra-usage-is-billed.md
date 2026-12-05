---
id: TASK-49
title: Warn in the UI when extra usage is billed
status: Done
assignee: []
created_date: '2026-12-05T19:20:36Z'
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
