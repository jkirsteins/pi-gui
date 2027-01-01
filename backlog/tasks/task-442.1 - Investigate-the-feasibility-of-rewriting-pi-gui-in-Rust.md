---
id: TASK-442.1
title: Investigate the feasibility of rewriting pi-gui in Rust
status: Done
assignee: []
created_date: '2026-12-17T16:33:09Z'
updated_date: '2026-12-31T14:49:29Z'
labels:
  - rust
  - architecture
  - investigation
dependencies: []
references:
  - >-
    backlog/tasks/task-219 -
    Epic-workflow-run-a-backlog-parent-tasks-dependency-graph-as-parallel-task-leads-shown-as-its-own-kind-of-thread.md
  - >-
    backlog/tasks/task-143 -
    Per-project-merge-queue-that-verifies-the-post-merge-result-remotely-and-shows-progress-in-the-sidebar.md
  - plugins/lifecycle
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
parent_task_id: TASK-442
priority: high
type: spike
ordinal: 577000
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

Re-filed on 2026-12-17 under epic TASK-442 at the user's request; it replaces TASK-216. Since TASK-216 was filed, the iOS companion epic (TASK-360) added Rust crates the report should take into account: pi-remote-protocol, pi-remote-core (Crux core with markdown, highlighting and merman Mermaid rendering) and the pi-remote-node napi addon in the desktop.

Notes carried over from TASK-216:
Added by the user 2026-12-07: also investigate whether the SDLC lifecycle can be abstracted into a "moddable core".

Idea: the app has its own concept of the SDLC and stays opinionated (it ships one good default), but the contracts and their implementations can be swapped. The app provides the way to configure your own SDLC. A plugin is one concrete implementation of one or more contracts, and can bundle what it needs: MCP servers, skills, prompts, checks.

Example: Backlog.md is one implementation of a generic task-management contract. Jira, Linear or GitHub Issues could be others.

Today these are hard-wired in plugins/lifecycle and are candidates for contracts (for the investigation to confirm or reject):
- Task tracker: Backlog.md through its MCP server (prompts/backlog.md, src/backlog.ts).
- Change contract and acceptance-criteria format: OpenSpec, with a "Verified by" command per scenario (src/spec.ts, bin/check-specs.mjs, the openspec-* skills).
- Stages and gates: discuss -> design -> build -> pr -> review -> monitor -> done (src/stages.ts, src/gates.ts, src/gate-agent.ts).
- Roles, their prompts, models and efforts: lead, designer, implementer, reviewer, babysitter (roles.json, prompts/*.md, src/roles.ts).
- Code host, PRs and CI: GitHub through gh (src/merge-ready.ts, src/push-guard.ts); merge strategy and the planned merge queue (TASK-143).
- Worker orchestration: one task lead per task today; epic workflows proposed in TASK-219 and TASK-217.
- Edit guards, notifications and user questions (src/guard.ts, src/notifications.ts, src/ask.ts).

Questions for the report:
- Which of these are real contracts with more than one plausible implementation, and which should stay fixed core opinions.
- What each contract's interface would be (data model, events, the tools exposed to agents), and how a plugin declares which contracts it implements.
- How a user configures their SDLC: choose stages, gates and roles, or only swap implementations under a fixed lifecycle.
- How this fits the "one product identity" requirement: plugins are product-level SDLC modules, never pi or opencode extensions shown to the user.
- Whether the abstraction can be built first in the current TypeScript stack (lower risk, proves the contracts) before or independently of a Rust rewrite.
- Prior art to compare with: VS Code contribution points, Backstage plugins, Terraform providers, configurable Jira workflows, protocol-based contracts such as LSP and MCP.

Added on 2026-12-31 for epic TASK-563 (a headless server runs your threads and workers, and you control it from the phone). The user's words: "Scope out and file an epic to allow our app to run as a server headless on some server. Ideally this would be a shared rust component reusable by the desktop app. Goal is to have a server that runs my workers and I control with a phone." The user chose to run this study before deciding how that server's host is built, so TASK-563.1 waits on this task.

Extra requirement for the target product: the part that runs threads and workers (the host) also runs headless on a Linux or a macOS server as a service, controlled from the phone through the existing relay, and the desktop reuses the same host. The two ways weighed with the user:
- One shared host in TypeScript now: the host logic moves out of Electron main into a package that runs under plain Node, the desktop keeps running it inside Electron, and the move to Rust comes later through epic TASK-442.
- A new Rust host now, with pi kept in Node runtime processes, and the desktop moving onto it once it does everything the TypeScript host does.

Facts found on 2026-12-31: apps/desktop/electron held about 62,000 non-test lines of TypeScript, about 50,000 of them host logic. 25 non-test files there imported Electron (windows, IPC, dialogs, notifications, the keychain, image decoding and three process spawners).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A written feasibility report exists as a backlog document
- [x] #2 The report maps every capability in openspec/specs, plus any current feature not yet in a spec, to how the Rust product would provide it, and names any that would be lost or degraded
- [x] #3 The report shows how each minimum requirement is met: opinionated harness, multiple model providers, OpenAI and Claude subscription plans, bundled lifecycle management, bundled MCP servers and skills, no exposed lower-level building blocks, performance and fast UI
- [x] #4 For OpenAI and Claude subscription plans, the report states for each option how sign-in and usage work and whether the plan terms allow it, with sources
- [x] #5 The report compares at least: building on pi, building on opencode, an own agent core in Rust, and staying on the current Electron + pi stack
- [ ] #6 The report compares UI approaches, at least a web-based shell such as Tauri and a native Rust UI, on UI speed, effort and reuse of the current renderer
- [x] #7 Each option has an effort estimate and its main risks
- [x] #8 Performance claims (UI latency, startup time, memory, many concurrent threads) are backed by measurements from throwaway spikes or clearly marked as assumptions
- [x] #9 The report ends with a clear go / no-go / partial recommendation and, if go, a migration path and the first concrete step
- [x] #10 The report assesses whether the SDLC lifecycle can become a moddable core: it names each candidate contract (task tracker, change contract format, stages and gates, roles, code host and CI, orchestration), says which should be swappable and which fixed, sketches how a plugin implements one, and says whether this should be built before, with or without the Rust rewrite
- [x] #11 The report recommends how the host that runs threads and workers is built so that it runs headless on a Linux or macOS server and the desktop reuses it (epic TASK-563), comparing at least a shared TypeScript host now with Rust later against a new Rust host now, each with effort and risks
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Closed as duplicates: TASK-216

Started 2026-12-31 as the task "Rust feasibility study". No OpenSpec change: the task writes no product code and opens no pull request. User decisions: full study with one report at the end (chosen over a host-only answer first), and "Document the results on the ticket for future reuse." openspec/specs holds 153 specs now, not 43; the map covers all of them.

User decision, 2026-12-31: "Adjust effort for ai. This id obviously not going to take multiple weeks". All effort in the report is elapsed time for AI agents working in this repository, based on its merged pull requests, not weeks of a human developer. Work that agents cannot shorten (user decisions, real-use testing, upkeep) is listed apart.

RESULT, 2026-12-31. Report: doc-5. Evidence (section reports): doc-4; where they differ, doc-5 is right. An independent helper checked the report; its 4 must-fix and 12 should-fix findings were applied.

Recommendation: PARTIAL GO. No single rewrite. Three separate choices:
- Host (runs threads and workers): share today's TypeScript host between desktop and headless server now. Move pieces to Rust later, only where a measurement shows a gain. TASK-563 comes before TASK-442.
- Window: stay on Electron with the React renderer. Tauri is the first alternative if size or window memory becomes a requirement.
- Agent base: keep pi, in separate Node processes. A Rust host can drive it unchanged, so this does not block Rust.

Proposed limits for moving a piece to Rust: it cuts host memory by at least 200 MB after a day of real use, or removes a host stall of 500 ms or more.

First step: a host package that imports no Electron, with a small HostPlatform interface (first pull request of TASK-563.1). Check TASK-566 first.

KEY NUMBERS (Apple M1 Max, busy machine; Linux in an arm64 container)
- Host memory on Linux: TypeScript 160-180 MB, Rust spike 1-2 MB (it skips nearly all host logic). Each pi runtime: 150-210 MB either way.
- Elapsed AI-agent time (estimates): shared TypeScript host 1.5-4 days; Rust host 9-22 days; Tauri window 2-7 days; native window 1-4 weeks; opencode 8-18 days; own Rust agent core 12-30 days; everything in Rust 4-10 weeks.
- Small Rust agents, one session: rig 25 MB, goose crates 58 MB, goose process 83 MB. All three lose the user's pi extensions and need the lifecycle rewritten.
- Bun instead of Node for a pi runtime: 107 MB, or 89 MB as one executable, against 182 MB on plain Node. Works with today's TypeScript host too; kept as a later memory improvement.
- Spec map: with a Rust host and Rust shell, none of the 153 specs is lost or degraded. All in Rust, 2 specs are degraded and 3 features without a spec are lost: desktop extension views, user pi extensions, state shared with the pi CLI.
- Lifecycle: make only the task tracker (first) and the code host replaceable; stages, gates, roles and OpenSpec stay fixed. Do this in TypeScript, independent of Rust.

OPEN: criterion 6 is not fully met. UI speed (typing delay, scrolling, first paint) was not measured for any option, because the display was asleep and locked and the machine heavily loaded. Effort, renderer reuse, size, memory and IPC speed were compared. The lead does not expect a measurement to change the advice (assumption).

Also not tested: real providers and plan sign-ins, x86_64 Linux, orchestration and the phone bridge running headless, memory after long use.

Filed from this study: TASK-470.20 (which Claude plan sign-in stays), TASK-564 (Backlog.md 2.x), TASK-566 (lost first message in a headless test).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: The study is a research task with nothing to merge. The report is backlog document doc-5, its evidence is doc-4. Criterion 6 stays open in part: UI speed was not measured.
<!-- SECTION:FINAL_SUMMARY:END -->
