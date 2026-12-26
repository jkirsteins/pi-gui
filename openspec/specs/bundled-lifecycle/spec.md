# bundled-lifecycle Specification

## Purpose

pi-gui ships the task lifecycle and the OpenSpec skills it relies on as one built-in. The user switches it on or off as a whole, and Settings shows each extension and skill once.

## Requirements

### Requirement: The app loads the lifecycle as one pi-gui built-in

pi-gui SHALL load the task lifecycle plugin into every session as a pi-gui built-in, without any entry in the user's or the project's pi settings. Settings SHALL show it as exactly one row named "Task lifecycle" in the "Built-in tools" group, and nowhere else.

#### Scenario: Settings lists the lifecycle once under pi-gui tools

- **WHEN** the app starts with an agent folder whose settings install no packages, and the user opens Settings, Skills and extensions, Extensions
- **THEN** the "Built-in tools" group holds exactly one row titled "Task lifecycle", no other group holds a row for the lifecycle, and the row is switched on
- **Verified by:** `pnpm --dir apps/desktop run test:core:extensions -g "the bundled lifecycle is listed once under pi-gui tools"`

#### Scenario: A new thread has the lifecycle's tools, prompts and usage warning without any install

- **WHEN** the app starts with `PI_LIFECYCLE_FAKE_EXTRA_USAGE=1` and an agent folder whose settings install no packages, and the user sends a message in a new thread in a git workspace
- **THEN** the model request carries the tools `ask_user`, `check_gate`, `set_stage` and `backlog_init`, its system prompt contains the lifecycle's "# Asking the user" section, and the thread shows the warning "WARNING: extra usage is being billed"
- **Verified by:** `pnpm --dir apps/desktop run test:core:extensions -g "a new thread has the bundled lifecycle tools, prompts and usage warning without any install"`

### Requirement: One switch turns the whole lifecycle on or off

The "Task lifecycle" switch SHALL control everything the lifecycle contributes: its tools, its prompts, its usage warning and its bundled skills. The choice SHALL apply app-wide and SHALL persist across restarts, like the other pi-gui built-ins.

#### Scenario: A switched-off built-in contributes neither tools nor skills, and both return when switched on

- **WHEN** a pi-gui built-in that registers a tool and declares a skill folder is switched off and the session's resources are reloaded, then switched on and reloaded again
- **THEN** while it is off the session has neither the tool nor the skill, and after it is switched on the session has both
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/builtin-extensions.test.mts "a switched-off built-in contributes neither tools nor skills, and both return when switched on"`

#### Scenario: Switching the lifecycle off in Settings removes all of it and survives a restart

- **WHEN** the app runs with `PI_LIFECYCLE_FAKE_EXTRA_USAGE=1`, the user switches "Task lifecycle" off in Settings, sends a message in a new thread in a git workspace, then restarts the app
- **THEN** the model request carries none of `ask_user`, `check_gate`, `set_stage` or `backlog_init`, its system prompt contains neither the "# Asking the user" section nor any bundled OpenSpec skill, the thread shows no extra-usage warning, and after the restart the "Task lifecycle" row is still off and every bundled skill row in the Skills tab shows as off
- **Verified by:** `pnpm --dir apps/desktop run test:core:extensions -g "switching the bundled lifecycle off removes all of it and survives a restart"`

### Requirement: The app ships the OpenSpec skills with the lifecycle

While the lifecycle is on, every session SHALL have the seven bundled OpenSpec skills: `openspec`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`, `openspec-propose`, `openspec-sync-specs` and `openspec-update-change`, in any workspace. The Skills settings tab SHALL list each bundled skill once, in a "Built-in skills" group. A bundled skill's switch SHALL show whether its built-in is on and SHALL NOT be toggleable on its own.

#### Scenario: A workspace without its own skills lists the bundled OpenSpec skills once

- **WHEN** the user opens Settings, Skills and extensions, Skills for a workspace that has no skills of its own
- **THEN** the "Built-in skills" group lists exactly the seven OpenSpec skills, each once, each switched on, and each switch is disabled
- **Verified by:** `pnpm --dir apps/desktop run test:core:skills-settings -g "a workspace without its own skills lists the bundled OpenSpec skills once"`

#### Scenario: A workspace's own skill wins over a bundled skill of the same name

- **WHEN** a workspace has its own skill named `openspec-propose` and a pi-gui built-in that ships a skill of the same name is on
- **THEN** the session's `openspec-propose` skill is the workspace's file, and the runtime snapshot lists `openspec-propose` once, as the workspace's skill
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/builtin-extensions.test.mts "a workspace's own skill wins over a bundled skill of the same name"`

### Requirement: The packaged app carries everything the lifecycle needs

The packaged app SHALL load the lifecycle and its skills from its own resources, with no dependency on a source checkout of pi-gui.

#### Scenario: The packaged app loads the bundled lifecycle and its skills

- **WHEN** the packaged app starts with an agent folder whose settings install no packages, and the user opens Settings, Skills and extensions
- **THEN** the Extensions tab shows one "Task lifecycle" row under "Built-in tools" with no load error, the Skills tab lists the seven OpenSpec skills under "Built-in skills", and every bundled skill file path is inside the app's resources folder
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-lifecycle`

### Requirement: The lifecycle still works as a standalone pi package

The lifecycle plugin SHALL keep working when it is installed as a pi package outside pi-gui, reading its prompts, roles table and skills from its own folder.

#### Scenario: The plugin loads its assets from the folder it is given

- **WHEN** the lifecycle extension is bundled into a single file in a temporary folder away from its sources and is created with the plugin folder as its asset root
- **THEN** it loads without error and registers `ask_user`, `check_gate`, `set_stage` and `backlog_init`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/bundle.test.ts "the lifecycle loads its assets from the folder it is given"`

#### Scenario: The package manifest declares the bundled skills

- **WHEN** the plugin's `package.json` is read
- **THEN** its `pi.skills` lists the `skills` folder, and that folder holds a `SKILL.md` for each of the seven OpenSpec skills
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/bundle.test.ts "the package manifest declares the bundled OpenSpec skills"`

### Requirement: Repository checks still pass

The repository's full check SHALL pass with the lifecycle bundled.

#### Scenario: pnpm check passes

- **WHEN** `pnpm check` runs at the root of the repository with dependencies installed
- **THEN** every step passes and the command exits 0
- **Verified by:** `pnpm check`
