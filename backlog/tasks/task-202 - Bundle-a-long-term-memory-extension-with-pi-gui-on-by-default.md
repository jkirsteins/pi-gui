---
id: TASK-202
title: Bundle a long-term memory extension with pi-gui, on by default
status: To Do
assignee: []
created_date: '2026-12-07T09:07:11Z'
labels:
  - memory
  - desktop
  - extensions
dependencies: []
references:
  - https://www.npmjs.com/package/pi-hermes-memory
  - https://github.com/chandra447/pi-hermes-memory
  - https://www.npmjs.com/package/pi-memory
  - https://github.com/vectorize-io/hindsight
  - plugins/lifecycle
  - apps/desktop/electron-builder.yml
documentation:
  - >-
    backlog/docs/doc-1 -
    Agent-memory-for-pi-gui-options-and-pi-hermes-memory-spike-2026-12-06.md
priority: medium
type: feature
ordinal: 199000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: neither pi nor pi-gui remembers anything across threads. Preferences, project conventions, corrections and past decisions have to be restated in every new thread, or hand-written into AGENTS.md. The user wants pi-gui to ship with long-term memory that works out of the box.

Constraints the user set (2026-12-06):
- Bundled with pi-gui and enabled by default; no separate server to install or run (rules out Hindsight, Basic Memory and other MCP servers).
- Use an existing, widely used memory implementation; do not write our own.
- Must not make the app feel slow: synchronous work on Electron's main process is the main worry.

Current leaning, not yet decided: the pi extension `pi-hermes-memory` (MIT, ~36k npm downloads/month). It gives automatic learning (background review, correction capture, flush before compaction and at shutdown), global and per-project memory in Markdown, and SQLite full-text search over memories and all past sessions. Alternative: `pi-memory` (most used, zero dependencies, less automatic). A spike on 2026-12-06 measured pi-hermes-memory under pi-gui's Electron runtime: the native SQLite module loads without a rebuild; with `quickCheckOnOpen: false` and `lazyInitialization: true`, new threads block the main thread 15-60ms; the extension's first load blocks ~1.3s once per app start; indexing past sessions blocks 0.3-2s per startup until done (one-time). Full options comparison, extension details, spike setup and numbers, and proposed defaults are in backlog doc-1.

Decisions still open: which extension; policy-only vs injected memory; which model runs background learning and how its cost is shown or controlled; whether skill extraction stays off; how users turn memory off; whether to precompile the extension; the `pi -p` fallback, which runs whatever `pi` is on PATH; whether to wait for TASK-147.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The memory extension to bundle and its default settings are chosen and recorded in this task's notes, with the reasons
- [ ] #2 A fresh pi-gui install has long-term memory active in new threads without the user installing or configuring anything
- [ ] #3 A fact saved to memory in one thread is available in a new thread of the same project after an app restart, proven on the real Electron surface
- [ ] #4 Starting a new thread with memory enabled adds no main-thread stall over 100ms after the first thread of the app session, measured with a check that fails above the limit
- [ ] #5 Background model calls made by the memory extension use a documented model choice, and the user can turn memory off in Settings
- [ ] #6 Memory works for users who do not have the pi CLI installed on PATH
- [ ] #7 Where memory is stored and how to inspect, edit or clear it is documented for users
<!-- AC:END -->
