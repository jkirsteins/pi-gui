## ADDED Requirements

### Requirement: The lifecycle section binds only Lifecycle tasks

The lifecycle section that the setup writes into the root `AGENTS.md` SHALL say that its rules hold only in a pi-gui Lifecycle task, and that a Freeform thread changes code directly. It SHALL NOT say that its rules hold outside the task lifecycle. A project that already has an older section keeps it; nothing migrates it.

#### Scenario: The section binds only Lifecycle tasks

- **WHEN** `LIFECYCLE_SECTION` in `plugins/lifecycle/src/setup.ts` is read
- **THEN** it has the line `- These rules hold only in a pi-gui Lifecycle task. A Freeform thread changes code directly.` word for word, it contains "`openspec/changes/`", "approved" and "`openspec/specs/`", and it does not contain "inside or outside the task lifecycle"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "the lifecycle section binds only Lifecycle tasks"`
