# backlog-setup Specification

## Purpose

Makes a backlog available in every project: tells whether a project has one and creates one on request, so an idea given to any thread can always be kept.

## Requirements

### Requirement: A project's backlog is detected

The system SHALL treat a project as having a backlog when one of Backlog.md's configuration files exists in it.

#### Scenario: Config file present

- **WHEN** `backlog/config.yml` or `backlog.config.yml` exists in the project
- **THEN** the project has a backlog, and a project with neither has none
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a project has a backlog when one of Backlog.md's config files exists"`

### Requirement: A backlog can be created on request

The system SHALL create a Backlog.md backlog in a project that has none when asked, with changes committing themselves and without remote operations, and in a git repository SHALL commit only the backlog folder.

#### Scenario: Git repository

- **WHEN** a backlog is set up in a git repository
- **THEN** it is initialised, auto-commit is turned on, remote operations are turned off, and only the backlog folder is committed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "setting up a backlog in a git repository initialises it, turns on auto-commit and commits only the backlog folder"`

#### Scenario: Folder that is not a git repository

- **WHEN** a backlog is set up in a folder that is not a git repository
- **THEN** it is initialised without git and no git command runs
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "setting up a backlog in a folder that is not a git repository skips git"`

#### Scenario: Initialisation fails

- **WHEN** Backlog.md cannot initialise the project
- **THEN** the failure is reported with its output and nothing else is run
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a failed initialisation is reported with the tool's output and nothing else runs"`

#### Scenario: Commit fails

- **WHEN** the backlog is created but its folder cannot be committed
- **THEN** the backlog counts as set up and the commit problem is reported
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog.test.ts "a commit that fails is reported but the backlog still counts as set up"`
