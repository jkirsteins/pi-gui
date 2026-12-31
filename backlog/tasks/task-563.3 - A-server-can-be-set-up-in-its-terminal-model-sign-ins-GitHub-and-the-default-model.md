---
id: TASK-563.3
title: >-
  A server can be set up in its terminal: model sign-ins, GitHub and the default
  model
status: To Do
assignee: []
created_date: '2026-12-31T10:13:13Z'
updated_date: '2026-12-31T14:59:08Z'
labels:
  - server
  - providers
  - onboarding
dependencies:
  - TASK-563.1
  - TASK-470.7
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 795000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: threads need the user's model sign-ins and a default model. Lifecycle tasks need GitHub access to push branches, open pull requests, read CI checks and merge, and a git name and email to commit with. On the desktop, sign-ins open a browser on the Mac, and the first-run setup (TASK-470.7) is a panel on the New thread screen. A server has neither a browser nor a screen.

The user decided (epic TASK-563, decisions 3 and 4, 2026-12-31) that setup can happen in the server's terminal or on the paired phone, and that it builds on the app's own first-run setup. The user's words: "Also consider that setup can happen via cli or a paired phone. I assume setup is provider login etc. So we could pair phone and finish connecting there." and "Consider the ongoing onboarding work happening in a separate thread." This task is the terminal half. TASK-563.9 is the phone half and builds on what this task adds to the host.

Offer the same steps as the desktop's first-run setup when this task runs: today that is TASK-470.7 (which makers, a plan sign-in or an API key for each, one default model with its billing type, one default effort, then Skip or Done). If TASK-180 (setup wizard and health check for what the lifecycle needs) has shipped by then, its items belong here too. Do not build a second setup flow.

Context found on 2026-12-31: pi's model sign-ins already have headless methods, a copy-code sign-in for Claude plans and a device code for ChatGPT plans (node_modules/@earendil-works/pi-ai/dist/auth/oauth). pi-gui always picks the browser method (packages/pi-sdk-driver/src/runtime-supervisor.ts). TASK-470.7 decides whether setup opens only once a project's providers are known, so a server with no project yet may never get it.

Plan sign-ins on a server, from the feasibility study (backlog doc-5, section 5; none of it was tested):
- Claude: pi-gui has two Claude plan sign-ins today. With the user's own claude program (the bundled Claude bridge), the user signs in over SSH with "claude auth login", or makes a token that lasts one year with "claude setup-token". pi's built-in sign-in has a copy-code method, but by Anthropic's published terms it is the riskier path. Which one pi-gui keeps is TASK-470.20, a decision for the user. Offer what that decision keeps.
- ChatGPT: the Codex device code (beta); "Sign in with ChatGPT" once TASK-470.14 proves its billing; or a credential file moved from the desktop over a secure channel, which OpenAI documents for self-hosted machines. The study proposes that each host signs in with the app's own name and its own ID.
- One server serves one plan holder: both makers forbid sharing an account.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.1 (the host on the server) and TASK-470.7 (the first-run setup this task offers in the terminal).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the server's terminal, with no browser on the server, the user signs in with each model sign-in the desktop offers (plan sign-ins and API keys), and a thread on the server runs on each
- [ ] #2 The terminal walks through the same steps as the desktop's first-run setup and ends with Skip or Done the same way, and new threads on the server use the default model, billing type and effort picked there
- [ ] #3 Setup in the terminal works on a server that has no projects yet
- [ ] #4 In the terminal, the user signs the server in to GitHub and sets the git name and email it commits with, and the server can then push a branch and open a pull request with that access
- [ ] #5 The terminal lists which sign-ins the server holds, and the user can sign out of each there
- [ ] #6 Sign-in secrets stay on the server, readable only by the user that runs the host
- [ ] #7 Focused tests cover each setup step that does not need a live provider, and the server docs describe setup in the terminal
<!-- AC:END -->
