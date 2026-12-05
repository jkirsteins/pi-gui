---
id: TASK-22
title: Tell a parent thread when a child finishes
status: To Do
assignee: []
created_date: '2026-12-05T18:03:53Z'
labels:
  - fork
  - plugin
  - lifecycle
milestone: m-1
dependencies:
  - TASK-11
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
priority: medium
type: feature
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: a lead starts workers and then needs to know when each one is done. Today it is not told. If the worker forgets to report, the lead waits forever or the user has to nudge it.

What is known:
- pi-gui constraint (design): child threads receive only a prompt, and the parent is not told when they finish.
- Spike result (build ledger): `create_child_thread` returns at once with "initialPrompt: running"; the parent is NOT woken when the child finishes.
- MVP workaround: every worker's role prompt tells it to report back to the lead with pi-gui's existing message tool. This is instruction-only and not enforced by code.

What the design wants: when a child's run finishes or stops needing input, the parent thread receives a short automatic message naming the child and its status. The design files this under the minimal fork patch (section 3), with the stated fallback being exactly today's instruction-based reporting if the patch proves too invasive. It is deferred item 2, the first thing to build after the MVP and the pi bump.

Constraints:
- Plugins first: a fork patch only for what a plugin cannot reach, and no policy in the fork.
- The design asked to verify first that the notification can be added without touching pi internals. pi-gui already reaches into private pi APIs in three compat files, and every extra patch makes upstream merges dearer.

Open questions:
- Can it be done without a fork patch at all, for example from the plugin running in the child thread? Not tested.
- What counts as "stops needing input", and which statuses are reported (finished, failed, waiting for the user, stopped by the user)?
- How to avoid a double report when the worker also reports by instruction. Should the instruction be removed once this works?
- Should the message wake an idle parent and start a run, or only queue? Upstream added cross-project thread messaging with queue receipts (PR #302), which may be the piece to build on.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a child thread's run finishes, its parent receives one message naming the child and its status, and the child's session shows no message tool call that sent it
- [ ] #2 An idle parent is woken by that message and continues its work without a user message
- [ ] #3 A child that stops to wait for input produces a message with that status
- [ ] #4 A child that fails or is stopped produces a message with that status
- [ ] #5 One finished run produces exactly one message to the parent
- [ ] #6 pnpm check exits 0, and if a fork patch was needed it is a separate focused commit with a driver test
<!-- AC:END -->
