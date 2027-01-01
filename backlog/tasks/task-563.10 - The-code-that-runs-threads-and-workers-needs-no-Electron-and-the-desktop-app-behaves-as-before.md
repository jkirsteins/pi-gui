---
id: TASK-563.10
title: >-
  The code that runs threads and workers needs no Electron, and the desktop app
  behaves as before
status: To Do
assignee: []
created_date: '2026-12-31T14:57:46Z'
labels:
  - server
  - architecture
dependencies:
  - TASK-442.1
  - TASK-566
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
  - docs/architecture.md
parent_task_id: TASK-563
priority: medium
ordinal: 810000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: epic TASK-563 needs one host that both the desktop app and a headless server run. The user's words: "Ideally this would be a shared rust component reusable by the desktop app." The feasibility study TASK-442.1, which the user chose to let decide how the host is built, answered on 2026-12-31: one shared TypeScript host now, with pieces moved to Rust later only where a measurement shows a gain (backlog doc-5, sections 1, 8 and 12). This is step 1 of its path: the host's code stops depending on Electron. Today it lives in Electron main (apps/desktop/electron), and Electron starts its processes, stores its secrets and decodes its images.

What the study found at commit ac903c3f7 (backlog doc-4, the host section): the store and everything it imports (112 files, about 40,500 lines) ran under plain Node with Electron stubbed. Of the 25 non-test files that import Electron, 11 serve only the desktop, 6 use only types, and 7 are host code that needs a replacement: three process starters (runtime/spawn-runtime.ts, mcp/hub/hub-process.ts, remote/bridge-process.ts), two secret stores (providers/provider-api-keys.ts, remote/remote-identity.ts) and two image decoders (ipc/composer-attachment-pixels.ts, workspace/workspace-icons/electron-raster.ts). main.ts builds the host and the desktop shell together; TASK-563.11 splits it.

The study's proposal, not binding: a host package that imports no Electron, with a small platform interface for what Electron supplies today (starting processes, storing secrets, reading image sizes, opening links, finding folders), and runtime/ and application/ moved into it. Mostly file moves.

A decision for the user: apps/desktop/electron got about 945 commits in the 30 days before 2026-12-31, so the move conflicts with every open pull request that changes the files it moves. The study proposes a short pause in other host changes while it lands. Ask the user when to hold them.

Step 0 of the study's path comes first: TASK-566 (in scripted headless runs on macOS, a new thread lost its first message; the cause is unknown). An epic workflow cannot wait on it, because it is not a subtask of TASK-563, so check that it is Done before building.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-566.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No code of the host imports Electron, and a repository check fails when host code does
- [ ] #2 The desktop app gives the host what it took from Electron before, and the desktop's thread, worker, phone and settings flows behave as before on the real desktop app
- [ ] #3 Focused tests cover each thing the host now gets from the desktop instead of from Electron, and the pull request's CI checks pass
- [ ] #4 docs/architecture.md says which code is the host, which is the desktop shell, and how the host gets what Electron supplied
<!-- AC:END -->
