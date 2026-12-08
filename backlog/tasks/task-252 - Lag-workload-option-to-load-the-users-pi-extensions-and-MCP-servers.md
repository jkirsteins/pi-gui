---
id: TASK-252
title: 'Lag workload: option to load the user''s pi extensions and MCP servers'
status: To Do
assignee: []
created_date: '2026-12-08T17:35:42Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - apps/desktop/scripts/lag-probe/workload.ts
priority: medium
type: enhancement
ordinal: 261000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the scripted lag workload from TASK-246 (`perf:lag-workload`) runs with a fresh temporary pi agent folder (`PI_CODING_AGENT_DIR`, seeded by apps/desktop/tests/perf/lag-workload.spec.ts). So it loads only the built-in lifecycle extension: none of the user's installed extensions (for example pi-hermes-memory, measured at 0.3-2 s blocks at startup and 120-430 ms per new thread) and none of the user's MCP servers. TASK-147 mainly removes freezes that extension code causes in Electron main, so a before/after comparison with the workload alone misses its biggest expected effect.

Direction: an opt-in flag (for example `--with-extensions <list>` or `--agent-dir-template <dir>`) that copies the chosen extensions and settings into the workload's temporary agent folder, so runs stay repeatable and the user's real folder is never written. Alternatively, ship a test extension that blocks a set time on session start and per event, as a stable stand-in for a heavy extension. The report must name which extensions were loaded.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A workload run can load a chosen set of pi extensions without touching the user's real agent folder
- [ ] #2 The report lists which extensions were loaded in each run
- [ ] #3 A run with a test extension that blocks on each new thread shows that block in the main-process report before TASK-147
<!-- AC:END -->
