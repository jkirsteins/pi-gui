---
id: TASK-216
title: Investigate the feasibility of rewriting pi-gui in Rust
status: To Do
assignee: []
created_date: '2026-12-07T12:47:27Z'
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

Investigate whether pi-gui could and should be rewritten in Rust, and produce a written recommendation. This is a research spike: no rewrite happens in this task.

Current stack (for context): pnpm monorepo, ~700 TypeScript files. apps/desktop is an Electron app (main / preload / renderer, React renderer). packages/pi-sdk-driver is a thin layer over pi-mono (the pi coding agent runtime, TypeScript/Node). packages/session-driver, catalogs, extension-ui support it. Desktop extensions (examples/desktop-extensions/*) are TypeScript. Tests are Playwright (unit + e2e on the real Electron surface).

Questions the investigation must answer:
- Runtime: pi itself (pi-mono) is TypeScript/Node. Would a Rust app embed Node, spawn pi as a sidecar process (RPC/stdio), or require a Rust port of the pi runtime? Cost and risk of each.
- Shell/UI options: Tauri (keep the React renderer, Rust backend), or a native Rust UI (egui, iced, Slint, Dioxus, gpui). What would carry over from the current renderer and what would be rewritten.
- What moves to Rust and what stays: main process, IPC, session storage, worktree/git handling, terminal (node-pty replacement), MCP clients, extension host.
- Extension compatibility: how existing TypeScript desktop extensions and pi extensions would keep working.
- Concrete gains to expect: memory, startup time, bundle size, CPU under many concurrent threads (see TASK-187 on load), and whether they are measured or assumed.
- Platform support: macOS, Windows, Linux packaging and auto-update.
- Test and verification story: how Playwright-style real-surface verification would work on the new stack.
- Effort estimate and a migration path (big-bang vs incremental, e.g. Tauri shell first while keeping the renderer and a Node sidecar).

Back claims with small throwaway spikes where possible (e.g. a Tauri shell driving pi over a sidecar), rather than assumptions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A written feasibility report exists in the backlog docs covering runtime, UI shell, extensions, terminal, platforms, testing and migration path
- [ ] #2 The report compares at least: Tauri + existing React renderer with a Node/pi sidecar, a native Rust UI, and staying on Electron
- [ ] #3 Each option has an effort estimate and its main risks
- [ ] #4 Performance gains claimed in the report are backed by measurements from a spike or clearly marked as assumptions
- [ ] #5 The report ends with a clear go / no-go / partial recommendation and, if go, the first concrete step
<!-- AC:END -->
