## ADDED Requirements

### Requirement: The lead gives a reason when it reopens an approved spec

The lead's Review instructions SHALL tell the lead to pass a `reason` when it calls `set_stage` with stage "design" to change an approved contract. The reason SHALL be written for the user, because the user sees it on the next approval card.

#### Scenario: Review section asks for a reason

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** the line that tells the lead to call `set_stage` with `stage: "design"` also says to pass a `reason` that explains why the approved contract must change, and says the user sees it on the next approval card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead gives a reason when it takes an approved spec back to design"`
