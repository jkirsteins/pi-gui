---
id: TASK-447
title: Fix stale prop comments left by the removed MCP send block in the composer
status: To Do
assignee: []
created_date: '2026-12-21T14:34:40Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 593000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #202 (mcp-block-only-on-use): composer-panel.tsx:72 and hooks/use-session-composer.tsx:67 (apps/desktop/src/features/conversation/) keep the comments of the deleted MCP send-block props, now attached to unrelated props.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each comment at those places describes the prop it sits on
<!-- AC:END -->
