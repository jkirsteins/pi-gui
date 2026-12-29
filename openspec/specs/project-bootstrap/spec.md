# project-bootstrap Specification

## Purpose

TBD - created by archiving change bootstrap-agent. Update Purpose after archive.

## Requirements

### Requirement: The guardrail script checks staged files

pi-gui SHALL ship one fixed, dependency-free POSIX shell script, `guardrails.sh`, for a pre-commit hook. It SHALL warn about staged files from 512000 bytes and block them from 1048576 bytes. It SHALL block staged text that looks like a secret, naming the file but not the secret. When `gitleaks` is on `PATH`, it SHALL also run gitleaks and block when gitleaks fails. It SHALL work in a repo with no commits and SHALL NOT flag itself.

#### Scenario: A normal first commit passes

- **WHEN** a new repo with no commits has a pre-commit hook that runs the script from `scripts/guardrails.sh`, and the user commits that script, a small file whose name has a space, and a file with `password = os.environ["PW"]`
- **THEN** the commit succeeds and the hook prints nothing
- **AND** a second commit of a small change also succeeds
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-guardrails.spec.ts -g "a normal first commit passes"`

#### Scenario: A mid-size file warns and an oversized file is blocked

- **WHEN** the user commits a 600000 byte file in such a repo
- **THEN** the commit succeeds and the hook output has a warning that names the file
- **WHEN** the user commits a 1200000 byte file
- **THEN** the commit fails, no commit is made, and the hook output names the file
- **WHEN** the user commits a 1200000 byte file with a non-ASCII name (`caf\u00e9.bin` in JavaScript escapes)
- **THEN** the commit fails, no commit is made, and the hook output names the file as it is, unquoted
- **WHEN** a committed symlink `asset.txt` is replaced by a 1200000 byte regular file and committed
- **THEN** the commit fails, and HEAD still holds the symlink
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-guardrails.spec.ts -g "a mid-size file warns and an oversized file is blocked"`

#### Scenario: Staged text that looks like a secret is blocked

- **WHEN** the user commits, each in its own repo, a file with a private key header, an AWS access key id, a GitHub token, an `sk-` key, a Slack token, or `password = "hunter2hunter2"`
- **THEN** each commit fails, no commit is made, and the hook output names the file and does not contain the secret
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-guardrails.spec.ts -g "staged text that looks like a secret is blocked"`

#### Scenario: gitleaks runs when it is installed

- **WHEN** a stub `gitleaks` that records its arguments and exits 1 is first on `PATH`, and the user commits a small file
- **THEN** the commit fails, and the stub received `git --pre-commit --staged --redact --no-banner --log-level warn --verbose`
- **WHEN** the stub exits 0
- **THEN** the commit succeeds
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-guardrails.spec.ts -g "gitleaks runs when it is installed"`

### Requirement: Threads started by New project get hidden bootstrap instructions

A thread that New project's Create starts SHALL carry the hidden flag `pi-gui-bootstrap`. pi-gui SHALL append the bootstrap instructions to the system prompt of every run of a thread with that flag, also after an app restart. The instructions SHALL NOT appear in the transcript. Threads without the flag SHALL NOT get them.

#### Scenario: Only the New project thread gets the instructions, also after a restart

- **WHEN** the user creates a project with the New project form
- **THEN** the model request with the description as its first user message has a system prompt that contains the heading `# You bootstrap a new project`
- **AND** the transcript does not contain that heading
- **WHEN** the app restarts with the same user data and the user sends a second message in that thread
- **THEN** the model request with that message also has the heading in its system prompt
- **WHEN** the user starts an ordinary New thread in the new project and sends a message
- **THEN** that request's system prompt does not contain the heading
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "only the new project thread gets the bootstrap instructions, also after a restart"`

### Requirement: The instructions cover the interview, the setup, approvals and the summary

The bootstrap instructions SHALL tell the agent to interview the user first on cards with a recommended option, offer OpenSpec and a backlog as an opt-in, set up the guarded repo and a hello world in one first commit that passes its checks, ask before any step that costs money or changes an external account, and end with a short summary. The guardrail script SHALL ship in the packaged app.

#### Scenario: The instructions text covers every part

- **WHEN** the bootstrap instructions are built for the guardrail script path pi-gui resolves in a development build
- **THEN** that path is an existing file
- **AND** the text contains each of: `ask_user`, `prototype`, `production`, `tradeoffs`, `(recommended)`, `OpenSpec`, `lifecycle_setup`, `backlog_init`, `.gitignore`, `formatter`, `linter`, `pre-commit`, the guardrail script path, `scripts/guardrails.sh`, `AGENTS.md`, `CLAUDE.md`, `hello world`, `first commit`, `MCP`, `money`, `external account`, `cost`, `approves`, `summary`
- **AND** `apps/desktop/electron-builder.yml` copies `resources/bootstrap` to `bootstrap` in `extraResources`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-instructions.spec.ts -g "the bootstrap instructions cover every part"`

### Requirement: A bootstrap thread sees the user's MCP servers

A thread started by New project SHALL see the same MCP servers as any other thread: the bundled servers that are switched on and the servers the user added.

#### Scenario: A user-added and a bundled server are listed to the bootstrap thread

- **WHEN** the global `mcp.json` has a server named `user_echo` with exposure `deferred`, a bundled server named `bundled_echo` with exposure `deferred` is switched on, and the user creates a project with the New project form
- **THEN** the system prompt of the model request with the description as its first user message contains both `user_echo` and `bundled_echo`, the names of the servers' `mcp__user_echo` and `mcp__bundled_echo` entries in its `mcp_servers` section
- **Verified by:** `pnpm --dir apps/desktop run test:core:new-project --grep "a bootstrap thread sees a user-added and a bundled mcp server"`

### Requirement: The bootstrap thread challenges the solution before it picks a stack

The bootstrap instructions SHALL tell the agent, before its other cards, to separate the need from the solution the user named and to compare that solution with the cheapest different one. When the cheaper one meets the need, they SHALL make the choice the first card. They SHALL tell the agent to judge both only against the need, to skip the card when there is no real alternative, and to accept the user's choice.

#### Scenario: The challenge comes first in the interview

- **WHEN** the bootstrap instructions are built
- **THEN** the heading "1. Interview first" and an empty line are followed by these lines, word for word, as consecutive lines:

```
Set up nothing before the interview ends.

Challenge the solution before you choose a stack. Separate the need from the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. Compare it with the cheapest different solution that meets the need, on code to write, setup and admin work, and who can use it. When the cheaper one meets the need, make the choice between the two your first card. Judge both only against the need: a missing feature of the named solution is not a reason to reject the other one. When there is no real alternative, skip this card. Once the user picks, gives a reason or repeats the choice, accept it and move on.

Ask with ask_user cards, one decision per card:
- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message and the choice above do not settle it.
```

- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-instructions.spec.ts -g "the bootstrap instructions challenge the solution before the stack"`
