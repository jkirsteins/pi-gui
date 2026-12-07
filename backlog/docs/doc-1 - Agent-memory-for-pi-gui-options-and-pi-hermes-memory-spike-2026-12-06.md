---
id: doc-1
title: 'Agent memory for pi-gui: options and pi-hermes-memory spike (2026-12-06)'
type: other
created_date: '2026-12-07T09:06:58Z'
tags:
  - memory
  - research
  - spike
---
# Agent memory for pi-gui: options and pi-hermes-memory spike

Research from 2026-12-06. Context for the task "Bundle a long-term memory extension with pi-gui, on by default". Nothing has been decided yet; this records what was found so the decision can be made later.

## Starting point

- pi (pi-coding-agent 1.8.0) has no memory feature. It has context files (`~/.pi/agent/AGENTS.md`, plus `AGENTS.md`/`CLAUDE.md` in the cwd and its parents), session history, and compaction. Nothing carries facts across threads.
- pi-gui has no memory feature. TASK-24 (Chief) plans a task ledger, which is task state only.
- pi supports MCP servers (stdio or HTTP) via `pi mcp add` or `~/.pi/agent/mcp.json`, and pi packages (extensions and skills) via `pi install`.

## Requirements the user stated

- Bundled with pi-gui and on by default.
- No separate server to run.
- Do not write our own memory system; use something that exists and is used.
- Worry: synchronous work blocking Electron's main thread ("sync cost"). This led to TASK-147.

## Options considered

### MCP servers (need a server or a separate process; rejected for bundling)

- Basic Memory (Markdown files, Python via uvx).
- @modelcontextprotocol/server-memory (knowledge graph in one JSONL file, no semantic search).
- mcp-memory-service (SQLite + embeddings).
- OpenMemory / mem0 (vector store, local or hosted).
- Graphiti / Zep (temporal knowledge graph, needs Neo4j or FalkorDB).
- Hindsight (hindsight.ai, formerly Vectorize, MIT, v1.3.1). retain / recall / reflect over memory banks, builds "observations"; claims best LongMemEval score as of 2026-01. Has a native pi integration (`npx @vectorize-io/hindsight-coding-agents install pi`) and a per-bank MCP endpoint (`http://localhost:8888/mcp/{bank_id}/`). Needs a server (Docker, or pip with embedded Postgres) and uses an LLM in the background. Rejected because it needs a server; bundling its embedded mode would mean shipping Python and Postgres.

### pi extensions (run in-process, no server)

Download counts are npm, last month, as of 2026-12-06.

| Package | Downloads | Summary |
|---|---|---|
| pi-memory (jayzeng) | ~81k | Markdown in `~/.pi/agent/memory/` (MEMORY.md, daily logs, scratchpad). 6 tools. Injected at session start; summaries on exit and before compaction. Search optional via qmd (`@tobilu/qmd`, separate process, downloads an embedding model on first run). MIT, zero deps. Listed in the official pi package directory. Little automatic learning. |
| pi-hermes-memory (chandra447) | ~36k | Port of Nous Research's Hermes agent memory. Markdown plus SQLite FTS5 (`better-sqlite3`). Automatic learning, global and per-project memory, search over all past sessions, pinned instructions, secret scanning. MIT, 67 releases since 2026-04. **Current leaning.** |
| @remnic/plugin-pi | ~29k | Local-first (Markdown, JSON, SQLite), hybrid BM25 + vector search, knowledge graph, shared store across agents. Large and fast-moving (v9.69.x); riskier to bundle. |
| pi-observational-memory | ~23k | Coherence within one long session across compactions. Different problem (not cross-session); could complement another. |

Others found with lower usage: @amaster.ai/pi-memory(-mem0), pi-obsidian-memory, @yandy0725/pi-memory, pi-ate-memory, @wierdbytes/pi-memory, memory-down, @agentmemory/pi, pi-dejavu-memory, @cortexkit/pi-magic-context, om-memory-system, pi-sleep-agent.

Writing our own was considered and rejected by the user: the hard part (extraction, dedup, consolidation) already exists, and an in-process SQLite store of our own would have the same main-thread issue.

## pi-hermes-memory details (from its README, v0.11.0)

- "Automatic learning" means extra model calls in the background, without the user asking:
  1. Background review every 10 turns or 15 tool calls: the model reads recent conversation and saves facts.
  2. Correction detection: regex patterns on user messages ("no, use pnpm", "don't do that") trigger an immediate save.
  3. Flush before compaction and at session end (after at least 6 turns).
  4. Skill extraction: after 8+ tool calls with 2+ tools in one turn, asks whether to save a reusable skill.
- Model calls run in-process via `completeSimple()` (reviewTransport `direct`). On failure they fall back to spawning `pi -p`; on macOS/Linux that runs whatever `pi` is on PATH (`handlers/pi-child-process.ts`), which pi-gui users may not have or may have at a different version.
- Reviews use the session model unless `llmModelOverride` is set. Running by default means hidden token cost.
- Default `memoryMode: policy-only`: only a policy is injected and the agent must call `memory_search`. Its README says prohibitions get missed this way; `/memory-pin` standing instructions exist for that. `legacy-inject` injects memories like pi-memory.
- Storage: `~/.pi/agent/pi-hermes-memory/` (MEMORY.md, USER.md, STANDING.md, sessions.db, skills/), `~/.pi/agent/projects-memory/<project>/`, config `~/.pi/agent/hermes-memory-config.json`.
- Skill extraction (`skill_manage`) may clash with the lifecycle plugin and pi-gui skills; `skillsEnabled: false` turns it off.
- Peer deps: `@earendil-works/pi-ai`, `pi-tui`, `pi-coding-agent` >= 0.80.6.

## Spike: pi-hermes-memory under pi-gui's runtime (2026-12-06)

Setup: installed `pi-hermes-memory` 0.11.0 with pi's own `pi install` into an isolated agent dir (`PI_CODING_AGENT_DIR`), ran pi-coding-agent 1.8.0 under Electron 37.10.3 as Node (`ELECTRON_RUN_AS_NODE=1`, Node 22.21.1, ABI 136), created sessions with `createAgentSessionRuntime` + `bindExtensions` the way the driver does, against a copy of the user's 381 sessions (78MB). An interval timer recorded every main-thread stall over 20ms; `PI_TIMING=1` gave the extension's own spans. Not tested: the full desktop app, real model calls, background review cost. Scripts: `/tmp/hermes-spike-scripts/measure.mjs` and `loadtime.mjs` (temporary, may be gone).

Results:

| Concern | Result |
|---|---|
| Native module under Electron | Not a problem. better-sqlite3 13.2.0 ships N-API prebuilds; the same `darwin-arm64.node` loads under Electron (ABI 136) and Node 26 (ABI 147). FTS5 trigram works. No rebuild needed. |
| Extension load (TypeScript compile via jiti) | ~1.3s blocking, once per process. Later loads 2-4ms. The lifecycle plugin takes ~420ms for comparison. Shipping it precompiled would cut this. |
| Session history backfill | One-time. 0.3-2s blocking per startup (capped at 50 files per startup) until indexed; took 6 startups for 381 sessions; 8MB sessions.db. |
| New thread start, default config | 120-430ms blocking per new thread, almost entirely `database.quick-check` (synchronous integrity check). |
| New thread start with `quickCheckOnOpen: false`, `lazyInitialization: true` | 15-60ms. First memory operation ~100ms; later ones 1-5ms. |
| memory_add / memory_search / session_search | 1-25ms each. |
| Shutdown | 2-130ms (WAL checkpoint and close). |

Baseline without the extension: runtime creation ~60ms after first, no stalls over 35ms while idle.

## Proposed defaults if bundled

- `quickCheckOnOpen: false`, `lazyInitialization: true`.
- `skillsEnabled: false` initially (overlap with lifecycle and pi-gui skills).
- A cheap `llmModelOverride` for background review, plus a Settings toggle to turn memory (or just background learning) off.
- Decide `policy-only` vs `legacy-inject`.
- Bundle like the lifecycle plugin (`plugins/lifecycle`, copied by `apps/desktop/electron-builder.yml` into Resources) or precompiled.
- Avoid or control the `pi -p` fallback.

## Related

- TASK-147: run the pi runtime and extensions outside Electron's main process. Removes main-thread blocking for any extension, including this one.
- TASK-24: Chief task ledger (task-state memory only).
