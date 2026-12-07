---
id: TASK-216
title: Investigate the feasibility of rewriting pi-gui in Rust
status: To Do
assignee: []
created_date: '2026-12-07T12:47:27Z'
updated_date: '2026-12-07T12:50:37Z'
labels:
  - rust
  - architecture
  - investigation
dependencies: []
priority: high
type: spike
ordinal: 0
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Highest priority (user request, 2026-12-07).

Investigate whether pi-gui could and should be rebuilt in Rust, and produce a written recommendation. This is a research spike: no rewrite happens in this task.

The goal is the product, not the current architecture. The rebuilt app must cover the full functionality pi-gui has today, but it does not have to keep today's structure.

Minimum requirements for the target product (user, 2026-12-07; more may follow):
- An opinionated harness: the app decides how agents work, it is not a thin shell around someone else's tool.
- Support for different model providers.
- Must work with OpenAI and Claude subscription plans (ChatGPT / Codex plans and Claude Pro / Max), not only API keys. Today Claude plans go through the bundled claude-bridge (see the bundled-claude-bridge spec). The report must check what each plan's terms and technical access allow for a third-party app.
- Lifecycle management (discuss -> design -> build -> pr -> review -> monitor -> done, roles, gates, workers) bundled into the product. It does not have to be a plugin.
- Bundled MCP servers and bundled skills.
- It may use pi or opencode as building blocks, but does not have to. Users must never see lower-level details such as "this is a pi plugin" or "this is an opencode extension". The product has one identity.
- All functionality covered by the OpenSpec specs in openspec/specs (43 capabilities today, for example task-stages, build-gate, review-gate, role-models, bundled-lifecycle, bundled-mcp-servers, bundled-skills, bundled-claude-bridge, scheduled-tasks, child-thread-control, sidebar-*, mcp-sign-in, usage-warning, plan-limit-estimate, user-questions, thread-archive).
- Performant, with a fast UI.

Current stack, for context: pnpm monorepo of about 700 TypeScript files. apps/desktop is an Electron app with a React renderer. packages/pi-sdk-driver sits over pi-mono (the pi agent runtime, TypeScript/Node). Lifecycle, MCP servers and skills are currently delivered partly as pi extensions/plugins. Tests are Playwright against the real Electron surface.

Related: TASK-187 (throttle threads under high machine load) and TASK-147 (pi runtime per thread family) touch the same performance and process-model questions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A written feasibility report exists as a backlog document
- [ ] #2 The report maps every capability in openspec/specs, plus any current feature not yet in a spec, to how the Rust product would provide it, and names any that would be lost or degraded
- [ ] #3 The report shows how each minimum requirement is met: opinionated harness, multiple model providers, OpenAI and Claude subscription plans, bundled lifecycle management, bundled MCP servers and skills, no exposed lower-level building blocks, performance and fast UI
- [ ] #4 For OpenAI and Claude subscription plans, the report states for each option how sign-in and usage work and whether the plan terms allow it, with sources
- [ ] #5 The report compares at least: building on pi, building on opencode, an own agent core in Rust, and staying on the current Electron + pi stack
- [ ] #6 The report compares UI approaches, at least a web-based shell such as Tauri and a native Rust UI, on UI speed, effort and reuse of the current renderer
- [ ] #7 Each option has an effort estimate and its main risks
- [ ] #8 Performance claims (UI latency, startup time, memory, many concurrent threads) are backed by measurements from throwaway spikes or clearly marked as assumptions
- [ ] #9 The report ends with a clear go / no-go / partial recommendation and, if go, a migration path and the first concrete step
<!-- AC:END -->
