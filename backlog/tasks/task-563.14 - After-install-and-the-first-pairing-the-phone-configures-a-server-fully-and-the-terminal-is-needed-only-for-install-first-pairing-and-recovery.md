---
id: TASK-563.14
title: >-
  After install and the first pairing, the phone configures a server fully, and
  the terminal is needed only for install, first pairing and recovery
status: To Do
assignee: []
created_date: '2027-01-01T19:25:54Z'
updated_date: '2027-01-01T19:33:45Z'
labels:
  - server
  - remote
  - ios
dependencies:
  - TASK-563.2
  - TASK-563.9
documentation:
  - docs/remote-architecture.md
  - docs/remote-threat-model.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 847000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "Also have we considered settings? If I pair phone with a headless server, it might be preferable to allow configuring the host fully via the phone instead of requiring ssh connections". A server has no window, so today every setting that the phone does not offer needs the server's terminal.

What the epic already covers:
- Setup: model sign-ins, GitHub, the git name and email, the default model and effort, in the terminal (TASK-563.3) and on the phone (TASK-563.9).
- Projects: add and remove, in the terminal or on the phone (TASK-563.4).
- The phone finishes an MCP server's sign-in for its host (openspec/specs/mcp-sign-in).

What still needs the terminal after those tasks:
- Devices: listing and revoking paired devices (TASK-563.2 puts them in the terminal).
- The host's settings. On 2027-01-01 the desktop's Settings has these sections: General, Appearance, Notifications, Agent turns, Shortcuts, Providers, Models, MCP, Lead decisions and Experimental (apps/desktop/src/features/settings/settings-sections.tsx), next to the Skills, Extensions and Scheduled views. The phone's Settings tab shows only the connection, notifications, Unpair and About (openspec/specs/ios-app).
- Upkeep of the server: its version and health, logs, update and restart (TASK-563.6 gives documented commands).

Appearance, Shortcuts and desktop notifications belong to a window, not to a host. They do not apply to a server.

Proposal, not confirmed by the user:
- The rule: after install and the first pairing, everything can be done on the phone. The terminal stays for install, the first pairing, and recovery when the only paired phone is lost.
- The host describes its settings to its clients: name, kind, choices and current value. The shared client core shows them, so a new host setting needs no new screen in the iOS app, and a desktop client (TASK-584.2) gets the same.
- Most settings add no new risk, because a paired phone can already run code on the host through a prompt. Three kinds do: adding or removing devices, entering secrets, and later registering executors (TASK-584.7). The phone asks for Face ID or the passcode before those, and a saved secret is never shown in full (as in TASK-563.9).
- Not proposed: settings changed only by asking an agent in a thread. It cannot cover sign-ins, because it needs a model first.

Decided by the user on 2027-01-01 (the answer "Agree" to both points as proposed):
- Changes to devices and to secrets ask for Face ID or the passcode, and so does registering an executor once executors exist (TASK-584.7).
- The proof TASK-563.8 does not wait for this task. The proof needs only the setup finished on the phone.

Read the confirmed decisions in epic TASK-563 before starting. Decision 3 there says that only installing the server and pairing the phone need the terminal.

Needs TASK-563.2 (the phone paired with a server) and TASK-563.9 (setup on the phone, which adds the first settings the phone can change).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On the phone, the user changes each setting of the paired server that applies to a host (agent turns, lead decisions, models, providers, MCP servers and experimental settings), and the server uses the new value without a restart by hand
- [ ] #2 On the phone, the user turns the server's skills and extensions on and off, and sees, pauses and removes its scheduled tasks
- [ ] #3 On the phone, the user sees the server's paired devices and removes one; before removing the phone in hand, the app says that the terminal is then needed to pair again
- [ ] #4 On the phone, the user sees the server's version and health and its recent log lines, and updates and restarts the server; the phone reconnects afterwards without pairing again
- [ ] #5 Changes to devices and to secrets ask for Face ID or the passcode on the phone, and a saved secret is never shown in full
- [ ] #6 Settings that belong to a desktop window (appearance, shortcuts, desktop notifications) are not offered for a server
- [ ] #7 A setting that is added to the host later shows on the phone without a change to the iOS app's Swift code
- [ ] #8 Install, the first pairing and recovery after the only paired phone is lost work in the server's terminal, and the server docs say which steps need it
- [ ] #9 Focused tests cover each kind of setting against the fake host, and the threat model (TASK-563.7) covers settings changed from a phone
<!-- AC:END -->
