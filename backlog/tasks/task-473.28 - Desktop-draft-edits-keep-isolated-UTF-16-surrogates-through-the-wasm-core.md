---
id: TASK-473.28
title: 'Desktop draft edits: keep isolated UTF-16 surrogates through the wasm core'
status: In Progress
assignee: []
created_date: '2026-12-26T20:40:44Z'
updated_date: '2026-12-29T08:50:43Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: keep-split-emoji-in-drafts. Decided by the user: the core stays UTF-8; the window keeps the first half of an emoji in the text box until the second half arrives. UTF-16 through the core was dropped, because a half with no partner is not a readable character. Such a half is still saved as U+FFFD.
<!-- SECTION:NOTES:END -->
