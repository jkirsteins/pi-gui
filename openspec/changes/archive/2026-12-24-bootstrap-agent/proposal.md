## Why

The New project form (TASK-347.2) creates a git repo and starts a local thread with the user's description. That thread is an ordinary agent today. Repos started fast often miss guardrails, and problems show up late: huge files, committed secrets, no linting. This change makes the thread a bootstrap agent that interviews the user and leaves a healthy, guarded repo in a first commit whose checks pass. It is backlog task TASK-347.3 (epic TASK-347).

## What Changes

- pi-gui ships one fixed, dependency-free shell script, `guardrails.sh`, in the app's resources. It checks staged files: it warns from 512000 bytes, blocks from 1048576 bytes, blocks text that looks like a secret, and runs gitleaks when gitleaks is installed. It works in a repo with no commits.
- A new pi-gui built-in, "New project bootstrap", registers the hidden flag `pi-gui-bootstrap`. When a thread has the flag, the built-in appends the bootstrap instructions to that thread's system prompt on every run.
- New project's Create sets the flag on the thread it starts. pi-gui already saves a thread's flags and passes them again when it reopens the thread, so the flag survives a restart. Ordinary threads never get the flag.
- The instructions tell the agent to interview the user first on ask_user cards (goal, opt-ins and opt-outs, tradeoffs, one recommended option with its reason), to offer OpenSpec, the task lifecycle and a backlog as an opt-in item, to set up a .gitignore, a formatter, a linter, a pre-commit hook with the guardrail script, AGENTS.md with a CLAUDE.md symlink and a hello world, to make one first commit whose checks pass, to ask before any step that spends money or changes an external account, and to end with a short summary.
- The transcript shows only the user's description. The instructions are never a message.

Not in this change: the New project form, folder creation, git init and project registration (TASK-347.2); the phone (TASK-347.4); a live-model run of a full bootstrap.

## Capabilities

### New Capabilities

- `project-bootstrap`: the bundled guardrail script, the hidden bootstrap instructions on threads started by New project, the content of those instructions, and the MCP servers a bootstrap thread sees.

### Modified Capabilities

None. The New project form and Create keep their behaviour; Create only adds a hidden flag.

## Impact

- New: `apps/desktop/resources/bootstrap/guardrails.sh`, `apps/desktop/electron/extensions/project-bootstrap.ts`, `apps/desktop/electron/extensions/project-bootstrap-prompt.ts`.
- Changed: `apps/desktop/electron-builder.yml` (ships `resources/bootstrap`), `apps/desktop/contracts/extension-flags.ts`, `apps/desktop/electron/runtime/runtime-config.ts`, `apps/desktop/electron/runtime/runtime-builtins.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/workspace/new-project.ts`, `apps/desktop/electron/workspace/app-store-worktree.ts`, `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/application/app-store.ts`.
- Tests: two new unit specs and new tests in `apps/desktop/tests/core/new-project.spec.ts`.
