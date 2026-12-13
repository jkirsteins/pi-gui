---
id: TASK-350
title: >-
  Rethink MCP add and sign-in UX from first principles: finish setup where it
  started, never in an unrelated thread
status: To Do
assignee: []
created_date: '2026-12-12T11:41:58Z'
updated_date: '2026-12-13T17:16:43Z'
labels:
  - mcp
  - desktop
  - ux
dependencies: []
references:
  - openspec/specs/mcp-sign-in/spec.md
  - >-
    backlog/tasks/task-344 -
    Add-an-MCP-server-from-just-a-name-or-a-URL-a-cheap-model-works-out-the-setup-no-config-fields.md
  - >-
    backlog/tasks/task-69 -
    Inline-needs-your-OK-card-for-MCP-sign-in-and-backlog-setup.md
priority: high
type: enhancement
ordinal: 394000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on 2026-12-12 the user added an MCP server in Settings > MCP servers. They did not get a sign-in step there. Instead a notification appeared, and clicking it took them into a thread unrelated to the server, where an MCP card asked them to sign in. The user found this confusing and asked for the flow to be rethought from UX first principles, not patched.

How it works today (openspec/specs/mcp-sign-in/spec.md, from the mcp-sign-in-ui change and the MCP thread card follow-ups):
- Settings shows each server's live state, with Sign in and Sign out, and the sidebar shows a badge when servers need attention.
- When pi reports in a thread that servers need attention, that thread shows an MCP card with Sign in, Check again and Skip per server. The card blocks the thread's composer until every row is connected or skipped.
- So after an add, the next thread whose pi runtime picks up the new config reports it, gets the card, and its "needs attention" notification sends the user there. That thread has nothing to do with the server.

First-principles questions the UX pass must answer:
- Where does the user expect to finish setup? Most likely right where they started it (the Add server form), in one continuous flow: add -> sign in -> connected, with the tool count shown.
- When is a thread the right place to ask? Probably only when that thread's own work needs the server (TASK-69's on-demand request), not because the thread happened to reload config.
- Should a server the user has not signed in to yet block any thread's composer at all? Blocking an unrelated thread punishes work that does not need the server.
- What should notifications do for MCP state? Point to the surface where it is fixed (Settings, or the thread that asked), never to an arbitrary thread.
- One place for state: Settings and the sidebar badge stay the source of truth. Thread cards, if any, link to it rather than duplicating it.
- Keep it simple: cover the common flows (add, sign in, sign-in expired, server down) well. Do not build for rare edge cases.

Related: TASK-344 (add a server from just a name or URL; its flow should end in this sign-in step), TASK-69 (inline sign-in card when a thread's model needs a server; its scope should follow this rethink), TASK-134, TASK-135 and TASK-136 (MCP thread card follow-ups that may become moot), TASK-101 (sign-in UI polish), TASK-342 (unified card behavior).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A UX pass is done first and agreed with the user and recorded: the flows for adding a server, signing in, an expired sign-in and a server that is down, with where each prompt appears and why
- [ ] #2 Adding a server that needs sign-in offers the sign-in in the same place the user added it, and ends by showing the server connected with its tool count, without leaving that place
- [ ] #3 Adding or changing a server never puts a sign-in card into, or blocks the composer of, a thread whose work did not ask for that server
- [ ] #4 A notification about MCP state opens the surface where the problem is fixed, never an unrelated thread
- [ ] #5 A thread whose model needs a server that is not signed in can still ask for it in that thread, as decided in the UX pass
- [ ] #6 The mcp-sign-in spec is updated to match, and the thread-card scenarios that no longer apply are removed or reworded
- [ ] #7 End-to-end tests on the Electron app cover: add a server that needs sign-in and sign in from Settings; other open threads get no card and no blocked composer; the notification target
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-135: MCP thread card: let slash and shell commands through the composer block
From the review of PR #14 (mcp-inline-sign-in-card). The composer block (apps/desktop/electron/conversation/app-store-composer.ts:484, apps/desktop/src/features/conversation/hooks/use-session-composer.tsx:116/407) also refuses slash commands and `!` shell commands. While an MCP card is open, the person cannot run `/mcp`, `/compact`, `/login` or a shell command in that thread. This is probably stricter than intended. Consider blocking only prompts to the model and letting runtime, extension and shell commands through. Needs a spec change to the mcp-sign-in requirement "An open MCP card blocks the composer".

### TASK-80: MCP error text in Settings never shows secrets from a stdio server's output
Found while verifying change mcp-sign-in-ui (PR #6). Settings > MCP servers shows pi's own error text for a failed server, taken from `pi mcp list --json`. For a stdio server pi includes the server's stderr, so a server that prints its environment puts values such as API keys from `env` on screen (verified: `"error": "write EPIPE\nSECRETENV"`). The rest of the MCP settings deliberately never shows `env`, `headers` or `oauth` values. URL credentials in the same error text are redacted in PR #6; stdio output is not.

Acceptance criteria of TASK-80:
- [ ] #1 A failed stdio server whose stderr contains a value from its configured env does not show that value in Settings or send it to the renderer
- [ ] #2 The error shown still says why the server failed
- [ ] #3 A test covers a stdio server that prints an env value and then fails
<!-- SECTION:NOTES:END -->
