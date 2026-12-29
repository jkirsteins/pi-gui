---
id: TASK-498
title: 'UI app name guard: tighten allowlist exceptions'
status: To Do
assignee: []
created_date: '2026-12-26T15:10:16Z'
labels:
  - desktop
  - guard
dependencies: []
priority: low
ordinal: 689000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #269 review (TASK-473.21, change remove-pi-gui-ui-strings). The guard scripts/check-ui-app-name.mjs follows design Decision 3, but a reviewer probe showed its approved exceptions let some user-visible "pi-gui" text through: `Restart pi-gui:now` in JSX (name-token exception), `serviceName: "pi-gui"` when rendered as a label, and a new thrown error in an excluded model-only workflow file. Consider narrowing these exceptions without false hits on identifiers, storage keys and model-only prompts. Related tasks: TASK-473.21, TASK-102.
<!-- SECTION:DESCRIPTION:END -->
