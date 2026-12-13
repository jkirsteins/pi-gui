# Spec Delta

## MODIFIED Requirements

### Requirement: The reviewer reviews one commit and only reports

The reviewer's instructions SHALL tell it to record the head commit it reviews at the top of the review log, to change no file other than the review log, and never to fix or rewrite code itself.

#### Scenario: Pinned commit and no edits

- **WHEN** the reviewer's instructions are read
- **THEN** they tell it to write the reviewed head commit SHA into the review log before its findings, and to edit no file except the review log
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer pins the reviewed commit and edits nothing but the review log"`
