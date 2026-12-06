---
id: TASK-178
title: Harden the Claude bridge packaged and switched-off tests
status: To Do
assignee: []
created_date: '2026-12-06T22:48:25Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: low
type: chore
ordinal: 176000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #34 (bundle-claude-bridge, TASK-158). apps/desktop/tests/production/packaged-claude-bridge.spec.ts looks for Agent SDK platform packages only in `<app>/node_modules/@anthropic-ai`, but the scenario says none "inside the app". The second launch in "no Claude Code badge while the bridge is switched off" (apps/desktop/tests/core/claude-code-check.spec.ts) asserts `toHaveCount(0)` with no positive sign that the renderer has the check result yet.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The packaged test searches the whole app.asar and app.asar.unpacked for claude-agent-sdk-<platform> packages
- [ ] #2 The switched-off test waits for a known check state (for example off) before asserting there is no badge
<!-- AC:END -->
