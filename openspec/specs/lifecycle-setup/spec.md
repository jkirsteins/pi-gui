# lifecycle-setup Specification

## Purpose

Switches the task lifecycle on in projects that do not have it yet: tells a thread when it runs without the lifecycle, offers the setup, sets up OpenSpec and the agent instruction files, and remembers the user's answer.

## Requirements

### Requirement: A thread without the lifecycle is told so

The system SHALL tell a thread that runs in a task worktree of a git project without `openspec/config.yaml` that the task lifecycle is off and why, and SHALL show "Lifecycle off" in that thread's status line. A thread in the primary checkout, or in a folder that is not a git repository, SHALL get neither.

#### Scenario: Task worktree without OpenSpec

- **WHEN** a thread starts in a task worktree of a git project that has no `openspec/config.yaml`
- **THEN** its system prompt says the lifecycle is off because the project has no OpenSpec, names what the thread runs without (stages, edit guard, always-push), and names the `lifecycle_setup` tool, and its status line reads "Lifecycle off: no OpenSpec in this project"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a task-worktree thread without OpenSpec is told the lifecycle is off and shows it in its status line"`

#### Scenario: Primary checkout and folders outside git

- **WHEN** a thread starts in the primary checkout of a git project without OpenSpec, or in a folder that is not a git repository
- **THEN** its system prompt has no lifecycle-off section, its status line shows no lifecycle marker, and no setup card is shown
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "threads in the primary checkout or outside git are not told about the lifecycle and get no card"`

#### Scenario: The marker on the real app surface

- **WHEN** the desktop app opens a thread in a task worktree of a git project without OpenSpec and the user sends a message
- **THEN** the thread's status dock shows "Lifecycle off: no OpenSpec in this project" and the setup card shows "Set up OpenSpec and the lifecycle (recommended)" as its first option
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer --grep "a task-worktree thread without OpenSpec shows Lifecycle off and the setup card"`

### Requirement: The setup is offered once per project and recommended

The system SHALL, before the first run of a thread the user started in a task worktree of a git project without `openspec/config.yaml`, ask the user in a question card whether to set up the lifecycle, unless the project has declined before. The first option SHALL be the setup, marked recommended. The card SHALL say what the thread runs without. Threads started by a role brief SHALL NOT be asked. A thread without a UI SHALL NOT be asked.

#### Scenario: Setup is the recommended first option

- **WHEN** the user's first message arrives in a task-worktree thread of a git project without OpenSpec that has not declined
- **THEN** before the run starts, a card asks to set up the lifecycle, its options are "Set up OpenSpec and the lifecycle (recommended)" then "Continue without the lifecycle", and its question text names stages, edit guard and always-push
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "the setup card recommends the setup first and says what the thread runs without"`

#### Scenario: Declining is remembered for the project

- **WHEN** the user chooses "Continue without the lifecycle", and later another thread starts in a new task worktree of the same project
- **THEN** the first thread runs without the lifecycle, the later thread gets no card, and both are still told the lifecycle is off
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "declining is remembered for the project and later threads get no card"`

#### Scenario: A card closed without an answer is not a decline

- **WHEN** the card is closed without an option being chosen, and later another thread starts in a new task worktree of the same project
- **THEN** the later thread gets the card again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a card closed without an answer is offered again in the next thread"`

#### Scenario: Stop closes the setup card

- **WHEN** the setup card is open before a thread's first run in the desktop app and the user presses Stop
- **THEN** the card disappears, the run ends, the primary checkout has no setup commit, and the project has no remembered decline
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer --grep "stop closes the setup card without setting up or declining"`

#### Scenario: Briefed threads and threads without a UI are not asked

- **WHEN** a thread starts in a task worktree of a git project without OpenSpec with a role brief as its first message, or without a UI
- **THEN** no card is shown, the thread is still told the lifecycle is off, and nothing is remembered for the project
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "briefed threads and threads without a UI get no setup card"`

### Requirement: Accepting switches the lifecycle on

The system SHALL, when the user accepts, run the setup in the primary checkout. An accepting thread whose worktree has no changes or commits of its own SHALL be brought up to the setup commit and continue as the task lead under the lifecycle; any other accepting thread SHALL be told the lifecycle starts with the next thread. Threads started afterwards in new task worktrees SHALL run under the lifecycle.

#### Scenario: The accepting thread continues as the lead

- **WHEN** the user accepts the setup in a thread whose worktree is untouched
- **THEN** the primary checkout has a new commit with the setup, the worktree is at that commit, the thread's task state is stage discuss, and its system prompt for the run carries the lifecycle rules and the lead role instead of the lifecycle-off section
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "accepting the setup makes the same thread the lead in stage discuss"`

#### Scenario: A worktree with its own work is left alone

- **WHEN** the user accepts the setup in a thread whose worktree has uncommitted changes or commits not in the primary checkout
- **THEN** the setup is committed in the primary checkout, the worktree's branch and files are unchanged, and the thread is told the lifecycle applies from the next thread
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a worktree with its own work is left alone and the lifecycle starts with the next thread"`

#### Scenario: The next thread runs under the lifecycle

- **WHEN** a new task worktree is created from the primary checkout after the setup, and a thread starts there
- **THEN** that thread runs under the lifecycle and gets no setup card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "a thread started after the setup runs under the lifecycle"`

### Requirement: The setup can be run on request

The system SHALL provide a `lifecycle_setup` tool that, after the user confirms in a card, runs the setup for the thread's project. It SHALL work after an earlier decline, and a successful setup SHALL clear the remembered decline. It SHALL refuse in a folder that is not a git repository.

#### Scenario: Setting up after a decline

- **WHEN** a project has declined the setup and an agent calls `lifecycle_setup` and the user confirms
- **THEN** the setup runs and is committed, the decline is no longer remembered, and the tool result says which files were committed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "the lifecycle_setup tool sets up a project that declined before"`

#### Scenario: Not a git repository

- **WHEN** `lifecycle_setup` is called in a folder that is not a git repository
- **THEN** it changes nothing and says the lifecycle needs a git repository
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup-offer.test.ts "the lifecycle_setup tool refuses outside a git repository"`

### Requirement: The setup initialises OpenSpec and commits only its own files

The setup SHALL initialise OpenSpec in the primary checkout when it has no `openspec/config.yaml`, without installing any tool's skill or command files, and SHALL commit only the files it created or changed in one commit. It SHALL NOT commit, stage, or change any other file, and SHALL NOT push, rebase or force-push. Running it again on a project that is fully set up SHALL change nothing and make no commit.

#### Scenario: Fresh git project

- **WHEN** the setup runs in a git project with no OpenSpec, no `AGENTS.md` and no `CLAUDE.md`
- **THEN** `openspec/config.yaml`, `AGENTS.md` with the lifecycle section, and `CLAUDE.md` as a symlink to `AGENTS.md` are committed in one commit, and the commit contains no other file
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "setup in a fresh git project commits OpenSpec, AGENTS.md and a CLAUDE.md symlink and nothing else"`

#### Scenario: Unrelated work in the primary checkout stays as it was

- **WHEN** the primary checkout has an unrelated modified file, an unrelated staged file and an unrelated untracked file, and the setup runs
- **THEN** after the setup those three files have the same content and the same git status as before, and none is in the setup commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "unrelated modified, staged and untracked files are left exactly as they were"`

#### Scenario: Running again changes nothing

- **WHEN** the setup runs a second time on the same project
- **THEN** no file changes and no commit is made, and the result says there was nothing to do
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "running the setup again changes nothing and makes no commit"`

#### Scenario: A project that already has OpenSpec gets only what is missing

- **WHEN** the setup runs in a project that has `openspec/config.yaml` but no lifecycle section in `AGENTS.md`
- **THEN** OpenSpec is not initialised again, its files are unchanged, and only the instruction files are changed and committed
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a project with OpenSpec gets only the missing instruction files"`

#### Scenario: Files the setup would touch have uncommitted changes

- **WHEN** an `AGENTS.md`, a `CLAUDE.md`, or anything under `openspec/` in the primary checkout has uncommitted or untracked changes
- **THEN** the setup stops before changing anything, names those files, and makes no commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "uncommitted changes to files the setup would touch stop it before anything changes"`

#### Scenario: The openspec command is missing or fails

- **WHEN** the `openspec` command is not installed, or `openspec init` fails
- **THEN** the setup stops, reports how to install OpenSpec or the command's output, leaves no new files behind, and makes no commit
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a missing or failing openspec command stops the setup with nothing left behind"`

### Requirement: The setup writes the agent instructions

The setup SHALL make sure the root `AGENTS.md`, and only the root one, contains the lifecycle section exactly once between fixed start and end markers, creating the file when none exists and leaving the rest of it unchanged. The section SHALL say that behaviour changes start as an approved OpenSpec change in `openspec/changes/`, and that the specs in `openspec/specs/` are read before changing an area and kept in step with the code.

#### Scenario: An existing AGENTS.md keeps its content

- **WHEN** the setup runs in a project whose root `AGENTS.md` has its own content and no lifecycle section
- **THEN** all of the original content is still there, unchanged and in the same order, and the lifecycle section appears once after it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "an existing AGENTS.md keeps its content and gains the lifecycle section once"`

#### Scenario: An outdated section is replaced in place

- **WHEN** the root `AGENTS.md` has the start and end markers with different text between them
- **THEN** only the text between the markers is replaced with the current section, and everything outside the markers is unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "an outdated lifecycle section is replaced between its markers"`

### Requirement: Every CLAUDE.md is a symlink to the AGENTS.md next to it

After the setup, every folder with a tracked `AGENTS.md` or `CLAUDE.md`, and the root, SHALL have both, with `CLAUDE.md` a relative symlink to `AGENTS.md`. Text from a regular `CLAUDE.md` SHALL be moved into the `AGENTS.md` next to it before it is replaced, so nothing is lost. A `CLAUDE.md` that links anywhere else SHALL be left alone and reported.

#### Scenario: A missing CLAUDE.md is created as a symlink

- **WHEN** a folder has an `AGENTS.md` and no `CLAUDE.md`, at the root or nested
- **THEN** a `CLAUDE.md` symlink pointing to `AGENTS.md` is created and committed in that folder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a folder with AGENTS.md and no CLAUDE.md gets a CLAUDE.md symlink"`

#### Scenario: A regular CLAUDE.md with extra content is merged

- **WHEN** a folder has an `AGENTS.md` and a regular `CLAUDE.md` that shares some paragraphs with it and has others it lacks
- **THEN** the paragraphs only `CLAUDE.md` had are appended to `AGENTS.md` in their original order, no shared paragraph is duplicated, and `CLAUDE.md` is now a symlink to `AGENTS.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a regular CLAUDE.md has its missing paragraphs moved into AGENTS.md and becomes a symlink"`

#### Scenario: A CLAUDE.md without an AGENTS.md becomes AGENTS.md

- **WHEN** a folder has a regular `CLAUDE.md` and no `AGENTS.md`
- **THEN** `AGENTS.md` holds the former `CLAUDE.md` content (plus the lifecycle section at the root), and `CLAUDE.md` is a symlink to it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "a CLAUDE.md without an AGENTS.md becomes AGENTS.md and is replaced by a symlink"`

#### Scenario: Correct and foreign symlinks are left alone

- **WHEN** one folder's `CLAUDE.md` is already a symlink to its `AGENTS.md` and another folder's `CLAUDE.md` is a symlink to some other file
- **THEN** both symlinks are unchanged, and the result reports the second one
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-setup.test.ts "existing CLAUDE.md symlinks are left alone and a foreign one is reported"`
