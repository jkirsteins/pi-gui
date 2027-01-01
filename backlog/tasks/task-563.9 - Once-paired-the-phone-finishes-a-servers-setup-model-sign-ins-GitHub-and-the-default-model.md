---
id: TASK-563.9
title: >-
  Once paired, the phone finishes a server's setup: model sign-ins, GitHub and
  the default model
status: To Do
assignee: []
created_date: '2026-12-31T10:24:38Z'
updated_date: '2026-12-31T14:59:12Z'
labels:
  - server
  - remote
  - ios
  - onboarding
dependencies:
  - TASK-563.2
  - TASK-563.3
  - TASK-470.7
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 801000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2026-12-31): "Also consider that setup can happen via cli or a paired phone. I assume setup is provider login etc. So we could pair phone and finish connecting there." After installing a server and pairing the phone in the server's terminal (TASK-563.2), the user should not need the terminal again for setup. They finish it on the phone.

The user also said: "Consider the ongoing onboarding work happening in a separate thread." That work is TASK-470.7, the desktop's first-run setup: which makers to use (Anthropic, OpenAI), a plan sign-in or an API key for each, one default model with its billing type, one default effort, then Skip or Done. The phone offers the same steps for its server, not a second setup flow. If TASK-180 (setup wizard and health check for what the lifecycle needs) has shipped by then, its items belong here too.

Context found on 2026-12-31:
- The phone has no model sign-ins or app-wide defaults today. It picks a model per thread.
- The phone already finishes an MCP server's sign-in for the desktop: it opens the sign-in page, catches the redirect and passes it to the desktop (openspec/specs/mcp-sign-in).
- pi's model sign-ins have headless methods (a copy-code sign-in for Claude plans, a device code for ChatGPT plans). TASK-563.3 makes the host use them on a server.
- TASK-470.7 decides whether setup opens only once a project's providers are known, so a server with no project yet may never get it.
- An API key typed on the phone travels to the server. TASK-563.7 covers this in the threat model.
- Which Claude plan sign-in the server offers follows TASK-470.20, a decision for the user. The feasibility study lists how each Claude and ChatGPT plan signs in on a server (backlog doc-5, section 5), for example "claude auth login", which shows a link and asks for a code. None of it was tested from a phone.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.2 (pairing), TASK-563.3 (the server's setup steps and headless sign-ins in the host) and TASK-470.7 (the desktop's first-run setup).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the paired server has not been set up, the phone shows the same first-run setup steps as the desktop app, and Skip or Done ends it for good, like on the desktop
- [ ] #2 On the phone, the user signs the server in with each model sign-in the desktop offers (plan sign-ins and API keys), and picks the default model with its billing type and the default effort, which new threads on the server then use
- [ ] #3 On the phone, the user signs the server in to GitHub and sets the git name and email it commits with
- [ ] #4 The phone shows which sign-ins the server holds, and the user can sign out of each there
- [ ] #5 Setup from the phone works on a server that has no projects yet
- [ ] #6 An API key or sign-in code typed on the phone reaches only the server, through the end-to-end encrypted channel, and the phone never shows a saved key in full
- [ ] #7 Focused tests cover each setup step that does not need a live provider, and the server docs describe setup from the phone
<!-- AC:END -->
