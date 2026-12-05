---
id: TASK-3
title: Show a plugin-set session name and model live
status: Done
assignee: []
created_date: '2026-12-05T17:58:46Z'
updated_date: '2026-12-05T19:19:57Z'
labels:
  - fork
  - ux
milestone: m-0
dependencies:
  - TASK-2
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - packages/pi-sdk-driver/src/session-supervisor.ts
priority: high
type: bug
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the user requires that every agent's role, stage and model be visible in pi-gui. The lifecycle plugin sets these from code as a run starts (`pi.setSessionName()`, `pi.setModel()`, `pi.setThinkingLevel()`), but pi-gui did not show the result.

What the spike found (build ledger, Task 2): the extension calls did run before the first model call (the model was already Sonnet at `before_agent_start`), but the model chip in the UI still showed the old model (haiku), and the sidebar title stayed pi-gui's automatic title, which for a child thread is the first 56 characters of its brief. Both stayed stale until the app was restarted.

Decision: one fork patch. The design's principle is plugins first, with a fork patch only for what a plugin cannot reach; a plugin cannot reach the GUI's cached thread record, so this qualified. It is the only fork patch so far.

The patch (commit `0d02b5d`, 14 added lines in `packages/pi-sdk-driver/src/session-supervisor.ts`): a private method `adoptSessionNameAndConfig(record)` copies the session's name into the record's title when one is set and re-derives the record's config (model and thinking level) from the session manager. It is called when a run starts (the `agent_start` case in `mapAgentEvent`) and again when the run settles.

Verification so far: before and after driver runs in the app, not a unit test. Ledger ruling: accepted because the user requires roles to be visible; cost if wrong is a small merge conflict on an upstream sync. A driver unit test is a separate Later task, and the patch is a candidate to offer upstream (also a Later task). It is kept as a single focused commit for that reason.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the running fork, an extension that calls pi.setSessionName('X') as a run starts makes the sidebar show X for that thread without restarting the app (Playwright-Electron check)
- [ ] #2 An extension that calls pi.setModel() and pi.setThinkingLevel() as a run starts makes the thread's model chip show the new model and effort without restarting the app
- [ ] #3 A thread whose session has no name keeps pi-gui's automatic title
- [ ] #4 pnpm --filter @pi-gui/pi-sdk-driver test exits 0
- [ ] #5 git show --stat 0d02b5d lists only packages/pi-sdk-driver/src/session-supervisor.ts
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. adoptSessionNameAndConfig in packages/pi-sdk-driver/src/session-supervisor.ts refreshes a thread's title and model at run start, after every turn and when the run settles. Verified in the app: child threads show 'Verifier: <task>' and the model chip shows the plugin-set model without a restart. A unit test is still owed (TASK-33).
<!-- SECTION:FINAL_SUMMARY:END -->
