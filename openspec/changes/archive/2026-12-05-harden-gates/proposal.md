## Why

An independent review of the lifecycle plugin found ways a gate could pass when it should fail, or be skipped by accident. Each one weakens the promise that nothing is built without an approved, checkable design.

## What Changes

- The build gate fails when the change folder is missing or has no scenarios, and when the specs were edited after the user approved them.
- A task stays tied to the change that was approved; swapping the change means going back to design.
- A closed or merged pull request no longer counts as "a pull request exists".
- A blocking review finding counts as open however its line is decorated.
- The task state file cannot be edited directly at any stage.
- A worker whose brief could not be read stays blocked instead of becoming a lead on its next message, and a corrected brief clears the block. A header wrapped in backticks, bold or a quote mark is read.
- The pull request base can be pinned per repository in `openspec/lifecycle.json`, and a detached primary checkout gives no base instead of "HEAD". This repository pins `jk`.

## Capabilities

### New Capabilities

### Modified Capabilities

- `build-gate`: missing or empty change, approved spec pinned, pull request must be open.
- `review-gate`: decorated blocking findings.
- `edit-guard`: task state file protected.
- `role-models`: decorated headers, sticky brief errors, roles never change.
- `task-state`: approved change is locked, pull request base.

## Impact

- `plugins/lifecycle` only. No change to the desktop app.
