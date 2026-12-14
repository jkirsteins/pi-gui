# contract-amendments Specification

## Purpose

Lets the task lead change an approved contract during review without leaving the review stage. Only the changes are checked, and the user approves them on a card that shows only the changes since approval.

## Requirements

### Requirement: The lead amends the contract in review

The system SHALL give the lead a tool, `amend_contract`, that records a change to an approved Spec contract and keeps the stage at review. It SHALL run the design script gate, then a model check of the changes, then the checks of added and changed scenarios only. It SHALL then always ask the user on the re-approval card cut to the changes since approval. Only a confirmed card SHALL record the amendment, and only if the specs did not change meanwhile.

#### Scenario: An amendment runs only the changed checks and asks with the changes

- **WHEN** a Spec task with the change `greeting` and three scenarios is approved through `set_stage` with stage build and then set to review, and the check of the third scenario is `exit 1`
- **AND** the designer changes only the `Verified by` command of the first scenario to `test -f reworded`, deletes the second scenario, adds a scenario "Wave on return" checked by `test -f added`, and leaves the third as it was
- **AND** the lead calls `amend_contract` with a reason before the files `reworded` and `added` exist in the worktree
- **AND** after both files are created and every file is committed, the lead calls `amend_contract` with a reason twice, and the user declines the first card and confirms the second
- **AND** while the model check of the confirmed call runs, the saved copy of the approved specs is overwritten with the current delta spec
- **THEN** the first call shows no card, is refused, names `test -f reworded` and `test -f added`, and leaves the approved fingerprint and the saved copy unchanged
- **AND** the check `exit 1` of the unchanged third scenario never runs: no reply names the third scenario, and the confirmed call records the amendment
- **AND** `openspec validate greeting --strict` ran during each call
- **AND** both cards have the title "Approve design: <task name> (changed since approval)" and exactly one tab, "Changes", whose outline's first group is "Why it changes" with the reason
- **AND** each card's message starts with "**Why it changes**" and the reason, shows the first scenario's old command on a line starting with "-" and its new command on a line starting with "+", contains "Added scenario: Wave on return" and "Removed scenario: " with the second scenario's name, and contains neither the third scenario's name nor "Acceptance criteria"
- **AND** after the decline, the approved fingerprint and the saved copy are unchanged
- **AND** after the confirm, the approved fingerprint and the fingerprint of the saved copy are the fingerprint of the current delta specs, the stage is review, and the check ledger has passing entries for `test -f reworded` and `test -f added` with the tree hash of HEAD and no entry for `exit 1`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment runs only the checks of added and changed scenarios and asks with the changes"`

#### Scenario: A spec edited while the card is open is not approved

- **WHEN** the lead calls `amend_contract` for a reworded scenario, and a word in a delta spec is changed while the card is open, before the user confirms
- **THEN** the call is refused, says the specs changed while the card was open, and the approved fingerprint and the saved copy are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a spec edited while the amendment card is open is not approved"`

### Requirement: An independent check judges the amendment before the card

Before the card, the system SHALL put the changes, `proposal.md` and the approved specs to a fresh model with a fixed checklist. Besides the design checklist's items on checks and outcomes, it SHALL ask whether every added or changed scenario serves something the proposal says will change, and whether one repeats an approved scenario with a weaker check. When the check does not pass, the system SHALL show no card, run no scenario check, change nothing, and give the lead the findings.

#### Scenario: A failed amendment check shows no card

- **WHEN** a Spec task's design is approved through `set_stage` with stage build and the task is set to review, the designer adds a scenario, and the gate model answers the amendment check with a failing verdict whose reason is "The scenario is outside the proposal"
- **THEN** `amend_contract` is refused, its reply contains "The scenario is outside the proposal", no card was shown, the added scenario's check did not run, and the task state is the same as before the call
- **AND** the prompt sent to the gate model contains the proposal's text, the name of an approved scenario that did not change, the added scenario's name, and the checklist items "serves something proposal.md says will change" and "with a weaker check"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a failed amendment check shows no card and gives the lead its findings"`

### Requirement: An untrusted amendment changes nothing

The system SHALL refuse `amend_contract` from any thread but the lead, at any stage but review, and in a Spec task when the saved copy of the approved specs is missing or does not match the approved fingerprint. A refused call SHALL change no task state, show no card and call no model. A refusal because of the saved copy SHALL tell the lead to call `set_stage` with stage design and a `reason`.

#### Scenario: Calls that cannot be trusted are refused

- **WHEN** a Spec task's design is approved through `set_stage` with stage build, and a delta spec is then edited
- **AND** `amend_contract` is called by a designer thread at stage review, by the lead at stage pr, by the lead at stage review after the saved copy was deleted, and by the lead at stage review after one word of a restored saved copy was changed
- **THEN** every call is refused, and the last two replies name `set_stage`, stage design and a `reason`
- **AND** after each call the task state is the same as before it, no card was shown, and the gate model got no new prompt
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment is refused for another role, another stage, or a missing or edited approved copy"`

### Requirement: A Plan task amends with the plan diff

In a Plan task, the system SHALL save a copy of the plan when the user approves it. `amend_contract` SHALL then always ask the user on a confirm card titled "Approve plan change: <task name>?". The card SHALL show the lead's reason and a diff of the plan against the approved copy, leaving out every `## Review fix round` section of both. No model check and no checks SHALL run. Only a confirmed card SHALL replace the copy.

#### Scenario: The plan diff is shown, not the whole plan

- **WHEN** a Plan task's first `set_stage` with stage build is confirmed on the card but refused, because another session moved the task to build while the card was open, and the task is then set back to design
- **AND** its plan is then approved through `set_stage` with stage build and the task is set to review
- **AND** the designer replaces the line under "## Approach" and appends a section "## Review fix round 1" to the plan file
- **AND** the lead calls `amend_contract` with a reason three times, and the user declines the first card and confirms the second
- **THEN** the refused call leaves no saved copy of the plan
- **AND** the two amendment cards have the title "Approve plan change: <task name>?", and their message contains the reason, the old line after a "-" and the new line after a "+", and contains neither the line under "## Context" nor "Review fix round"
- **AND** the third call shows no card and says there is nothing to amend
- **AND** the gate model got no prompt from these calls, and the stage is review after each of them
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a Plan task amendment shows only the plan diff"`

### Requirement: An amendment can change the review bar

`amend_contract` SHALL treat a change to the review bar as a change to the approved contract, also when no requirement or scenario changed. Its card SHALL show the old and the new review bar as a `diff` block under the heading "Review bar", in the message and as a group of the "Changes" tab. A confirmed card SHALL record the new fingerprint and save the new review bar in the approved copy.

#### Scenario: An amendment that changes only the review bar

- **WHEN** a Spec task with the change `greeting` and a `design.md` whose review bar is "Logic only." is approved through `set_stage` with stage build, and then set to review
- **AND** the designer changes the review bar to "Logic and rendering." and changes nothing else
- **AND** the lead calls `amend_contract` with a reason, and the user confirms the card
- **THEN** right after the approval, the fingerprint of the saved approved copy equals the approved fingerprint
- **AND** the reply does not say that there is nothing to amend
- **AND** the card's message contains "Review bar", a line that starts with "-" and contains "Logic only.", and a line that starts with "+" and contains "Logic and rendering."
- **AND** the outline of the card's "Changes" tab has a group titled "Review bar"
- **AND** after the confirm, the approved fingerprint, the fingerprint of the current change and the fingerprint of the saved approved copy are equal, and the stage is review
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment that changes only the review bar shows its diff and records it"`

### Requirement: The plan amendment card carries the plan change as a tab

In a Plan task, the `amend_contract` card SHALL have exactly one tab, "Changes". Its markdown SHALL be the card's message. Its outline SHALL have two groups without items: "Why it changes" with the reason as its text, and "Plan" with the plan's `diff` block as its text and a `change` whose `before` and `after` are the approved plan and the current plan, both without their `## Review fix round` sections. The message SHALL stay as it is.

#### Scenario: The plan change as a Changes tab

- **WHEN** a Plan task's plan is approved through `set_stage` with stage build, the task is set to review, the designer replaces the line under "## Approach" and appends a section "## Review fix round 1", and the lead calls `amend_contract` with the reason "Shard the files"
- **THEN** the card has exactly one tab, labelled "Changes", whose markdown equals the card's message
- **AND** its outline's groups are "Why it changes" with the text "Shard the files", and "Plan" with a `diff` block as its text that has the old line after "-" and the new line after "+"
- **AND** the group "Plan" has a `change` whose `before` is the whole approved plan and whose `after` is the whole current plan without its section "## Review fix round 1", each as a text that ends with one line break
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a Plan task amendment card carries the plan change as a Changes tab"`
