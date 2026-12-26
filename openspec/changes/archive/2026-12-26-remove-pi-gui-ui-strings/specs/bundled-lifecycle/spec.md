## MODIFIED Requirements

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
