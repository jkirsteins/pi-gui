---
id: TASK-45
title: Gate check honours its effort setting
status: To Do
assignee: []
created_date: '2026-12-05T19:20:12Z'
labels:
  - plugin
  - gates
milestone: m-1
dependencies: []
priority: low
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding (minor). extensions/lifecycle.ts passes reasoningEffort to modelRegistry.complete; that is not an option the Anthropic adapter reads, and the cast hides it, so the gate check runs at default effort. Check what the claude-bridge provider accepts and pass effort in the supported way.
<!-- SECTION:DESCRIPTION:END -->
