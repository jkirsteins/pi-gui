---
id: TASK-25
title: Limits on what agents may do without asking
status: To Do
assignee: []
created_date: '2026-12-05T18:04:01Z'
updated_date: '2026-12-12T11:28:17Z'
labels:
  - safety
  - mcp
  - plugin
milestone: m-1
dependencies:
  - TASK-6
  - TASK-17
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - >-
    backlog/tasks/task-346 -
    Epic-browser-assistant-the-agent-drives-a-visible-browser-logs-in-with-one-time-approved-credentials-and-hands-off-to-the-user-when-needed.md
priority: medium
type: feature
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: every agent in this setup runs with everything the user has. A worker thread can use `gh`, `pup`, write through the Vercel and Cloudflare MCP servers, and spend OpenRouter credit. In the MVP the only code-enforced limit is the edit guard before approval; everything else is instruction-only. A multi-agent setup multiplies the chance that one agent does something costly or irreversible.

Status: this is open question 1 of the design, "What may agents do without asking?". It is NOT decided. The recommendation below is the design writer's, not the user's.

Recommendation on the table:
- Implementer, verifier and reviewer get file and shell access inside the task's worktree and no MCP servers.
- The task lead and the Chief get MCP and pup.
- Anything that deploys, deletes or spends money asks the user in a confirm popup first.

What is known:
- A working folder does not restrict what an agent can read. Putting the Chief in `~/.pi/chief` limits nothing.
- The extension can block a tool call by name and show the reason (`tool_call` hook, proven by the edit guard), and can show a confirm popup. Backlog MCP tools are already told apart by name.
- pi-gui has per-thread extension flags, which could carry a per-role setting.
- Remote commands over SSH are outside any local restriction (see the remote execution task).
- Community packages are third-party code running with the user's access: each is read before install and pinned to a version.
- "Verify, do not defer" already names the things only the user can supply: a decision, a credential or sign-in, or approval to spend money or take an irreversible action. Today that is a prompt, not a block.

Open questions:
- Does the user accept the recommendation, or want something looser or stricter?
- How is "deploys, deletes or spends money" recognised: by MCP tool name, by shell command, or both?
- How are a worker's shell commands kept inside its worktree, given shell access is general?
- Does the PR Babysitter count as a worker here? It needs `gh` and push access.
- Is OpenRouter spend capped only by the key's own spend cap, or also by a popup?

This is deferred item 5.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user's answer to open question 1 is recorded as an OpenSpec spec in this repo with a Verified by command per scenario
- [ ] #2 If the recommendation is adopted: a new implementer, verifier or reviewer thread has no Vercel, Cloudflare or OpenRouter tool available, checked by a test of the extension
- [ ] #3 If the recommendation is adopted: a worker's write to a path outside its task worktree is refused and the reason is shown in the thread
- [ ] #4 If the recommendation is adopted: a lead's call to an MCP tool that deploys, deletes or spends shows a confirm popup, and declining it stops the call
- [ ] #5 A backlog MCP tool call from any role still succeeds
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: The browser assistant epic TASK-346 adds a new class of action needing limits: logging into the user's accounts with keychain credentials and acting on websites. Its discovery TASK-346.1 covers approval, unattended workers and irreversible site actions; keep the two consistent.
<!-- SECTION:NOTES:END -->
