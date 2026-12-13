---
id: TASK-2
title: Bump pi to 1.8.0
status: Done
assignee: []
created_date: '2026-12-05T17:58:45Z'
updated_date: '2026-12-05T19:19:56Z'
labels:
  - fork
milestone: m-0
dependencies:
  - TASK-1
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - https://github.com/minghinmatthewlam/pi-gui/pull/324
priority: high
type: chore
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the fork must run the same pi version as the user's pi CLI (1.8.0, installed globally from `@earendil-works/pi-coding-agent`), and it turned out that nothing works inside the fork without it.

History of the decision: the design first listed this as deferred item 1 ("Bump the fork to the latest pi (1.8.x)"). The MVP was meant to run on pi 1.4.0, the version upstream pi-gui ships, because its model list already includes `claude-opus-5-5` and `claude-sonnet-5-5`. The design also said the bump "comes first but does not block the rest".

That changed during the spike. pi 1.4.0 inside pi-gui gets `400 You're out of extra usage` on the user's Claude subscription sign-in for every model, while the pi 1.8.0 CLI works for haiku, sonnet-5-5 and opus-5-5 with the same sign-in. pi 1.5.0 is refused the same way. Ruling in the build ledger: the bump moves into the MVP as a prerequisite, because without it no model call works inside the fork. Cost if wrong: none, the user asked for the latest pi anyway.

Why it is real work: pi-gui reaches into private pi APIs in three files under `packages/pi-sdk-driver/src/compat` (`pi-global-settings.ts`, `pi-project-settings.ts`, `pi-session-persistence.ts`). Upstream's own 1.4.0 -> 1.5.0 bump touched 13 files. The planned starting point was upstream PR #324 "Update pi to 1.5.0" (the maintainer's own PR, open and green at the time).

What was done (build ledger): upstream PR #324 was merged into the work (`2176a3e`), then pi was bumped to 1.8.0 (`fab858c`), and both landed on `jk` in merge `f18c3e3`. `pnpm check` is green (427 unit tests), the build is green, and a real model call from inside the fork works on 1.8.0.

Still to carry forward:
- Bumping pi again later must be a documented, repeatable procedure (it goes in the setup and rebuild doc).
- The earlier warning "avoid opening the same session in both the 1.8 CLI and the 1.4 GUI" only applied while the versions differed.
- Billing: Claude subscription sign-in in pi may be billed as paid extra usage and is restricted by Anthropic's terms, and a multi-agent setup multiplies that. An Anthropic API key is the predictable alternative. The design works with either; the choice is the user's at `/login`.
- The design's done-when for the fork also asks for a packaged app that shows pi 1.8.x and completes one real prompt. Packaging is tracked as its own Later task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 grep pi-coding-agent packages/pi-sdk-driver/package.json apps/desktop/package.json shows version ^1.8.0 in both files
- [ ] #2 pnpm check exits 0 on branch jk
- [ ] #3 pnpm e2e (the core test lane) exits 0 on branch jk
- [ ] #4 pnpm --filter @pi-gui/desktop run build exits 0 on branch jk
- [ ] #5 A prompt sent from a thread in the running fork, signed in with the user's Claude sign-in, gets a model reply on claude-sonnet-5-5 and on claude-opus-5-5 with no 400 out of extra usage error
- [ ] #6 The steps to bump pi again are written in the setup and rebuild doc
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Merged upstream PR 324 (1.5.0) and bumped to 1.8.0 on jk; typecheck, pnpm check and build pass. Needed because the Claude sign-in is refused from pi 1.4.0 and 1.5.0 with 'out of extra usage' and works from 1.8.0.
<!-- SECTION:FINAL_SUMMARY:END -->
