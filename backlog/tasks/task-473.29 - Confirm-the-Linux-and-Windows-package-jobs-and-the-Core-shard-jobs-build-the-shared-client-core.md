---
id: TASK-473.29
title: >-
  Confirm the Linux and Windows package jobs and the Core shard jobs build the
  shared client core
status: To Do
assignee: []
created_date: '2026-12-26T20:40:47Z'
labels:
  - ci
  - desktop
dependencies: []
parent_task_id: TASK-473
priority: medium
ordinal: 695000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #270 (TASK-473.17, change shared-client-core, slice A of the shared client core). Building the desktop app now needs Rust and wasm-bindgen-cli. Only the four Fork CI jobs ran on the draft PR: Ubuntu pnpm check passed through build:shared. The Linux and Windows packaging jobs (the Windows path uses wasm-bindgen.exe) and the Core shard jobs did not run, so those end-to-end paths are unconfirmed. Run them and fix any failure.
<!-- SECTION:DESCRIPTION:END -->
