---
id: TASK-18
title: Datadog pup skills for pi
status: Done
assignee: []
created_date: '2026-12-05T18:01:24Z'
updated_date: '2026-12-05T19:20:08Z'
labels:
  - plugin
milestone: m-0
dependencies: []
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: chore
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: goal 3 of the design is that Datadog `pup` skills are available to pi agents, so a thread can answer a Datadog question. Like the MCP servers this is not needed for working on the fork, but it is a single step.

Decided:
- Install with `pup skills install --dir ~/.pi/agent/skills --type skill`. That installs the seven `dd-*` skills into pi's shared skills folder, used by both the pi CLI and pi-gui.
- Only the "skill" type entries are installed. pup's "agent" type entries are in Claude Code's format and are not installed (writer's call).

State when the design was written: `pup` 0.38.0 is installed via Homebrew and signed in to datadoghq.eu. `pup auth login` is one of the manual steps on a new machine and goes on the checklist in the setup doc.

Things to know: workers currently have the user's full `pup` access. Limits are a Later task (open question 1 of the design).

Design's done-when for this part: a pi thread can answer a Datadog question using pup.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ls ~/.pi/agent/skills | grep -c '^dd-' prints 7
- [ ] #2 pi lists the seven dd-* skills in a new session
- [ ] #3 No pup agent-type entry is present under ~/.pi/agent/skills
- [ ] #4 A pi thread asked a read-only Datadog question answers it by running pup
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. 'pup skills install --dir ~/.pi/agent/skills --type skill' installed the seven dd-* skills.
<!-- SECTION:FINAL_SUMMARY:END -->
