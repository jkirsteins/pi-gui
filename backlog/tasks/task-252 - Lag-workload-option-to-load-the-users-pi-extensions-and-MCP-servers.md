---
id: TASK-252
title: 'Lag workload: option to load the user''s pi extensions and MCP servers'
status: To Do
assignee: []
created_date: '2026-12-08T17:35:42Z'
updated_date: '2026-12-08T17:58:30Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - apps/desktop/scripts/lag-probe/workload.ts
parent_task_id: TASK-281
priority: low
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08: checked the user's real setup. It has no custom mcp.json servers, but its `settings.json` installs the package `npm:pi-claude-bridge@0.13.2`. That is the provider extension behind the user's default model, and it runs in Electron main today. The workload skips it because it uses a scripted model. The workload also has no bundled MCP servers: `bundled-mcp-servers.ts` returns an empty list when `PI_APP_TEST_MODE` is set, so vercel, cloudflare, openrouter, chrome-devtools and backlog are all off. Scope of this task should include optionally enabling the bundled MCP servers and loading pi-claude-bridge (with the scripted model still answering, if the bridge allows it).

2026-12-08 correction: pi-claude-bridge has been bundled with pi-gui since TASK-158 (PR #34). The user's settings.json also lists its own copy, which takes precedence over the bundled one. The workload has neither, because apps/desktop/electron/main.ts:985 leaves the bundled bridge out when PI_APP_TEST_MODE is set, unless PI_APP_TEST_CLAUDE_BRIDGE=1. Even with the bridge loaded, a scripted run would not stream through it without a real `claude` call (auth and cost), so this part may need a stand-in that streams through the bridge's code path.

2026-12-08 approach (switches that already exist): (1) Bundled MCP servers: set `PI_APP_TEST_BUNDLED_MCP_SERVERS` to a JSON object of name -> `true` to use the real entry (see apps/desktop/electron/mcp/bundled-mcp-servers.ts). chrome-devtools and backlog run locally. vercel, cloudflare and openrouter are remote and need sign-in, so they may need local stand-ins. (2) Claude bridge: `PI_APP_TEST_CLAUDE_BRIDGE=1` loads the bundled bridge in test mode (apps/desktop/electron/main.ts:985). Point `PI_GUI_CLAUDE_EXECUTABLE` (from pi-gui's bridge patch, TASK-158) at a fake `claude` script that replays recorded stream-json output, and have the workload use claude-bridge models. The bridge's full streaming path then runs in main with no sign-in and no cost. Assumption to spike first: the Agent SDK accepts a scripted executable that speaks its stream-json protocol. (3) The workload report should list which of these were on. Timing: the 'before TASK-147' baseline must be taken with this in place, and TASK-147 (PR #49) is still a draft waiting on TASK-214, so there is time.

2026-12-08: the user decided not to do this for the TASK-147 comparison. Before and after are measured with two real working sessions with the probe on instead.
<!-- SECTION:NOTES:END -->
