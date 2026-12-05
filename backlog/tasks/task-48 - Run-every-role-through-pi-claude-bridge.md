---
id: TASK-48
title: Run every role through pi-claude-bridge
status: Done
assignee: []
created_date: '2026-12-05T19:20:34Z'
updated_date: '2026-12-05T19:20:35Z'
labels:
  - plugin
  - lifecycle
milestone: m-0
dependencies: []
priority: high
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked that Claude usage from pi never be billed to paid extra usage. pi-claude-bridge 0.13.2 runs Claude Code through Anthropic's Agent SDK with Claude Code's own sign-in, which counts against the plan. Every role's model moved from the anthropic provider to claude-bridge; pi's default model is claude-bridge/claude-opus-5-5 at high effort.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. roles.json and ~/.pi/agent/settings.json use claude-bridge. Verified independently: a bridge call and a native call were both counted against the seven-day plan window with overage 'rejected' (reason out_of_credits), while pi 1.4.0 was refused. Verified in the dev build and in the packaged app: lead, implementer and verifier all ran on claude-bridge models.
<!-- SECTION:FINAL_SUMMARY:END -->
