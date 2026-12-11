---
id: TASK-297
title: Re-approval card shows why the approved spec changes and what changed
status: Done
assignee: []
created_date: '2026-12-10T07:54:40Z'
updated_date: '2026-12-11T12:45:26Z'
labels:
  - lifecycle
  - approval-card
dependencies: []
references:
  - openspec/changes/rework-approval-delta/
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/ask.ts
  - packages/pi-sdk-driver/src/confirm-tabs.ts
  - apps/desktop/src/features/extensions/tab-outline.tsx
parent_task_id: TASK-305
priority: medium
type: feature
ordinal: 305000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Problem
When a spec the user already approved is reopened (usually after a review finds a scenario must change), the lead moves the task back to design and later asks for approval again with set_stage build. Today the user then sees the full design approval card again, exactly as on first approval, with no context: no reason why the approved contract is being pushed back on, and no view of what changed since the approved version.

## Decided with the user
- Rationale comes from the lead: set_stage to design (or discuss) on a Spec task whose spec was already approved (approvedSpec fingerprint present) must carry a `reason`; without it the move is refused. Stored in task state as `reworkReason`, cleared on the next approval, dropped by switch_task_kind.
- On every approval the plugin saves a copy of the approved spec files at `.pi/task/approved/<change>/specs/` (never committed, replaced on each approval, kept when going back to design).
- Re-approval card (only when that copy exists): title "Approve design: <task> (changed since approval)" (keeps the DESIGN_APPROVAL_TITLE_PREFIX so the workflow board still lists it). A new first tab "Changes" whose outline starts with a "Why it changes" group, then each requirement and scenario marked Added, Removed or Changed (matched by name, whitespace-normalized; changed text as a diff block). If nothing changed it says "No requirement or scenario changed since you approved it." Proposal, Specs and Design tabs unchanged. The message also carries the reason and delta for the terminal and workflow board (pi-gui shows the message only when there are no tabs).
- Colors: optional badge tone on outline items and details (added/removed/changed), passed through HostUiOutlineItem and validated in pi-sdk-driver confirm-tabs.ts (unknown tone dropped, item kept), rendered as tinted pills (green/red/amber from --success-ink/--error-ink/--warning-ink) in both folded and two-pane layouts. Only the badge is colored. The Specs tab's existing Modified/Removed badges stay neutral.
- lead.md Review section tells the lead to pass a reason when reopening an approved spec.

## Out of scope
Plan tasks; diffing proposal.md, design.md or tasks.md; changing the gates.ts go-back-to-design text; detecting a requirement moving between ADDED/MODIFIED with same text or Purpose text changes.

## Contract
OpenSpec change `rework-approval-delta` (8 scenarios), built in pi-gui worktree task "Rework approval delta". Possible merge overlap with the "Recap on merge and archive cards" task (both touch setStage in plugins/lifecycle/extensions/lifecycle.ts) and with "Faster review fix rounds" (back-to-design flow).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Going back to design after approval without a reason is refused; with a reason it moves, stores reworkReason and keeps the approved copy
- [x] #2 Each approval saves a copy of the approved specs and replaces the previous one
- [x] #3 A re-approval card has the changed-since-approval title, a first Changes tab with the reason and delta, and the usual tabs after it; approving clears the reason
- [x] #4 The Changes tab marks added, removed and changed requirements and scenarios and ignores whitespace-only edits
- [x] #5 A reopened spec with no requirement or scenario changes says so
- [x] #6 The driver passes a known badge tone through and drops an unknown tone while keeping the item
- [x] #7 Added, removed and changed badges have distinct colors in both spec layouts in the Electron app
- [x] #8 lead.md tells the lead to pass a reason when it takes an approved spec back to design
- [x] #9 First approval card is unchanged
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #74 (merge commit 8635b0e1), OpenSpec change rework-approval-delta (archived 2026-12-11). Reopening an approved spec (set_stage design or discuss) now needs a reason, which is stored as reworkReason. Each approval saves a plain-text copy of the approved specs to .pi/task/approved/<change>/specs/. The copy is published by renames with a rollback, and the design check, the card and the copy all read one snapshot. The re-approval card is titled "Approve design: <task> (changed since approval)". Its first tab, "Changes", shows the reason, then requirements and scenarios marked Added, Removed or Changed with diff blocks. The delta section (ADDED/MODIFIED/REMOVED, any case, bulleted removals) counts in the comparison. Outline badges carry a tone (green, red or amber) through the driver to both desktop layouts. lead.md asks for the reason. 12 scenarios. Follow-ups: TASK-320, TASK-321, TASK-324, TASK-325, TASK-326.
<!-- SECTION:FINAL_SUMMARY:END -->
