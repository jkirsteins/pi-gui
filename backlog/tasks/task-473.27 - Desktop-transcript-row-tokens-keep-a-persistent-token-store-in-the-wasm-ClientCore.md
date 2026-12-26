---
id: TASK-473.27
title: >-
  Desktop transcript row tokens: keep a persistent token store in the wasm
  ClientCore
status: To Do
assignee: []
created_date: '2026-12-26T20:40:32Z'
labels:
  - desktop
  - architecture
dependencies: []
parent_task_id: TASK-473
priority: medium
ordinal: 693000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #270 (TASK-473.17, change shared-client-core, slice A of the shared client core). crates/pi-client-wasm/src/client.rs creates a temporary transcript for each desktop patch, and the renderer keeps its base in TypeScript. The native suite uses a persistent token store that the wasm class never feeds. This differs from the spec statement that the desktop core holds its row tokens. No behaviour regression was found. Make the wasm ClientCore hold the row tokens persistently so the window and the phone share one transcript store.
<!-- SECTION:DESCRIPTION:END -->
