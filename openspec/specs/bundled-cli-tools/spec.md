# bundled-cli-tools Specification

## Purpose

TBD - created by archiving change bundle-openspec-and-backlog. Update Purpose after archive.

## Requirements

### Requirement: The packaged app carries the pinned openspec and backlog

The system SHALL package exactly the `@fission-ai/openspec` and `backlog.md` versions pinned in `apps/desktop/bundled-tools/package.json`, and SHALL package exactly one Backlog.md platform binary: the one for the app's own platform and CPU.

#### Scenario: Packaged app on its platform

- **WHEN** the app is packaged
- **THEN** the app's `tools/node_modules` resources folder holds `@fission-ai/openspec` and `backlog.md` at exactly the pinned versions, and exactly one `backlog.md-<platform>-<arch>` package, which matches the app's platform and CPU; the OpenSpec entry point in that folder, run by the app's own executable as Node, prints the pinned OpenSpec version, and the Backlog.md binary in that package prints the pinned Backlog.md version
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:prod:packaged-bundled-tools -g "the packaged app carries the pinned openspec and backlog for its platform"`

### Requirement: Threads run the bundled copies first

The system SHALL let every thread's shell run the bundled `openspec` and `backlog` by those names, ahead of any other copy on the app's `PATH`.

#### Scenario: Other copies on PATH

- **WHEN** the packaged app starts with stand-in `openspec` and `backlog` scripts that print `stand-in` and exit 1 first on its `PATH`, and the user sends `!openspec --version && backlog --version` in a thread
- **THEN** the Shell card shows the pinned OpenSpec version and the pinned Backlog.md version, does not show `stand-in`, and shows exit code 0
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:prod:packaged-bundled-tools -g "a thread runs the bundled openspec and backlog before other copies on PATH"`

### Requirement: The app runs the bundled copies itself

The system SHALL run the bundled `openspec` and `backlog` by absolute path for its own work: lifecycle setup, the gates, backlog setup, the shared backlog MCP server and the Backlog view. It SHALL NOT look them up on `PATH` or through a login shell.

#### Scenario: Lifecycle setup from the card

- **WHEN** the app starts with the bundled tools on, every `openspec` a bare name can reach on its `PATH` (the launcher in `<userData>/bin` included) is a stand-in that logs its run and exits 1, a thread starts in a task worktree of a git repository without OpenSpec, and the user picks "Set up OpenSpec and the lifecycle (recommended)" on the setup card
- **THEN** the primary checkout gets one new commit that adds `openspec/config.yaml`, and no stand-in was run
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer -g "setup from the card runs the bundled openspec"`

#### Scenario: Every lifecycle call uses the commands it is given

- **WHEN** the lifecycle plugin is created with an `openspec` command and a `backlog` command (each a program, leading arguments and environment), and it runs the design gate, lifecycle setup, backlog setup, and registers the backlog MCP server for a project that has a backlog
- **THEN** every `openspec` and `backlog` process it starts runs the given program with the given leading arguments, in front of its own arguments, and the given environment; the backlog MCP definition runs the given `backlog` program with its leading arguments in front of `mcp start`; and no process runs a bare `openspec`, a bare `backlog` or `bash -lc`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-tools.test.ts "the lifecycle runs openspec and backlog through the commands it is given"`

#### Scenario: Backlog view

- **WHEN** the app starts with the bundled tools on, every `backlog` a bare name can reach on its `PATH` (the launcher in `<userData>/bin` included) is a stand-in that logs its run and exits 1, a repository has a backlog made by Backlog.md with a task titled "Bundled task", and the user opens the Backlog view
- **THEN** the view lists "Bundled task", shows no error, and no stand-in was run
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer -g "the backlog view runs the bundled backlog"`

#### Scenario: Backlog MCP server

- **WHEN** the app starts with the bundled tools on, every `backlog` a bare name can reach on its `PATH` (the launcher in `<userData>/bin` included) is a stand-in that logs its run and exits 1, a repository has a backlog made by Backlog.md with a task titled "Bundled task", and a thread in that repository calls the backlog server's `task_list` tool
- **THEN** the tool result contains "Bundled task", and no stand-in was run
- **Verified by:** `pnpm --dir apps/desktop run test:core:shared-mcp -g "a thread's backlog tools run the bundled backlog"`
