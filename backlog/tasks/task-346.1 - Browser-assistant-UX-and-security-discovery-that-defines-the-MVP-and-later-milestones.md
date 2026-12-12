---
id: TASK-346.1
title: >-
  Browser assistant: UX and security discovery that defines the MVP and later
  milestones
status: To Do
assignee: []
created_date: '2026-12-12T11:27:56Z'
labels:
  - browser
  - security
  - ux
dependencies: []
references:
  - >-
    backlog/tasks/task-215 -
    Share-one-headless-Chrome-between-threads-with-a-per-thread-browser-context.md
  - backlog/tasks/task-25 - Limits-on-what-agents-may-do-without-asking.md
  - >-
    backlog/tasks/task-344 -
    Add-an-MCP-server-from-just-a-name-or-a-URL-a-cheap-model-works-out-the-setup-no-config-fields.md
parent_task_id: TASK-346
priority: high
type: spike
ordinal: 389000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the browser assistant (parent TASK-346) touches the user's real accounts and credentials, and the user asked for a thorough UX discussion before any build work. It must settle the MVP and the later milestones, grounded in security and UX best practices. A wrong early choice here, such as letting the model see a password or leaving a live login behind, is expensive to undo.

Topics the discussion must cover (from the user's request, plus the obvious risks):
- Flows: the user asks for a web task -> the agent opens the browser in the right side panel -> asks to use a credential -> the user approves a one-time use -> the agent logs in -> hands off for 2FA or a device prompt -> the user finishes the step -> the agent takes back control -> finishes -> the session is wiped. What the user sees at each step, how control changes hands visibly, and what happens on cancel, timeout or the app quitting mid-task.
- Credentials: system keychain / passwords, with approval and one-time use per approval. Both passwords and security keys / passkeys must work. Which approval surface is used (an app card, a system prompt such as Touch ID, or both), and what "one-time" means exactly.
- Security: the model should never see secrets. Web page content can carry prompt injection that steers the agent. A live session can be misused by a later, unrelated action. Threads with no person watching (workers) must not reach credentials unattended. Irreversible actions on a site (pay, delete, submit) may need their own confirmation. Keep an audit trail of what the agent did while logged in.
- Session lifecycle: when the session is wiped (end of task, end of turn, on user request, on timeout), what is wiped (cookies, storage, cache, downloads), and how the user can see that it happened.
- Prior art: how existing agent-browser products handle watch, take over, hand back, credential use and approvals. Take what works.
- Platform facts to verify with spikes, not assume: what macOS lets an app do with the user's saved passwords and passkeys; whether security keys / passkeys work in the browser the agent drives (Electron's embedded view, a visible Chrome, or the bundled chrome-devtools MCP attached to a visible window); how the agent's MCP tools reach a browser shown in the panel.

Related: TASK-215 (shared Chrome with per-thread contexts), TASK-244.2 (Preview tab candidate in the same panel), TASK-25 (agent limits without asking), TASK-69 and TASK-342 (approval and hand-off cards), TASK-344 (secrets never shown in logs or the transcript).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A UX discussion with the user is held and its outcome recorded as a backlog document: the main flow plus the cancel, timeout, hand-off and take-back flows, with what the user sees at each step
- [ ] #2 A threat model is recorded in the same document, covering at least: secrets never reaching the model, prompt injection from web pages, misuse of a live session, unattended worker threads, irreversible site actions, and an audit trail
- [ ] #3 Spikes answer the platform questions with recorded results: saved-password access with approval on macOS, passkey and security key login in the candidate browser, and how the agent's MCP tools drive a browser shown in the right side panel
- [ ] #4 The session-wipe rules (when, what, and how the user sees it) are decided and recorded
- [ ] #5 The MVP and each later milestone are agreed with the user and filed as subtasks of TASK-346, each with measurable acceptance criteria
<!-- AC:END -->
