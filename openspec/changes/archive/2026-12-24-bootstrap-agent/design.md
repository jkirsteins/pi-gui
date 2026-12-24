## Context

TASK-347.2 added the New project form. `createNewProject` in `apps/desktop/electron/workspace/new-project.ts` makes the folder, runs `git init`, adds the project and calls `beginThreadStart` with `environment: "local"` and the description as the prompt. This change turns that thread into a bootstrap agent. It adds no UI.

Decisions from discuss, confirmed by the user:
- Hidden instructions in the system prompt of bootstrap threads only. The transcript shows only the description.
- One fixed, dependency-free guardrail shell script bundled with the app. The agent copies it into the repo and wires it into the pre-commit hook. Not chosen: the agent picks stack-native tools for the guardrails.
- The interview, the opt-ins, the setup list, the money and external account rule and the closing summary live in the instructions.

## Goals / Non-Goals

Goals: the guardrail script, the hidden instructions on New project threads only, the instructions text, and MCP servers in bootstrap threads.

Non-goals: the New project form and Create (TASK-347.2), the phone (TASK-347.4), a live-model end-to-end bootstrap run, any new UI, a way to configure the size limits, an allow-list for big files.

## Decisions

### 1. The thread is marked by a hidden flag

- New constant in `apps/desktop/contracts/extension-flags.ts`: `export const BOOTSTRAP_FLAG = "pi-gui-bootstrap";` with a one-line comment "Set to true on the thread New project starts." The `pi-gui-` prefix makes it app-owned: it is never listed for the user or remembered as a workspace default (`isAppOwnedFlag`).
- The new built-in registers it: `pi.registerFlag(BOOTSTRAP_FLAG, { type: "boolean", description: "This thread bootstraps a new project." })`.
- `createNewProject` passes `appFlags: { [BOOTSTRAP_FLAG]: true }` to `beginThreadStart` only when `host.isBuiltinExtensionEnabled(PROJECT_BOOTSTRAP_BUILTIN_NAME)` is true. pi reports a flag no extension registered as a diagnostic, so the flag is not sent when the built-in is switched off. The same guard is used for the lifecycle's flags in `apps/desktop/electron/orchestration/child-parent-flag.ts`.
- `beginThreadStart` in `apps/desktop/electron/workspace/app-store-worktree.ts` takes `input: StartThreadInput & { readonly appFlags?: ExtensionFlagValues }`. It already spreads `input` into `createThreadSession`, whose `ThreadSessionInput` has `appFlags`. `createThreadSession` already passes `appFlags` to pi and saves them with `store.recordExtensionFlags`.
- `WorkspaceOwnerHost` in `apps/desktop/electron/workspace/app-store-workspace.ts` gets `isBuiltinExtensionEnabled(name: string): boolean`. `app-store.ts` fills it with `(name) => !this.disabledBuiltinExtensions.has(name)` in the host object it builds for the workspace owner.
- Restart: pi-gui saves each thread's flags in `extensionFlagsBySession` in ui-state and passes them again when it reopens the session (`sessionFlags` -> `flagsForOpening` in `app-store.ts`). So the flag survives a restart with no new code. A fork of the thread copies its flags too (`app-store.ts`, copy of `extensionFlagsBySession`); that is accepted.
- Why not a session entry or a marker file: a session custom entry needs a new driver call from main before the first prompt. A marker in `.git/` would mark every thread of the project. The flag path exists and persists already.
- Why not `StartThreadInput.extensionFlags`: those are checked against the flags the workspace's runtime registered (`resolveExtensionFlags`), and a just-added project may have no runtime snapshot yet, so the flag could be dropped.

### 2. A new built-in appends the instructions

- New file `apps/desktop/electron/extensions/project-bootstrap.ts`:
  - `export function bootstrapRoot(options: { isPackaged: boolean; resourcesPath: string; appPath: string }): string` returns `path.join(resourcesPath, "bootstrap")` when packaged, else `path.resolve(appPath, "resources", "bootstrap")`. It mirrors `lifecycleRoot` in `lifecycle-builtin.ts`.
  - `export function createProjectBootstrapBuiltin(root: string): BuiltinExtension` with `name: PROJECT_BOOTSTRAP_BUILTIN_NAME`, `displayName: "New project bootstrap"`, `description: "Gives the thread New project starts its setup instructions"`. Its factory registers the flag and adds `pi.on("before_agent_start", (event) => pi.getFlag(BOOTSTRAP_FLAG) === true ? { systemPrompt: `${event.systemPrompt}\n\n${bootstrapInstructions(path.join(root, "guardrails.sh"))}` } : undefined)`. This is the pattern of `createWorkflowRuntimeExtension` in `apps/desktop/electron/workflows/workflow-runtime.ts`.
- `apps/desktop/electron/runtime/runtime-config.ts`: add `export const PROJECT_BOOTSTRAP_BUILTIN_NAME = "pi-gui-project-bootstrap";` and `readonly bootstrapRoot: string;` in `RuntimeStaticConfig`.
- `apps/desktop/electron/runtime/runtime-builtins.ts`: add `"bootstrapRoot"` to the config `Pick` and append `createProjectBootstrapBuiltin(config.bootstrapRoot)` after the git force guard.
- `apps/desktop/electron/main.ts`: set `bootstrapRoot: bootstrapRoot({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, appPath: app.getAppPath() })` next to `lifecycleRoot` in `baseConfig`.
- Add any other place that builds a `RuntimeStaticConfig` (tests, fixtures) with the same field; the type checker lists them.

### 3. The guardrail script ships in the app resources

- The file is `apps/desktop/resources/bootstrap/guardrails.sh`, mode 755, with the exact content below. The spike in Assumptions ran this content.
- `apps/desktop/electron-builder.yml` `extraResources` gets, after the lifecycle entry:
  ```yaml
    # The New project bootstrap agent copies this script into the new repo.
    - from: resources/bootstrap
      to: bootstrap
  ```
- The agent copies the script with its own shell; the file must be on disk, not in the asar.

```sh
#!/bin/sh
# pi-gui guardrails for staged files: oversized files and likely secrets.
# Skip once with: git commit --no-verify
WARN_BYTES=512000
BLOCK_BYTES=1048576
PATTERNS='-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|(password|passwd|secret|api_?key|token)[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{8,}["'"'"']'
TAB=$(printf '\t')
status=0
IFS='
'
for entry in $(git -c core.quotePath=false diff --cached --raw --no-abbrev --no-renames --diff-filter=d); do
  file=${entry#*"$TAB"}
  blob=$(echo "$entry" | cut -d ' ' -f 4)
  [ "$(git cat-file -t "$blob" 2>/dev/null)" = blob ] || continue
  size=$(git cat-file -s "$blob")
  if [ "$size" -ge "$BLOCK_BYTES" ]; then
    echo "guardrails: blocked: $file is $size bytes, the limit is $BLOCK_BYTES." >&2
    status=1
  elif [ "$size" -ge "$WARN_BYTES" ]; then
    echo "guardrails: warning: $file is $size bytes; files from $BLOCK_BYTES bytes are blocked." >&2
  fi
  if git cat-file blob "$blob" | grep -IiqE -e "$PATTERNS"; then
    echo "guardrails: blocked: $file has text that looks like a secret." >&2
    status=1
  fi
done
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks git --pre-commit --staged --redact --no-banner --log-level warn --verbose || status=1
fi
exit $status
```

Notes on the script:
- Limits: warn from 512000 bytes (500 KB), block from 1048576 bytes (1 MB). They are fixed. The user can skip once with `git commit --no-verify`.
- The secret scan reads the whole staged content of each changed file, so the message names the file and never prints the secret. `grep -I` skips binary files.
- The script looks up each staged file by its blob id from `git diff --raw`, never by path. A path is only printed. So a quoted path (a non-ASCII name) cannot make a lookup fail. `core.quotePath=false` prints non-ASCII names as they are. `--diff-filter=d` checks every staged entry except deletions, including type changes (`T`, for example a symlink replaced by a file). `--no-renames` shows a rename as an added file. An entry whose id is not a blob (a submodule, or an unmerged entry with a zero id) is skipped. Review fix round 1 changed this; the spike is Assumption 9.
- The variable is named `PATTERNS`, not `SECRET`: a line `SECRET='...'` matches the password-style pattern, and the script then blocks its own commit (seen in the spike).
- `gitleaks git --pre-commit --staged` is the command of gitleaks 8.19 and later. It was run with gitleaks 8.30.1 (Assumption 8). Older gitleaks fails on it and so blocks; the agent then tells the user to update gitleaks. This is an accepted risk.
- `--log-level warn` hides gitleaks' info lines on every clean commit. `--verbose` with `--redact` prints each finding's file, line and rule with the secret shown as `REDACTED`.

### 4. The instructions text

New file `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` exports `export const BOOTSTRAP_HEADING = "# You bootstrap a new project";` and `export function bootstrapInstructions(guardrailScript: string): string`, which returns exactly this text with `${guardrailScript}` filled in:

```md
# You bootstrap a new project

This thread started from pi-gui's New project form. Its folder is a new git repository with no commits. The user's first message says what they want to build. Interview the user, then set up a healthy repository and make its first commit.

## 1. Interview first

Set up nothing before the interview ends. Ask with ask_user cards, one decision per card:
- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message does not settle it.
- Each opt-in or opt-out item that fits the project, for example strict type checking, a test runner, CI or a license.
- Always offer this opt-in item: set up OpenSpec, the task lifecycle and a backlog. When the user opts in, call lifecycle_setup and then backlog_init after the first commit.

On every card, explain the tradeoffs of each option in the context. Put the option you recommend first, end its label with "(recommended)", and give the reason.

## 2. Set up the repository

For the chosen stack, add:
- A .gitignore that fits the stack.
- A formatter and a linter, configured for the stack, and one command that runs both.
- A pre-commit hook that runs the formatter check, the linter and pi-gui's guardrail script. Copy the script from `${guardrailScript}` to `scripts/guardrails.sh` and do not change it. It warns about staged files from 500 KB, blocks them from 1 MB, blocks staged text that looks like a secret, and runs gitleaks when gitleaks is installed. Install the hook the usual way for the stack, so that it also works after a fresh clone, and write in AGENTS.md how to install it.
- AGENTS.md with the commands to build, run, format, lint and check the project, and CLAUDE.md as a symlink to AGENTS.md.
- A hello world that builds or runs.

## 3. First commit

Run the formatter, the linter, the guardrail script and the hello world. Fix every failure. Then make one first commit with all of it, through the pre-commit hook. Never use --no-verify.

## 4. MCP servers, money and external accounts

You may use the user's MCP servers for opt-in steps, for example to generate an app icon. Before any step that spends money or changes an external account, for example a paid API call, a new remote repository, a domain or a deployment, ask with ask_user. Say what the step does, what it will cost and what it changes. Run it only after the user approves it. When the user declines, skip it and say so in the summary.

## 5. Close

End with a short summary: what you set up, what you skipped, and the commands that run the checks and the hello world.
```

### 5. Tests

- `apps/desktop/tests/unit/bootstrap-guardrails.spec.ts` runs the real `apps/desktop/resources/bootstrap/guardrails.sh`. A helper makes a temp repo with `git init`, copies the script to `scripts/guardrails.sh`, writes `.git/hooks/pre-commit` as `#!/bin/sh\nexec sh scripts/guardrails.sh\n` (mode 755), stages with `git add -A` and commits with `git -c user.name=t -c user.email=t@t commit -m ...`. It reads the exit code and stderr. "No commit is made" is checked with `git rev-parse --verify HEAD` failing. For gitleaks, it puts a stub `gitleaks` script in a temp `bin` folder first on `PATH`; the stub writes `"$@"` to a file and exits with a code from an environment variable. Every test sets `PATH` so that no real gitleaks runs, except through the stub.
- `apps/desktop/tests/unit/bootstrap-instructions.spec.ts` calls `bootstrapInstructions(join(bootstrapRoot({ isPackaged: false, resourcesPath: "", appPath: <apps/desktop> }), "guardrails.sh"))`, checks the file exists, checks each phrase of the scenario, and reads `apps/desktop/electron-builder.yml` as text and checks it has `from: resources/bootstrap` followed by `to: bootstrap`.
- `apps/desktop/tests/core/new-project.spec.ts` gets two tests on `startStopWorkRig`, like "create starts a local thread in a new git repo":
  - The instructions test passes a `userDataDir` and restarts the rig as "the last used base folder is remembered after a restart" does. It finds requests by their first or last user message and reads the system message (`request.messages.find((m) => m.role === "system")`), as `apps/desktop/tests/core/extensions.spec.ts` does. It opens an ordinary thread in the new project with `openNewThread` and the visible composer.
  - The MCP test writes `mcp.json` in the rig's `seed` with `user_echo: { url, exposure: "deferred" }` and sets `PI_APP_TEST_BUNDLED_MCP_SERVERS` to `{"bundled_echo": { url, exposure: "deferred" }}` in `envOverrides`. The `mcp_servers` section lists a server by its namespace `mcp__<name>`, with hyphens turned into underscores, and only when its exposure is `codemode` or `deferred`. Underscore names keep the asserted text equal to the configured name. Both URLs come from `startOAuthMcpServer({ requireSignIn: false })` in `apps/desktop/tests/helpers/oauth-mcp-server.ts`. See `apps/desktop/tests/core/bundled-mcp-servers.spec.ts` for both.

## Assumptions

Each was checked on 2026-12-24 before this design was written.

1. The fake provider exposes the system prompt. `ScriptedChatRequest.messages` holds the system message, and `apps/desktop/tests/core/extensions.spec.ts` ("a new thread has the bundled lifecycle tools ...") reads it this way.
2. Appending in `before_agent_start` changes the system prompt the model gets. `createWorkflowRuntimeExtension` does it, and `apps/desktop/tests/unit/workflow-agent.spec.ts` checks it.
3. A boolean flag must be registered or pi reports it. `applyExtensionFlagValues` in `@earendil-works/pi-coding-agent/dist/core/agent-session-services.js` collects unknown flag names as diagnostics and sets a registered boolean to true for any value.
4. Flags survive a restart: `extensionFlagsBySession` is persisted in ui-state (`app-store-persistence.ts`) and `sessionFlags` passes it to the session on reopen (`app-store.ts`, `flagsForOpening`).
5. MCP servers reach every thread's system prompt from config, before they connect. The pi MCP extension (`@earendil-works/pi-coding-agent/dist/extensions/mcp/index.js`, section `mcp_servers`) lists the configured servers whose tools are not declared: those with exposure `codemode` or `deferred` (`hasIndirectTools`), each as `mcp__<name>` with hyphens turned into underscores (found by the implementer in build). This thread itself lists both bundled servers (such as `chrome_devtools`) and user-added ones in that section. `bundled-mcp-servers.spec.ts` checks the same section by server name.
6. The New project thread runs in the primary checkout of a repo, so the lifecycle setup card does not show for it (`openspec/specs/lifecycle-setup/spec.md`: only task worktrees get the card).
7. The guardrail script works. Spike in `/tmp/bootstrap-spike`, with git 2.54 and macOS `/bin/sh`, using the exact script above in fresh repos with no commits:
   - A normal file (with a space in its name) plus the script itself: committed, no output. A second commit: committed.
   - 600000 bytes: committed with the warning. 1200000 bytes: blocked, file named.
   - Private key header, AWS key id, `ghp_` token, `sk-proj-` key, `xoxb-` token, `password = "hunter2hunter2"`: each blocked, file named, secret not printed.
   - `password = os.environ["PW"]`: committed.
   - A stub gitleaks exiting 1: blocked, and it received the script's gitleaks arguments.
   - A first version with the variable named `SECRET` blocked its own commit. The final version uses `PATTERNS`.
8. The real gitleaks command works. Spike in `/tmp/gitleaks-spike` with the gitleaks 8.30.1 release binary for darwin arm64 (downloaded from GitHub releases, first on `PATH`), run directly and through the hook with the final script:
   - A clean repo with no commits, with nothing staged or with a small file staged: exit 0. With `--log-level warn` it prints nothing.
   - A clean first commit through the hook, which includes `scripts/guardrails.sh` itself: committed. gitleaks does not flag the script. A second clean commit: committed.
   - A random-looking `ghp_` token: exit 1, "leaks found: 1". With `--verbose --redact` the output names `File: s.txt`, `Line: 1` and `RuleID: github-pat`, and shows the secret as `REDACTED`. The secret text is not in the output.
   - A random `sk_live_` Stripe key, which the script's own patterns do not match: blocked through the hook by gitleaks alone (`RuleID: stripe-access-token`), and no commit was made.
   - gitleaks skips low-entropy and known example values, such as `AKIAIOSFODNN7EXAMPLE` and a `ghp_` token made of the alphabet. The script's own patterns still block those, so the two scans complement each other.
   - The unit tests keep a stub gitleaks, because CI machines do not have gitleaks.

9. Review fix round 1 (2026-12-24, `/tmp/review-spike`). The first script let through a 1200000 byte file with a non-ASCII name, `caf\u00e9.txt` in JavaScript escapes (git printed the quoted path `"caf\303\251.txt"`, `git cat-file -s` failed and the size test saw an empty value) and a 1200000 byte file that replaced a committed symlink (status `T`, left out by `ACMR`). The script above, run under macOS `/bin/sh` and under `/bin/dash`: blocks both, prints that name unquoted, blocks a secret in a file named `na\u00efve.txt` and in a file that replaced a symlink, and still commits a normal first commit, a second commit, a rename, a deletion and a submodule entry. A blocked `password = "hunter2hunter2"` does not print `hunter2hunter2`.

## Risks / Trade-offs

- A model may not follow the instructions. The checks prove the instructions arrive and say the right things, not what a model does with them. A live run is out of scope.
- The 1 MB block can hit a big lockfile. The message names the file, and `--no-verify` skips once. No allow-list, by the MVP rule.
- The guardrail tests need `sh` and `git`. Git for Windows ships `sh`, but the script is not run on Windows here.

## Review bar

The scenario checks prove:
- The guardrail script's exit code and messages for normal, mid-size, oversized and secret files, its self-check, a repo with no commits, and that it calls gitleaks with the stated arguments and obeys its exit code (with a stub).
- The bootstrap flag reaches the New project thread, the instructions are in its system prompt on the first run and after a restart, not in the transcript, and not in an ordinary thread of the same project.
- The instructions text holds every required part, the bundled script path exists in a development build, and the packaging config ships the folder.
- The bootstrap thread's system prompt lists a user-added and a bundled MCP server.

Not checked, accepted risks:
- What a real model does with the instructions: the interview, the cards, the setup, the first commit and the summary.
- The real gitleaks binary in the automated checks (it was run by hand in the design spike, Assumption 8; CI has no gitleaks).
- The script path in a packaged app at runtime (only the packaging config is checked).
- The script under Windows and under shells other than the test machine's `/bin/sh`.
- That MCP tools of those servers can be called from the bootstrap thread (other specs cover calling MCP tools in threads).
- The thread title, which keeps today's behaviour.
