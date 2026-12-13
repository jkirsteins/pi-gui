---
id: TASK-160
title: >-
  Drop pi-gui's pi-claude-bridge patch by getting an executable override
  upstream
status: To Do
assignee: []
created_date: '2026-12-06T21:40:53Z'
updated_date: '2026-12-13T17:24:03Z'
labels: []
dependencies:
  - TASK-158
priority: low
type: chore
ordinal: 158000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
pi-gui bundles pi-claude-bridge without the Agent SDK's 309 MB native `claude` binary and points the bridge at the user's installed `claude` (change bundle-claude-bridge, TASK-158). The bridge only reads an executable path from the user's `claude-bridge.json`, so pi-gui carries a pnpm patch that makes `bundledClaudeExecutable()` return `process.env.PI_GUI_CLAUDE_EXECUTABLE` first. The patch has to be redone on every bridge upgrade. Upstream support for an environment variable (or another documented override) in https://github.com/elidickinson/pi-claude-bridge would let pi-gui drop it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An issue or pull request proposing an executable override is open on elidickinson/pi-claude-bridge
- [ ] #2 Once a bridge release supports it, pi-gui uses the upstream override and the patch under patches/ is removed
- [ ] #3 The bundled-claude-bridge driver tests still pass without the patch
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:03Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. Upstream contributions are not being pursued; the patch stays local.

---
<!-- COMMENTS:END -->
