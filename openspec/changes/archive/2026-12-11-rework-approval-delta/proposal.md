## Why

Sometimes the user approves a design, and later a review finds that a scenario must change. The lead then moves the task back to design, the designer edits the spec, and the lead asks for approval again. Today the second approval card looks exactly like the first one. It does not say why the approved design is reopened. It does not say what changed since the user approved it. The user must reread the whole spec and guess.

## What Changes

- **The lead must say why.** When the lead moves a Spec task back to discuss or design after the user approved its spec, `set_stage` needs a `reason`. Without it, the move is refused. The plugin keeps the reason in the task state until the user approves again.
- **The plugin keeps a copy of what the user approved.** Each time the user approves a design, the plugin saves the text of the change's spec files, exactly as the card showed them, to `.pi/task/approved/<change>/specs/`. The design check, the card and the copy all use one reading of the change. If a spec file changes after that reading, or the copy or the task state cannot be saved, the task stays in design, the earlier copy stays whole, and the lead is told why. The copy stays out of git. The next approval replaces it. Going back to design keeps it.
- **A re-approval card shows the reason and the changes.** When a copy exists, the approval card:
  - has the title "Approve design: <task> (changed since approval)",
  - starts its message with "Why it changes" (the lead's reason) and "What changed since you approved it",
  - has a new first tab "Changes" with the same content as an outline,
  - keeps the Proposal, Specs and Design tabs as they are.
- **Changes are listed per requirement and per scenario.** Each one is marked Added, Removed or Changed. A changed text is shown as a short `diff` block with the old and the new lines. When no requirement or scenario changed, the card says so in one sentence.
- **The delta section counts.** A requirement that moves between ADDED, MODIFIED and REMOVED is marked Changed, with a line such as "Moved from ADDED to REMOVED.". A new entry under REMOVED is marked Removed, because the change now deletes that requirement. An approved entry under REMOVED that is gone now is marked Changed, with the line "No longer under REMOVED: this change no longer deletes it.".
- **Badges get colors.** An outline badge can carry an optional tone: `added`, `removed` or `changed`. The card colors the badge green, red or amber. Scenarios in an outline can now carry a badge too. Badges without a tone look as today.
- The first approval of a design looks exactly as today.

Out of scope:

- Plan tasks. Re-approving a plan stays as today.
- Changes to proposal.md, design.md or tasks.md. Only the spec files are compared.
- Changes to text outside requirements, such as a Purpose section or a RENAMED section.
- The "Modified" and "Removed" badges of the Specs tab keep their neutral look. They mean "compared with the main spec", not "compared with your approval", so they get no tone.
- Any main-process, IPC or persisted app state change beyond the new optional outline fields.
- The build gate's failure text "Go back to design (set_stage design) ..." in `gates.ts` stays as it is. When the lead follows it without a reason, the `set_stage` refusal says that a reason is needed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: reopening an approved spec needs a reason; each approval keeps a copy of the approved specs; a re-approval card shows the reason and the changes per requirement and scenario.
- `role-instructions`: the lead's Review instructions say to give a reason when the lead takes an approved spec back to design.
- `user-questions`: outline items and their details can carry a badge with a tone, and the card colors toned badges.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `set_stage` checks and stores the reason, saves the copy on approval, and builds the re-approval card.
- `plugins/lifecycle/src/design-changes.ts` (new): the copy, the comparison and the "Changes" tab.
- `plugins/lifecycle/src/ask.ts`: outline types get the optional tone and detail badge, and `specOutline()` accepts the same removal syntax as OpenSpec (any-case section headings, bulleted removal lines).
- `plugins/lifecycle/src/state.ts`: new optional `reworkReason` in the task state.
- `plugins/lifecycle/prompts/lead.md`: the lead gives a reason when it reopens an approved spec.
- `packages/session-driver/src/types.ts`, `packages/pi-sdk-driver/src/confirm-tabs.ts`: the optional tone and detail badge.
- `apps/desktop/src/features/extensions/tab-outline.tsx`, `apps/desktop/src/styles/main.css`: colored badges, and badges on scenarios, in both layouts.
