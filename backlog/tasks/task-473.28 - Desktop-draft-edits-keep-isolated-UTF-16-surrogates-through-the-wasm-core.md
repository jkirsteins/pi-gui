---
id: TASK-473.28
title: 'Desktop draft edits: keep isolated UTF-16 surrogates through the wasm core'
status: To Do
assignee: []
created_date: '2026-12-26T20:40:44Z'
labels:
  - desktop
dependencies: []
parent_task_id: TASK-473
priority: medium
ordinal: 694000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #270 (TASK-473.17, change shared-client-core, slice A of the shared client core). crates/pi-client-wasm/src/lib.rs takes a Rust UTF-8 string for desktop draft edits, so an isolated UTF-16 surrogate becomes U+FFFD instead of round-tripping as it did in TypeScript. Repro: node /tmp/pi-pr270-draft-repro.mjs text. No ordinary UI path that creates such input was verified. Decide whether to keep the text as UTF-16 at the binding, or confirm that no input path can produce it.
<!-- SECTION:DESCRIPTION:END -->
