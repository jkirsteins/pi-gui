# spec-checks Specification

## Purpose

Lets CI and agents prove at any time that the repository's accepted specs still hold, by running every scenario's "Verified by" check with one command.

## Requirements

### Requirement: One command runs every check of the main specs

The system SHALL provide a command, run from the repository root as `node plugins/lifecycle/bin/check-specs.mjs`, that runs the "Verified by" command of every scenario under `openspec/specs` with the repository root as the working directory, prints exactly one line per scenario to standard output saying whether it passed or failed and naming the scenario, exits 1 when any check fails or any scenario has no check, and exits 0 otherwise.

#### Scenario: Every check passes

- **WHEN** every scenario under `openspec/specs` has a check and every check exits zero
- **THEN** the command exits 0
- **AND** standard output has exactly one line per scenario, each marking it as passed and naming it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "every scenario passing exits 0 with one pass line per scenario"`

#### Scenario: A failing check fails the command

- **WHEN** one scenario's check exits non-zero and another scenario's check exits zero
- **THEN** the command exits 1
- **AND** the failing scenario's line marks it as failed and names it, and the passing scenario's line marks it as passed
- **AND** the failing command's output is printed so the failure can be diagnosed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "a failing check exits 1 and marks only its scenario as failed"`

#### Scenario: A scenario without a check fails the command

- **WHEN** a scenario under `openspec/specs` has no "Verified by" line and every other check passes
- **THEN** the command exits 1
- **AND** that scenario's line marks it as failed, names it, and says it has no check
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "a scenario without a check exits 1 and is reported as failed"`

#### Scenario: A shared command runs once

- **WHEN** several scenarios name the same "Verified by" command
- **THEN** that command is run exactly once
- **AND** every scenario that shares it still gets its own line with the command's result
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "a command shared by several scenarios runs once"`

#### Scenario: Checks run in the repository root

- **WHEN** the command is started in a repository root and a check uses a path relative to that root
- **THEN** the check sees the repository root as its working directory and passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "checks run with the repository root as working directory"`

#### Scenario: Large output from a passing check does not fail it

- **WHEN** a check exits zero after printing more than 1 MiB
- **THEN** the command reports that scenario as passed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "a passing check with more than 1 MiB of output still passes"`

#### Scenario: A failing check's whole output is shown

- **WHEN** a check exits non-zero after printing a large amount of output ending in a marker line, and standard error is a pipe
- **THEN** the marker line appears on standard error
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/check-specs.test.ts "the whole output of a failing check reaches stderr"`
