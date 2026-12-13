---
id: TASK-33
title: Driver unit test for the live session name and model refresh
status: To Do
assignee: []
created_date: '2026-12-05T18:05:56Z'
updated_date: '2026-12-13T17:23:56Z'
labels:
  - fork
milestone: m-1
dependencies:
  - TASK-3
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - packages/pi-sdk-driver/src/session-supervisor.ts
priority: medium
type: task
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the one fork patch so far, the live refresh of a session name and model set by an extension, was verified by before and after runs of the app, not by a unit test. The build ledger accepted that to keep moving and recorded this follow-up: "Backlog: add a driver unit test." Without a test, an upstream merge that touches the same code could silently undo the patch, and role names and model chips in the sidebar would go stale again until restart.

The patch: commit `0d02b5d` adds `adoptSessionNameAndConfig(record)` to `SessionSupervisor` in `packages/pi-sdk-driver/src/session-supervisor.ts`. It copies the session's trimmed name into the record's title when the name is not empty, and re-derives the record's config (model and thinking level) with `deriveSessionConfig(session.sessionManager)`. It is called in two places: when a run starts (the `agent_start` case of `mapAgentEvent`) and when the run settles.

Where the test goes: the driver's tests are `test/**/*.test.mts` in `packages/pi-sdk-driver`, run by `pnpm --filter @pi-gui/pi-sdk-driver test` (`tsc` then `node --test`), and are part of `pnpm check` through the baseline lane.

Cases to cover:
- a session name set before the run starts becomes the record's title at run start;
- a model and thinking level changed before the run starts show in the record's config at run start;
- a change made during the run shows when the run settles;
- an empty or missing session name leaves the existing title alone.

A test also makes the patch easier to offer upstream.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test file under packages/pi-sdk-driver/test/ covers the four cases: name at run start, model and effort at run start, change picked up at settle, empty name keeps the title
- [ ] #2 With the two calls to adoptSessionNameAndConfig removed, the new test fails; with them in place it passes
- [ ] #3 pnpm --filter @pi-gui/pi-sdk-driver test exits 0
- [ ] #4 pnpm check exits 0
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:56Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. Hard fork with no upstream merges, so the regression risk it guarded against is gone.

---
<!-- COMMENTS:END -->
