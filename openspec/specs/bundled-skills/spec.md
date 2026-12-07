# bundled-skills Specification

## Purpose

Makes pi-gui an opinionated build that provides a fixed set of skills without the user installing them, starting with the Datadog `dd-*` skills taken from the installed `pup` CLI, so every thread can answer Datadog questions with pup.

## Requirements

### Requirement: Datadog skills come from pup

At each start, when `pup` is found on the PATH the app gives threads, the system SHALL run `pup skills install --type skill` into a folder in pi-gui's user data and SHALL load the skills found there in every thread. It SHALL NOT write to the agent directory's skills folder.

#### Scenario: pup's skills show up in every thread

- **WHEN** the app starts with a `pup` on the PATH that installs the skills `dd-logs` and `dd-pup`, an agent directory that holds no skills, and Settings > Skills is opened
- **THEN** the skills list shows `dd-logs` and `dd-pup`, and the agent directory has no `skills` folder
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "skills installed by pup show up in settings"`

#### Scenario: The skills follow the installed pup

- **WHEN** the app has started once with a `pup` whose `dd-logs` skill has the description "Logs v1", then is quit, `pup` is replaced by one whose `dd-logs` has the description "Logs v2", and the app is started again
- **THEN** Settings > Skills shows `dd-logs` with the description "Logs v2"
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "the datadog skills follow the installed pup after a restart"`

### Requirement: The app warns when pup is missing

When `pup` is not found, or `pup skills install` fails, the system SHALL load no Datadog skills from an earlier start. It SHALL show a sidebar badge saying the Datadog skills need pup, placed with the MCP badge, that opens Settings > Skills. Settings > Skills SHALL show a notice with `brew tap datadog-labs/pack`, `brew install pup`, and pup's error text when the install failed. Both SHALL be hidden when pup works.

#### Scenario: No pup on the PATH

- **WHEN** the app has started once with a `pup` that installs `dd-logs`, then is quit, and is started again with no `pup` on the PATH
- **THEN** the sidebar shows a badge saying the Datadog skills need pup; clicking it opens Settings > Skills, which does not list `dd-logs` and shows the notice with `brew tap datadog-labs/pack` and `brew install pup`
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "without pup the sidebar warns and settings says how to install it"`

#### Scenario: A failing pup shows its error

- **WHEN** the app starts with a `pup` on the PATH whose `skills install` exits with an error printing "pup exploded"
- **THEN** the sidebar shows the pup badge, and Settings > Skills shows the notice with the text "pup exploded"
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "a failing pup install shows its error in the notice"`

#### Scenario: No warning when pup works

- **WHEN** the app starts with a `pup` on the PATH that installs `dd-logs`, and Settings > Skills is opened
- **THEN** no pup badge is shown in the sidebar and no pup notice is shown in Settings > Skills
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "no pup warning when pup installs the skills"`

### Requirement: A user's own skill replaces one from pup

When the agent directory or the folder holds a skill with the same name as a skill from pup, the system SHALL use the user's skill instead.

#### Scenario: A user's dd-logs wins

- **WHEN** a `pup` on the PATH installs `dd-logs`, the agent directory holds a skill named `dd-logs` with the description "My own logs skill", and Settings > Skills is opened
- **THEN** the skills list shows `dd-logs` once, with the description "My own logs skill"
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-skills -g "a user's skill with a pup skill's name replaces it"`
