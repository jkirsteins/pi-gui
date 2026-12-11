## ADDED Requirements

### Requirement: Review fixes are amended in review and re-checked at monitor

The designer's instructions SHALL say that fixing tests or code so a check passes is not a contract change, and that the designer edits a changed contract in review. The lead's instructions SHALL keep the task in review, call `amend_contract` after the fixes are pushed, and say the pr and monitor gates skip a check that passed on the same code.

#### Scenario: Amend in review and re-check at monitor in both prompts

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and the "Review findings" section of `plugins/lifecycle/prompts/designer.md` are read
- **THEN** one line of the designer's section says that fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and its `Verified by` command stay the same
- **AND** one line of the designer's section says that when a fix changes what a scenario says, the designer edits the delta specs (in a Plan task, the plan file) in the review stage, gives every new or changed scenario a "Verified by" line, reports each added, removed or reworded scenario to the lead, and that the task does not go back to design
- **AND** one line of the lead's section says the task stays in review and does not go back to design, says to call `amend_contract` with a `reason` after the implementer reports the fixes pushed and before the second pass, and says it stays the same fix round
- **AND** one line of the lead's section says that in a Spec task the `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, skips a check that already passed on the same code, and that a failing check goes to the implementer before `set_stage` with `stage: "monitor"` is called again
- **AND** the PR section of the lead's instructions says the `set_stage` call with `stage: "pr"` runs every check and that a check that already passed on the same code is not run again, and no longer says it "re-runs every check"
- **AND** neither file contains "Send the implementer the fixes only after the user approves the changed contract" or "The lead takes the task back to design"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "review fixes are amended in review and re-checked at monitor"`

## MODIFIED Requirements

### Requirement: The lead gives a reason when it reopens an approved spec

The lead's instructions SHALL tell the lead to pass a `reason` whenever it calls `set_stage` with stage "design" to change an approved contract: in the Build section when the PR gate says the specs changed after approval, and in the Review section when `amend_contract` says the approved copy cannot be trusted. The reason SHALL be written for the user, because the user sees it on the next approval card.

#### Scenario: Review section asks for a reason

- **WHEN** the Build and Review sections of `plugins/lifecycle/prompts/lead.md` are read
- **THEN** one line of the Build section says that when the PR gate says the specs changed after approval, the lead calls `set_stage` with `stage: "design"` and a `reason` that explains why the approved contract must change, and that the user sees it on the next approval card
- **AND** one line of the Review section says the same for the case where `amend_contract` says the approved copy cannot be trusted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead gives a reason when it takes an approved spec back to design"`

## REMOVED Requirements

### Requirement: A review fix that changes a scenario goes back through design

**Reason**: A contract change found in review is now amended in place with `amend_contract`. The trip back through design, build and pr repeated the full approval card and every scenario check.

**Migration**: The lead calls `amend_contract` in review, as the requirement "Review fixes are amended in review and re-checked at monitor" describes. Going back to design with `set_stage` stays possible, for example when the saved copy of the approved specs is missing.
