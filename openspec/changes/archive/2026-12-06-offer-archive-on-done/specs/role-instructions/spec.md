# Spec Delta

## ADDED Requirements

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report what was merged and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the app offers the user to archive the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they say the app offers to archive the task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step leaves archiving to the app"`
