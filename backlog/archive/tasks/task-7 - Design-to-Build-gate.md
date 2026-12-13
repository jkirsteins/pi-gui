---
id: TASK-7
title: Design to Build gate
status: Done
assignee: []
created_date: '2026-12-05T17:59:31Z'
updated_date: '2026-12-05T19:20:00Z'
labels:
  - plugin
  - gates
  - openspec
milestone: m-0
dependencies:
  - TASK-5
  - TASK-15
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: acceptance criteria must be agreed before any building, and they must be criteria a machine can check. This gate is the only way into the Build stage. It is what makes "done" mechanical later: all scenario commands pass.

Shape of every gate: a script first, then, only where judgment is needed, one fresh agent with a short fixed yes/no checklist. A gate agent must cite file and line for every "no" and may not add requirements.

This gate has three steps, in order:

1. Script (`designToBuild(root, change, exec)`): `openspec validate <change> --strict` passes; every requirement has at least one scenario; every scenario has a "Verified by" command; the repo's test command runs. It reports one failure line per scenario that has no check.

2. Gate agent: one call to a fresh model (Opus 5.5) with a fixed checklist. Could each check actually fail? Does each scenario state an observable outcome? Is anything in the proposal's scope without a scenario? Does the design still list an assumption the agent could have tested itself (the "verify, do not defer" rule)? The verdict is JSON, `{ pass, failures: [{ item, file, line, reason }] }`. Output that cannot be parsed counts as a fail. The agent exists because the script cannot catch a check that exists but always passes, for example `true`.

3. The user's approval popup (`ctx.ui.confirm`), shown only when both the script and the gate agent pass. If either fails, the design is not approvable and the lead goes back to the user with the failures. The spike confirmed the confirm popup works inside pi-gui (its button reads "Confirm").

Rule this gate enforces, "acceptance criteria are always runnable": every OpenSpec scenario carries a line, exactly ``- **Verified by:** `<command>` ``. The command is exact (a named test, a script), needs no human and exits non-zero on failure. A scenario that cannot be given such a command does not belong in the change: it is reworded into something measurable or cut from scope with the user's agreement. There is no "verified manually".

Why so strict: review cannot add requirements later and "done" is defined as these commands passing, so a vague or uncheckable scenario here would make every later stage a matter of opinion.

Not yet recorded as checked in the ledger: that `openspec validate --strict` accepts a scenario carrying the "Verified by" line (a step in the build plan).

MVP done-when check covered here: "a design with a scenario that has no runnable check is refused at the gate".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test passes the spec parser tests on fixture changes: a scenario with a check, a scenario without one, a requirement without scenarios
- [ ] #2 node --test passes the gate tests with a fake exec: designToBuild fails with one line per scenario missing a check, fails when openspec validate <change> --strict exits non-zero, and passes otherwise
- [ ] #3 node --test passes the gate agent tests with a fake completion: a pass verdict, a fail verdict carrying file and line, and unparseable output treated as fail
- [ ] #4 Run against the real model on a fixture change whose only check is the command true, the gate agent returns fail and names that scenario with file and line
- [ ] #5 openspec validate --strict exits 0 on a change whose scenarios carry the Verified by line
- [ ] #6 In pi-gui, set_stage to build on a change with a scenario lacking Verified by is refused, the title stays [Design] and no approval popup appears
- [ ] #7 With a valid change the approval popup appears; declining leaves the stage at design; confirming moves the title to [Build]
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. set_stage build runs: openspec validate --strict, every scenario has a 'Verified by' command, then a one-call checklist check on Opus, then the user's approval popup. The approved specs are fingerprinted. Verified live: a design whose check was 'true' was refused with file and line. Spec: design-gate.
<!-- SECTION:FINAL_SUMMARY:END -->
