## ADDED Requirements

### Requirement: A pill draws its model mark after the label

A pill with a `model_mark` SHALL draw the desktop's glyph after its label: the Claude logo in #D97757, or the OpenAI logo or generic glyph in the pill's text colour. The mark SHALL be its own accessibility element `pill-<id>-model-mark` labelled "Claude model", "OpenAI model" or "Model". The pill's label, value, selection and tap SHALL not change; a tap on the mark SHALL open the thread. The demo SHALL give some pills a provider (see design.md).

#### Scenario: Worker and helper pills show their model mark and the Lead and Workflow pills show none

- **WHEN** the user taps "Try demo", opens "Run epic TASK-30" and taps the "TASK-30.1" pill
- **THEN** within 10 seconds `pill-demo-6-model-mark` exists with the label "Claude model" and `pill-demo-7-model-mark` exists with the label "OpenAI model"
- **AND** each of those two marks lies inside its pill's frame, right of the pill's horizontal centre
- **AND** `pill-demo-6` is still labelled "Designer" and `pill-demo-7` "Implementer"
- **AND** neither `pill-demo-5-model-mark` (the "Lead" pill) nor `pill-demo-8-model-mark` (the "Workflow" pill) exists
- **WHEN** the user taps `pill-demo-6-model-mark`
- **THEN** within 10 seconds `pill-demo-6` is selected and the "Chat with Workflow" button shows
- **WHEN** the user goes back to the thread list and opens "Write the release notes"
- **THEN** within 10 seconds `pill-demo-10-model-mark` exists with the label "Model", and `pill-demo-9-model-mark` does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark`
