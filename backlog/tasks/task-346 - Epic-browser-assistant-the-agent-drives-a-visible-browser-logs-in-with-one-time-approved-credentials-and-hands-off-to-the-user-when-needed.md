---
id: TASK-346
title: >-
  Epic: browser assistant - the agent drives a visible browser, logs in with
  one-time approved credentials, and hands off to the user when needed
status: To Do
assignee: []
created_date: '2026-12-12T11:27:38Z'
labels:
  - browser
  - security
  - ux
  - mcp
  - desktop
dependencies: []
references:
  - >-
    backlog/tasks/task-215 -
    Share-one-headless-Chrome-between-threads-with-a-per-thread-browser-context.md
  - >-
    backlog/tasks/task-244.2 -
    Task-tabs-in-the-right-side-panel-Preview-Flow-PR-checklist-....md
  - backlog/tasks/task-25 - Limits-on-what-agents-may-do-without-asking.md
  - >-
    backlog/tasks/task-69 -
    Inline-needs-your-OK-card-for-MCP-sign-in-and-backlog-setup.md
priority: high
type: feature
ordinal: 388000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: agents keep ending with "What I need from you" lists of web chores the user does not want to do by hand. Many of them sit behind a website login, so today only the user can do them. Example (ragetetris thread "iOS Swipe Multiplayer Prototype", 2026-12-12): before a TestFlight upload, the agent needed the App Store Connect Issuer ID from Users and Access -> Integrations, and a new app record created under My Apps -> New App, because Apple's API cannot create app records. The user wants to say "log into the Apple developer site and set this up for me", approve a one-time use of their credentials, do only the steps that truly need a human (such as a 2FA code), and let the agent do the rest.

What the user asked for:
- The agent drives a real browser through MCP tools.
- The browser is visible in the right side panel (the workbench), so the user can watch it, and take over in it.
- Logging in can use the system keychain, only with the user's approval, as a one-time use per approval. It must support both passwords and security keys / passkeys.
- When a step cannot be automated (a 2FA code, a captcha, a device prompt), the agent hands control to the user, waits, and takes the reins back when the user is done.
- Security is a first-class concern. When the work is done, the browser session is wiped (cookies, storage, logins). This is not about distrust of one session; it is hygiene, so that no live login lingers where a later agent action could use it by accident.
- A thorough UX discussion comes first. It defines the MVP and the later milestones, and takes security and UX best practices into account. No build work before that.

Existing pieces (state on 2026-12-12):
- pi-gui bundles a chrome-devtools MCP server that runs a headless, isolated Chrome per thread (Settings > MCP servers: `chrome-devtools-mcp --headless --isolated --no-usage-statistics --no-performance-crux`). The user cannot see that browser.
- TASK-215 (spike): share one headless Chrome between threads with a per-thread browser context.
- TASK-244 / TASK-244.2: task tabs in the right side panel; an embedded browser "Preview" tab is one of the candidate tabs.
- TASK-25: limits on what agents may do without asking (not decided).
- TASK-69: an inline "needs your OK" card for MCP sign-in; TASK-342: cards that carry an option plus typed context.
- TASK-344: secrets asked for in plain words, never shown in logs or the transcript.

Order: TASK-346.1 (UX and security discovery) comes first and files the MVP and milestone subtasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The UX and security discovery subtask is done, and the MVP and each later milestone exist as subtasks with measurable acceptance criteria
- [ ] #2 With the MVP, the user can ask an agent to log into a website and finish a task there (for example create an app record in App Store Connect) while only approving the credential use and doing any 2FA step by hand
- [ ] #3 Every MVP subtask is merged or explicitly dropped
<!-- AC:END -->
